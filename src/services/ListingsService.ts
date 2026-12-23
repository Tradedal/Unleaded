import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import * as NodeServices from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Clock,
  Config,
  Context,
  Effect,
  FileSystem,
  Layer,
  Match,
  Option,
  pipe,
  Redacted,
  Schema,
  Sink,
  Stream,
} from "effect";
import { HttpClient } from "effect/http";
import { KeyValueStore } from "effect/persistence";
import {
  filterSearchListings,
  normalizeDealerNames,
  type ListingsSnapshot,
  type PreparedSearch,
  ProviderSelection,
  type SearchParams,
  SearchPreparation,
} from "../domain/listingSearch.js";
import { CachedListings } from "../schema.js";
import { fetchAutoDev } from "./listings/autoDev.js";
import { fetchMarketCheck } from "./listings/marketCheck.js";

const BLOCKED_DEALERS_FILE = "./blocked-dealers.json";
const BlockedDealersJson = Schema.fromJsonString(Schema.Array(Schema.String));

const CACHE_TTL_MS = 1000 * 60 * 60 * 24;

/**
 * The configuredKey helper treats a missing or blank environment credential
 * as an unavailable provider. The caller can then ask for a session key.
 */
const configuredKey = (name: string) =>
  Config.option(Config.Redacted(name)).pipe(
    Effect.map(Option.filter((key) => Redacted.value(key).trim().length > 0)),
  );

/**
 * The toCacheKey helper identifies a cache entry by the provider query
 * criteria. Dealer exclusions do not enter this key; cache preparation
 * applies the current exclusions to the saved records.
 */
const toCacheKey = ({
  zip,
  distance,
  engine,
  brand,
  model,
  milesRange,
  priceRange,
  state,
  yearRange,
}: SearchParams) =>
  pipe(
    [
      "listings",
      zip,
      String(distance),
      engine,
      brand,
      model,
      milesRange,
      priceRange,
      state,
      yearRange,
    ],
    Arr.map(Option.fromNullishOr),
    Arr.map(Option.getOrElse(() => "any")),
    Arr.join("_"),
  );

/**
 * The cachedSnapshot helper applies the current prepared search exclusions
 * when displaying a saved provider result, which may predate those rules.
 */
const cachedSnapshot = (
  search: PreparedSearch,
  cache: CachedListings,
): ListingsSnapshot => ({
  listings: filterSearchListings(search)(cache.listings),
  source: "Cache",
  status: `Cache · ${new Date(cache.timestamp).toISOString()}`,
});

/**
 * The ListingsService service resolves the cache and dealer exclusions
 * before the caller can initiate a provider request. Live searches use those
 * exclusions and the chosen credential. The caller receives cumulative
 * results until the stream completes, fails or is interrupted.
 */
