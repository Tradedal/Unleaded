import { Array as Arr, Match, Option, pipe, Schema as S } from "effect";
import { AutoDevListing } from "../schema.js";

const ApiKey = S.Redacted(S.String, { disallowJsonEncode: true });

/**
 * The ProviderSelection schema distinguishes a credential supplied for this
 * search from a request to use the application's configured credential.
 * The redacted value prevents a pasted key from appearing in command logs.
 */
export const ProviderSelection = S.TaggedUnion({
  AutoDev: { apiKey: ApiKey },
  MarketCheck: { apiKey: ApiKey },
  Configured: {},
});

export type ProviderSelection = typeof ProviderSelection.Type;

/**
 * The SearchParams schema determines the provider request and cache key. The
 * CLI validates the year range, and the application's setup component collects
 * a ZIP when the invocation specifies neither a ZIP nor a state.
 */
export const SearchParams = S.Struct({
  zip: S.String,
  distance: S.Finite,
  engine: S.optional(S.String),
  brand: S.optional(S.String),
  model: S.optional(S.String),
  milesRange: S.optional(S.String),
  priceRange: S.optional(S.String),
  state: S.optional(S.String),
  yearRange: S.optional(S.String),
  blockDealers: S.optional(S.Array(S.String)),
});

export type SearchParams = typeof SearchParams.Type;

/**
 * The ListingsSnapshot schema represents all matching records returned by its current
 * source so far. When Auto.dev exhausts its quota, the next provider supplies
 * its own records and the source field identifies the switch.
 */
export const ListingsSnapshot = S.Struct({
  listings: S.Array(AutoDevListing),
  status: S.String,
  source: S.optional(
    S.Literals(["Cache", "Auto.dev", "MarketCheck", "Auto.dev → MarketCheck"]),
  ),
});

export type ListingsSnapshot = typeof ListingsSnapshot.Type;

/**
 * The PreparedSearch schema retains the effective dealer exclusions at the time the
 * listing service examined the cache. A subsequent live request uses the
 * same exclusions without having to repeat the dealer file update.
 */
export const PreparedSearch = S.Struct({
  params: SearchParams,
  blockedDealers: S.Array(S.String),
});

export type PreparedSearch = typeof PreparedSearch.Type;

/**
 * The SearchPreparation schema identifies the next decision for the caller. A fresh
 * cached result can be accepted immediately, offered for confirmation, or
 * bypassed in favor of a live request. A cache read failure includes its
 * displayable reason and prevents the caller from silently issuing a paid query.
 */
export const SearchPreparation = S.TaggedUnion({
  CacheOffered: {
    search: PreparedSearch,
    timestamp: S.Finite,
    snapshot: ListingsSnapshot,
  },

  Cached: { snapshot: ListingsSnapshot },

  ProviderRequired: { search: PreparedSearch },

  LiveReady: { search: PreparedSearch },

  PreparationFailed: { reason: S.String },
});

export type SearchPreparation = typeof SearchPreparation.Type;

/**
 * The normalizeEngineFilter function prepares lower-case fuel comparisons and treats a blank filter as
 * a search for any fuel.
 */
export const normalizeEngineFilter = (
  engine: string | undefined,
): string | undefined =>
  pipe(
    engine,
    Option.fromNullishOr,
    Option.map((value) => value.trim().toLowerCase()),
    Option.filter((value) => value.length > 0),
    Option.getOrUndefined,
  );

const normalizeDealerName = (dealer: string): string =>
  dealer.trim().toLowerCase();

/**
 * The normalizeDealerNames function matches dealer names regardless of capitalization
 * or surrounding whitespace, so the stored list uses the same normalization.
 */
export const normalizeDealerNames = (dealers: readonly string[]): string[] =>
  pipe(
    dealers,
    Arr.map(normalizeDealerName),
    Arr.filter((dealer) => dealer.length > 0),
    Arr.dedupe,
  );

const matchesEngineFilter = (
  engine: string | undefined,
  listing: AutoDevListing,
): boolean =>
  Match.value({
    engine: normalizeEngineFilter(engine),
    fuel: listing.vehicle.fuel.toLowerCase(),
    type: listing.vehicle.type?.toLowerCase() ?? "",
    series: listing.vehicle.series?.toLowerCase() ?? "",
  }).pipe(
    Match.when({ engine: undefined }, () => true),

    Match.when(
      { engine: Match.is("electric", "ev") },
      ({ fuel, type }) => fuel === "electric" || type === "electric",
    ),

    Match.when(
      { engine: Match.is("hybrid", "phev") },
      ({ series, type }) =>
        type === "hybrid" ||
        series.includes("gas/electric hybrid") ||
        series.includes("plug-in hybrid"),
    ),

    Match.when(
      { engine: Match.is("gas", "gasoline") },
      ({ fuel, series, type }) =>
        fuel !== "electric" &&
        type !== "electric" &&
        type !== "hybrid" &&
        !series.includes("gas/electric hybrid") &&
        !series.includes("plug-in hybrid"),
    ),

    Match.orElse(
      ({ fuel, engine, type }) => fuel === engine || type === engine,
    ),
  );

/**
 * The filterSearchListings function applies to both cached records and each live provider
 * page because the provider fuel fields and dealer names require the same
 * application-level comparison.
 */
export const filterSearchListings = ({
  params,
  blockedDealers,
}: PreparedSearch) => {
  const excluded = new Set(blockedDealers);

  return (listings: readonly AutoDevListing[]): readonly AutoDevListing[] =>
    Arr.filter(
      listings,
      (listing) =>
        matchesEngineFilter(params.engine, listing) &&
        !Option.exists(
          Option.map(
            Option.fromNullishOr(listing.retailListing.dealer),
            normalizeDealerName,
          ),
          (dealer) => excluded.has(dealer),
        ),
    );
};
