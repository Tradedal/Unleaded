import {
  Array as Arr,
  Data,
  Effect,
  type FileSystem,
  Match,
  Option,
  pipe,
  Schema as S,
  Stream,
} from "effect";
import type { HttpClientResponse } from "effect/http";
import { resolveModelQuery } from "../../domain/modelNormalizer.ts";
import {
  filterSearchListings,
  type ListingsSnapshot,
  type PreparedSearch,
  type SearchParams,
} from "../../domain/listingSearch.ts";
import type { AutoDevListing } from "../../schema.ts";

const ApiResponseJson = S.fromJsonString(S.Unknown);

const ApiErrorPayload = S.Struct({
  error: S.optional(S.String),
  message: S.optional(S.String),
  detail: S.optional(S.String),
});

const MAX_ERROR_BODY_PREVIEW = 400;

type SearchProvider = "auto.dev" | "marketcheck";

/**
 * The ApiRequestError class carries the HTTP status and requested page so
 * the Auto.dev workflow can distinguish quota exhaustion from other failures.
 */
export class ApiRequestError extends Data.TaggedError("ApiRequestError")<{
  readonly message: string;
  readonly provider: SearchProvider;
  readonly status: number;
  readonly page: number;
}> {}

/**
 * The errorBodyPreview helper limits the response text included in parsing
 * diagnostics when a provider returns an unexpected body.
 */
const errorBodyPreview = (body: string): string =>
  Match.value(body.length <= MAX_ERROR_BODY_PREVIEW).pipe(
    Match.when(true, () => body),
    Match.orElse(() => `${body.slice(0, MAX_ERROR_BODY_PREVIEW)}...`),
  );

/**
 * The extractApiErrorMessage helper prefers a non-empty provider detail,
 * error or message when interpreting an HTTP failure.
 */
const extractApiErrorMessage = (payload: unknown): string | undefined =>
  pipe(
    payload,
    S.decodeUnknownOption(ApiErrorPayload),
    Option.flatMap(({ detail, error, message }) =>
      Arr.findFirst(
        [error, message, detail],
        (value): value is string =>
          value !== undefined && value.trim().length > 0,
      ),
    ),
    Option.map((value) => value.trim()),
    Option.getOrUndefined,
  );

/**
 * The readProviderResponse function optionally retains the original response
 * for configured-key diagnostics. The caller receives parsed JSON
 * only for a successful HTTP response; malformed JSON and HTTP errors fail
 * before it decodes the provider's listing schema.
 *
 * @see effect/src/http/HttpIncomingMessage.ts, HttpIncomingMessage.text
 * @see effect/ai-docs/src/01_effect/01_basics/02_effect-fn.ts
 */
export const readProviderResponse = Effect.fn("Listings.readProviderResponse")(
  function* (
    response: HttpClientResponse.HttpClientResponse,
    provider: SearchProvider,
    page: number,
    fs: FileSystem.FileSystem,
    rawFile: string,
    recordRaw: boolean,
  ) {
    const body = yield* response.text;

    yield* fs
      .writeFileString(rawFile, body)
      .pipe(Effect.when(Effect.succeed(recordRaw)));

    const parsed = yield* S.decodeEffect(ApiResponseJson)(body).pipe(
      Effect.mapError(
        (error) =>
          new Error(
            `Failed to parse ${provider} API response for page ${page} (HTTP ${response.status}): ${error.message}. Body: ${errorBodyPreview(body)}`,
          ),
      ),
    );

    return yield* Match.value(response.status >= 400).pipe(
      Match.when(true, () =>
        Effect.fail(
          new ApiRequestError({
            provider,
            page,
            status: response.status,
            message: `${provider} API request failed on page ${page} (HTTP ${response.status}): ${extractApiErrorMessage(parsed) ?? `Unexpected body format: ${errorBodyPreview(body)}`}`,
          }),
        ),
      ),

      Match.orElse(() => Effect.succeed(parsed)),
    );
  },
);

/**
 * The providerModelQuery function expands recognized model families into the
 * comma-separated query that both providers accept.
 */
export const providerModelQuery = (
  model: SearchParams["model"],
): string | undefined =>
  pipe(
    model,
    Option.fromNullishOr,
    Option.map(resolveModelQuery),
    Option.map(Arr.join(",")),
    Option.getOrUndefined,
  );

/**
 * The providerLocation function omits the state when the search includes a
 * ZIP code, since providers use that ZIP and distance to determine the area.
 */
export const providerLocation = ({ zip, state }: SearchParams) => {
  const normalizedZip = zip.trim();

  const location: {
    readonly zip: string | undefined;
    readonly state: string | undefined;
  } = {
    zip: Option.getOrUndefined(
      Option.liftPredicate(normalizedZip, (value) => value.length > 0),
    ),
    state: pipe(
      state,
      Option.fromNullishOr,
      Option.map((value) => value.trim().toUpperCase()),
      Option.filter((value) => value.length > 0 && normalizedZip.length === 0),
      Option.getOrUndefined,
    ),
  };

  return location;
};

/**
 * The providerYearRange function supplies the default range when a caller
 * leaves the range unspecified. CLI invocations validate a supplied range.
 */
export const providerYearRange = (range: SearchParams["yearRange"]): string =>
  range?.trim() ?? "2023-2026";

/**
 * The ProviderPage type retains the provider's total before local fuel and dealer
 * exclusions are applied. That total describes remote progress, while each
 * resulting snapshot contains only the eligible listing records.
 */
export type ProviderPage = {
  readonly listings: readonly AutoDevListing[];
  readonly total: number | undefined;
};

/**
 * The providerSnapshots transformation builds cumulative results for one
 * provider. Each new page contributes only records matching the prepared
 * search, while the original provider count remains visible in its status.
 *
 * @see effect/src/Stream.ts, Stream.mapAccum
 */
export const providerSnapshots = (
  search: PreparedSearch,
  source: "Auto.dev" | "MarketCheck",
) => {
  const filter = filterSearchListings(search);

  const label = Match.value(source).pipe(
    Match.when("Auto.dev", () => "AUTO.dev"),
    Match.when("MarketCheck", () => "MarketCheck"),
    Match.exhaustive,
  );

  return Stream.mapAccum(
    (): readonly AutoDevListing[] => [],
    (previous, page: ProviderPage) => {
      const listings = Arr.appendAll(previous, filter(page.listings));

      const total = Option.match(Option.fromNullishOr(page.total), {
        onNone: () => "",
        onSome: (count) => ` / ${count}`,
      });

      const snapshot: ListingsSnapshot = {
        listings,
        source,
        status: `${label} loaded ${listings.length}${total}`,
      };

      return [listings, [snapshot]] as const;
    },
  );
};