export class ListingsService extends Context.Service<ListingsService>()(
  "ListingsService",
  {
    make: Effect.gen(function* () {
      const autoDevKey = yield* configuredKey("AUTO_DEV_API_KEY");
      const marketCheckKey = yield* configuredKey("MARKETCHECK_API_KEY");

      const configured = Option.orElse(
        Option.map(autoDevKey, (apiKey) =>
          ProviderSelection.cases.AutoDev.make({ apiKey }),
        ),
        () =>
          Option.map(marketCheckKey, (apiKey) =>
            ProviderSelection.cases.MarketCheck.make({ apiKey }),
          ),
      );

      const fs = yield* FileSystem.FileSystem;
      const http = yield* HttpClient.HttpClient;

      // KeyValueStore.toSchemaStore (effect/src/persistence/KeyValueStore.ts)
      // decodes saved cache entries and encodes writes using CachedListings.
      const cache = KeyValueStore.toSchemaStore(
        yield* KeyValueStore.KeyValueStore,
        CachedListings,
      );

      /**
       * The listBlockedDealers method reads the current saved dealer rules.
       * A missing or unreadable dealer file supplies an empty list.
       */
      const listBlockedDealers = () =>
        fs.readFileString(BLOCKED_DEALERS_FILE).pipe(
          Effect.flatMap(Schema.decodeEffect(BlockedDealersJson)),
          Effect.map(normalizeDealerNames),
          Effect.catch(() => Effect.succeed([] as string[])),
        );

      /**
       * The saveBlockedDealers helper replaces the saved exclusion list with
       * normalized dealer names. Callers receive any file write failure.
       */
      const saveBlockedDealers = (dealers: readonly string[]) =>
        fs.writeFileString(
          BLOCKED_DEALERS_FILE,
          Schema.encodeSync(BlockedDealersJson)(dealers),
        );

      /**
       * The prepareSearch method checks the requested location and filters
       * against the saved cache. A fresh entry is displayed automatically
       * when a key is configured and offered for confirmation otherwise.
       * A cache miss returns a prepared request; a failed cache read returns
       * a failure result before any provider request.
       * New dealer exclusions apply to this search even if saving them fails.
       */
      const prepareSearch = Effect.fn("ListingsService.prepareSearch")(
        function* (params: SearchParams) {
          const requested = normalizeDealerNames(params.blockDealers ?? []);

          const blockedDealers = pipe(
            yield* listBlockedDealers(),
            Arr.appendAll(requested),
            normalizeDealerNames,
          );

          yield* saveBlockedDealers(blockedDealers).pipe(
            Effect.orElseSucceed(() => undefined),
            Effect.when(Effect.succeed(requested.length > 0)),
          );

          const search: PreparedSearch = { params, blockedDealers };

          const cached = yield* cache.get(toCacheKey(params));

          const now = yield* Clock.currentTimeMillis;

          const entry = pipe(
            cached,
            Option.filter((entry) => now - entry.timestamp < CACHE_TTL_MS),
            Option.getOrUndefined,
          );

          const preparation: SearchPreparation = Match.value({
            entry,
            configured: Option.isSome(configured),
          }).pipe(
            Match.when(
              { entry: Match.defined, configured: false },
              ({ entry }) =>
                SearchPreparation.cases.CacheOffered.make({
                  search,
                  timestamp: entry.timestamp,
                  snapshot: cachedSnapshot(search, entry),
                }),
            ),

            Match.when(
              { entry: Match.defined, configured: true },
              ({ entry }) =>
                SearchPreparation.cases.Cached.make({
                  snapshot: cachedSnapshot(search, entry),
                }),
            ),

            Match.when({ configured: true }, () =>
              SearchPreparation.cases.LiveReady.make({ search }),
            ),

            Match.orElse(() =>
              SearchPreparation.cases.ProviderRequired.make({ search }),
            ),
          );

          return preparation;
        },
        Effect.catch(() =>
          Effect.succeed(
            SearchPreparation.cases.PreparationFailed.make({
              reason:
                "Could not read the listings cache. No API request was made.",
            }),
          ),
        ),
      );

      /**
       * The persistSnapshot helper timestamps the final eligible records
       * when the live search completes. A failed cache write fails the
       * listing stream so the caller can report that failure.
       */
      const persistSnapshot = Effect.fn("ListingsService.persistSnapshot")(
        function* (params: SearchParams, snapshot: ListingsSnapshot) {
          const timestamp = yield* Clock.currentTimeMillis;

          const entry: CachedListings = {
            timestamp,
            listings: snapshot.listings,
          };

          yield* cache.set(toCacheKey(params), entry);
        },
      );

      /**
       * The searchLive method accepts a prepared request and an explicit
       * provider selection. Auto.dev quota exhaustion switches to MarketCheck
       * only when its credential is configured. A completed provider stream
       * saves its final matching records for a later cache search.
       */
      const searchLive = (
        search: PreparedSearch,
        selection: ProviderSelection,
      ) => {
        const provider = ProviderSelection.match(selection, {
          Configured: () => configured,
          AutoDev: (credential) => Option.some(credential),
          MarketCheck: (credential) => Option.some(credential),
        });

        const recordRaw = Option.isSome(configured);

        const snapshots = Match.value(provider).pipe(
          Match.when(
            { _tag: "Some", value: { _tag: "MarketCheck" } },
            ({ value: { apiKey } }) =>
              fetchMarketCheck(search, apiKey, http, fs, recordRaw).pipe(
                Stream.mapError(
                  () =>
                    new Error(
                      "MarketCheck request failed. Check your key and connection.",
                    ),
                ),
              ),
          ),

          Match.when(
            { _tag: "Some", value: { _tag: "AutoDev" } },
            ({ value: { apiKey } }) =>
              fetchAutoDev(search, apiKey, marketCheckKey, http, fs, recordRaw),
          ),

          Match.orElse(() =>
            Stream.fail(
              new Error(
                "No API keys configured. Set AUTO_DEV_API_KEY or MARKETCHECK_API_KEY.",
              ),
            ),
          ),
        );

        // Sink.last receives the final snapshot of the provider stream.
        // Stream.tapSink (effect/src/Stream.ts) includes cache-write failure
        // in the same stream so the caller retains the records already shown.
        const persistFinalSnapshot = Sink.last<ListingsSnapshot>().pipe(
          Sink.mapEffect(
            Option.match({
              onNone: () => Effect.void,
              onSome: (snapshot) => persistSnapshot(search.params, snapshot),
            }),
          ),
        );

        return snapshots.pipe(Stream.tapSink(persistFinalSnapshot));
      };

      /**
       * The addBlockedDealers method persists the expanded exclusion list
       * and returns the normalized rules after the write succeeds. A file
       * write failure is returned to the caller.
       */
      const addBlockedDealers = Effect.fn("ListingsService.addBlockedDealers")(
        function* (dealers: readonly string[]) {
          const merged = pipe(
            yield* listBlockedDealers(),
            Arr.appendAll(dealers),
            normalizeDealerNames,
          );

          yield* saveBlockedDealers(merged);

          return merged;
        },
      );

      /**
       * The removeBlockedDealers method persists the remaining rules after
       * excluding the requested names. Name matching uses the saved list's
       * normalization. A file write failure is returned to the caller.
       */
      const removeBlockedDealers = Effect.fn(
        "ListingsService.removeBlockedDealers",
      )(function* (dealers: readonly string[]) {
        const removed = new Set(normalizeDealerNames(dealers));

        const remaining = pipe(
          yield* listBlockedDealers(),
          Arr.filter((dealer) => !removed.has(dealer)),
          normalizeDealerNames,
        );

        yield* saveBlockedDealers(remaining);

        return remaining;
      });

      /**
       * The clearBlockedDealers method persists an empty list. A subsequent
       * search will begin without saved dealer exclusions. A file write
       * failure is returned to the caller.
       */
      const clearBlockedDealers = Effect.fn(
        "ListingsService.clearBlockedDealers",
      )(function* () {
        yield* saveBlockedDealers([]);

        return [] as string[];
      });

      return {
        prepareSearch,
        searchLive,
        listBlockedDealers,
        addBlockedDealers,
        removeBlockedDealers,
        clearBlockedDealers,
      };
    }),
  },
) {
  /**
   * The ListingsService.layer value constructs the service with the application's file
   * system, HTTP client and disk cache. Its command consumers share this
   * instance when the application provides the layer.
   *
   * @see effect/ai-docs/src/01_effect/03_services/20_layer-composition.ts
   */
  static readonly layer = Layer.effect(
    ListingsService,
    ListingsService.make,
  ).pipe(
    Layer.provide(
      Layer.mergeAll(
        KeyValueStore.layerFileSystem("./cache").pipe(
          Layer.provide(NodeServices.layer),
        ),
        NodeHttpClient.layerUndici,
        NodeServices.layer,
      ),
    ),
  );
}

/**
 * The ListingsServiceApi type is inferred from the service implementation.
 * Consumers can supply a test layer with the same public operation contracts.
 */
export type ListingsServiceApi = Context.Service.Shape<typeof ListingsService>;
