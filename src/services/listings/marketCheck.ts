import {
  Effect,
  type FileSystem,
  Match,
  Option,
  pipe,
  Redacted,
  Schema,
  Stream,
} from "effect";
import { type HttpClient, HttpClientRequest, UrlParams } from "effect/http";
import {
  normalizeEngineFilter,
  type ListingsSnapshot,
  type PreparedSearch,
} from "../../domain/listingSearch.js";
import { MarketCheckResponse } from "../../schema.js";
import {
  providerLocation,
  providerModelQuery,
  type ProviderPage,
  providerSnapshots,
  providerYearRange,
  readProviderResponse,
} from "./providerRequest.js";

const BASE_URL = "https://api.marketcheck.com/v2/search/car/active";
const PAGE_SIZE = 50;
const MAX_RADIUS = 100;

/**
 * The providerFuel helper translates fuel aliases for MarketCheck's query
 * vocabulary before the common listing filter checks returned records.
 */
const providerFuel = (engine: string | undefined): string | undefined =>
  Match.value(normalizeEngineFilter(engine)).pipe(
    Match.when(undefined, () => undefined),
    Match.when("ev", () => "electric"),
    Match.when("phev", () => "hybrid"),
    Match.when("gas", () => "gasoline"),
    Match.orElse((normalized) => normalized),
  );

/**
 * The nextStart helper advances by the requested page size when MarketCheck
 * returned a full page and its reported total exceeds the consumed count.
 */
const nextStart = (
  start: number,
  response: typeof MarketCheckResponse.Type,
): Option.Option<number> =>
  pipe(
    response.total,
    Option.fromNullishOr,
    Option.filter(() => response.listings.length >= PAGE_SIZE),
    Option.filter((count) => start + response.listings.length < count),
    Option.map(() => start + PAGE_SIZE),
  );

/**
 * The fetchMarketCheck stream uses result offsets, starting at zero. The
 * provider receives a radius of at most 100 miles and a fuel query expressed
 * in its terminology; its decoded listings then use the application's
 * common search filter.
 *
 * @see effect/src/Stream.ts, Stream.paginate
 * @see effect/src/http/HttpClientRequest.ts, setUrlParams
 */
export const fetchMarketCheck = (
  search: PreparedSearch,
  apiKey: Redacted.Redacted,
  http: HttpClient.HttpClient,
  fs: FileSystem.FileSystem,
  recordRaw: boolean,
) => {
  const { params } = search;
  const location = providerLocation(params);

  return Stream.paginate(0, (start) =>
    HttpClientRequest.get(BASE_URL).pipe(
      HttpClientRequest.setUrlParams(
        UrlParams.fromInput({
          zip: location.zip,
          state: location.state,
          api_key: Redacted.value(apiKey),
          model: providerModelQuery(params.model),
          make: params.brand,
          start: String(start),
          rows: String(PAGE_SIZE),
          radius: String(Math.min(Math.max(params.distance, 1), MAX_RADIUS)),
          year_range: providerYearRange(params.yearRange),
          miles_range: params.milesRange,
          price_range: params.priceRange,
          fuel_type: providerFuel(params.engine),
        }),
      ),

      http.execute,

      Effect.flatMap((response) =>
        readProviderResponse(
          response,
          "marketcheck",
          start,
          fs,
          `./cache/raw_marketcheck_${start}.json`,
          recordRaw,
        ),
      ),

      Effect.flatMap(Schema.decodeUnknownEffect(MarketCheckResponse)),

      Effect.map((response) => {
        const result: readonly [
          readonly ProviderPage[],
          Option.Option<number>,
        ] = [
          [{ listings: response.listings, total: response.total }],
          nextStart(start, response),
        ];

        return result;
      }),
    ),
  ).pipe(
    providerSnapshots(search, "MarketCheck"),
    Stream.prepend<ListingsSnapshot>([
      { listings: [], status: "Querying MarketCheck API" },
    ]),
  );
};
