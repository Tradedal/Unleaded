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
import type {
  ListingsSnapshot,
  PreparedSearch,
} from "../../domain/listingSearch.js";
import { ApiResponse } from "../../schema.js";
import {
  ApiRequestError,
  providerLocation,
  providerModelQuery,
  type ProviderPage,
  providerSnapshots,
  providerYearRange,
  readProviderResponse,
} from "./providerRequest.js";
import { fetchMarketCheck } from "./marketCheck.js";

const BASE_URL = "https://api.auto.dev/listings";
const PAGE_SIZE = 100;

/**
 * The pageFromLink helper reads the positive page number from Auto.dev's
 * next-page link so the search can continue when no total is reported.
 */
const pageFromLink = (url: string): Option.Option<number> =>
  pipe(
    Option.fromNullishOr(url.match(/[?&]page=(\d+)\b/)),
    Option.flatMap((match) => Option.fromNullishOr(match[1])),
    Option.map(Number),
    Option.filter((number) => Number.isInteger(number) && number > 0),
  );

/**
 * The nextPage helper ends pagination on an empty provider page. For a
 * populated page it uses the reported total first, then the next-page link.
 */
const nextPage = (
  page: number,
  response: typeof ApiResponse.Type,
): Option.Option<number> =>
  Match.value({ count: response.data.length, total: response.total }).pipe(
    Match.when({ count: 0 }, () => Option.none<number>()),

    Match.when(
      {
        total: (total: number | undefined) =>
          total !== undefined && page * PAGE_SIZE < total,
      },
      () => Option.some(page + 1),
    ),

    Match.orElse(() =>
      Option.flatMap(Option.fromNullishOr(response.links?.next), pageFromLink),
    ),
  );

/**
 * The isAutoDevQuotaError predicate recognizes both an HTTP 429 response
 * and a provider error describing a rate limit or exhausted credits.
 */
const isAutoDevQuotaError = (error: unknown): boolean =>
  Match.value(error).pipe(
    Match.whenAnd(
      Match.instanceOf(ApiRequestError),
      { provider: "auto.dev", status: 429 },
      () => true,
    ),

    Match.whenAnd(
      Match.instanceOf(ApiRequestError),
      {
        provider: "auto.dev",
        message: (message: string) =>
          /too many requests|rate limit|quota|insufficient credits/i.test(
            message,
          ),
      },
      () => true,
    ),

    Match.orElse(() => false),
  );

/**
 * The fetchAutoDev stream uses the provider's numbered pages, beginning at
 * page one. It publishes the accumulated matching records as each page arrives
 * and switches to MarketCheck if Auto.dev exhausts its quota and a second
 * credential is configured. Other provider failures end the stream.
 *
 * @see effect/src/Stream.ts, Stream.paginate
 * @see effect/src/http/HttpClientRequest.ts, setUrlParams
 */
export const fetchAutoDev = (
  search: PreparedSearch,
  apiKey: Redacted.Redacted,
  marketCheckKey: Option.Option<Redacted.Redacted>,
  http: HttpClient.HttpClient,
  fs: FileSystem.FileSystem,
  recordRaw: boolean,
) => {
  const { params } = search;
  const location = providerLocation(params);

  const recoverAutoDevFailure = (error: unknown) =>
    Match.value({
      quota: isAutoDevQuotaError(error),
      key: marketCheckKey,
    }).pipe(
      Match.when({ quota: true, key: { _tag: "Some" } }, ({ key: { value } }) =>
        fetchMarketCheck(search, value, http, fs, recordRaw).pipe(
          Stream.map(
            ({ listings, status }): ListingsSnapshot => ({
              listings,
              source: "Auto.dev → MarketCheck",
              status: `Auto.dev quota reached · ${status}`,
            }),
          ),

          Stream.mapError(
            () =>
              new Error("Auto.dev quota reached. MarketCheck request failed."),
          ),
        ),
      ),

      Match.when({ quota: true }, () =>
        Stream.fail(
          new Error(
            "Auto.dev quota reached. MARKETCHECK_API_KEY is not configured.",
          ),
        ),
      ),

      Match.orElse(() =>
        Stream.fail(
          new Error("Auto.dev request failed. Check your key and connection."),
        ),
      ),
    );

  return Stream.paginate(1, (page) =>
    HttpClientRequest.bearerToken(
      HttpClientRequest.get(BASE_URL),
      Redacted.value(apiKey),
    ).pipe(
      HttpClientRequest.setUrlParams(
        UrlParams.fromInput({
          zip: location.zip,
          state: location.state,
          includes: "total",
          limit: String(PAGE_SIZE),
          page: String(page),
          distance: String(params.distance),
          "retailListing.miles": params.milesRange ?? "0-25100",
          "retailListing.price": params.priceRange ?? "0-50000",
          "vehicle.year": providerYearRange(params.yearRange),
          "vehicle.fuel": params.engine,
          "vehicle.make": params.brand,
          "vehicle.model": providerModelQuery(params.model),
        }),
      ),

      http.execute,

      Effect.flatMap((response) =>
        readProviderResponse(
          response,
          "auto.dev",
          page,
          fs,
          `./cache/raw_page_${page}.json`,
          recordRaw,
        ),
      ),

      Effect.flatMap(Schema.decodeUnknownEffect(ApiResponse)),

      Effect.map((response) => {
        const result: readonly [
          readonly ProviderPage[],
          Option.Option<number>,
        ] = [
          [{ listings: response.data, total: response.total }],
          nextPage(page, response),
        ];

        return result;
      }),
    ),
  ).pipe(
    providerSnapshots(search, "Auto.dev"),
    Stream.prepend<ListingsSnapshot>([
      { listings: [], status: "Querying AUTO.dev API" },
    ]),
    Stream.catch(recoverAutoDevFailure),
  );
};
