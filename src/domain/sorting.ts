import { Match, Option, Order, Array as A, pipe, Schema } from "effect";
import type { AutoDevListing } from "../schema.ts";

/**
 * The SortKey schema identifies the listing field chosen for ordering. The
 * dashboard's shortcut and the sorting function use the same choices.
 */
export const SortKey = Schema.Literals(["price", "miles", "year", "listed"]);
export type SortKey = typeof SortKey.Type;

/**
 * The SortDir schema selects ascending or descending order for the chosen
 * listing field.
 */
export const SortDir = Schema.Literals(["asc", "desc"]);
export type SortDir = typeof SortDir.Type;

const orderByPrice: Order.Order<AutoDevListing> = Order.mapInput(
  Order.Number,
  (l: AutoDevListing) => l.retailListing.price ?? Number.MAX_SAFE_INTEGER,
);

const orderByMiles: Order.Order<AutoDevListing> = Order.mapInput(
  Order.Number,
  (l: AutoDevListing) => l.retailListing.miles ?? 0,
);

const orderByYear: Order.Order<AutoDevListing> = Order.mapInput(
  Order.Number,
  (l: AutoDevListing) => l.vehicle.year,
);

const orderByListed: Order.Order<AutoDevListing> = Order.mapInput(
  Order.Number,
  (l: AutoDevListing) => Date.parse(l.createdAt),
);

const orderMap: Record<SortKey, Order.Order<AutoDevListing>> = {
  price: orderByPrice,
  miles: orderByMiles,
  year: orderByYear,
  listed: orderByListed,
};

const getOrder = (key: SortKey): Order.Order<AutoDevListing> => orderMap[key];

/**
 * The bodyType function uses the normalized body style when supplied and
 * otherwise the provider's style. Both filter options and search matching
 * use this value.
 */
export const bodyType = ({ vehicle }: AutoDevListing) =>
  vehicle.bodyStyle || vehicle.style || undefined;

const matchesSearch = (search: string) => {
  const needle = search.toLowerCase();

  return (l: AutoDevListing): boolean =>
    String(l.vehicle.trim ?? "")
      .toLowerCase()
      .includes(needle) ||
    bodyType(l)?.toLowerCase().includes(needle) ||
    l.vehicle.model.toLowerCase().includes(needle) ||
    String(l.vehicle.exteriorColor ?? "")
      .toLowerCase()
      .includes(needle) ||
    l.retailListing.city.toLowerCase().includes(needle) ||
    (l.retailListing.dealer ?? "").toLowerCase().includes(needle);
};

/**
 * The meetsMinimumYear predicate includes vehicles manufactured in or after
 * the selected year. A cleared year filter permits any model year.
 */
export const meetsMinimumYear = (
  minimumYear: number | null,
  listing: AutoDevListing,
): boolean =>
  pipe(
    minimumYear,
    Option.fromNullishOr,
    Option.match({
      onNone: () => true,
      onSome: (year) =>
        Order.isGreaterThanOrEqualTo(Order.Number)(listing.vehicle.year, year),
    }),
  );

/**
 * The filterListings function applies the dashboard's committed criteria
 * together. Counts, sorting and paging operate on the resulting records.
 */
export const filterListings = (
  listings: readonly AutoDevListing[],
  search: string,
  cpoOnly: boolean,
  brandFilter: string | null,
  modelFilter: string | null,
  yearFilter: number | null,
  fuelFilter: string | null,
  bodyFilter: string | null,
): readonly AutoDevListing[] =>
  pipe(
    listings,
    A.filter(
      (listing) =>
        (brandFilter === null || listing.vehicle.make === brandFilter) &&
        (modelFilter === null || listing.vehicle.model === modelFilter) &&
        meetsMinimumYear(yearFilter, listing) &&
        (fuelFilter === null || listing.vehicle.fuel === fuelFilter) &&
        (bodyFilter === null || bodyType(listing) === bodyFilter) &&
        (search.length === 0 || matchesSearch(search)(listing)) &&
        (!cpoOnly || Boolean(listing.retailListing.cpo)),
    ),
  );

const applyDirection = (
  sorted: AutoDevListing[],
  dir: SortDir,
): AutoDevListing[] =>
  Match.value(dir).pipe(
    Match.when("desc", () => A.reverse(sorted)),
    Match.orElse(() => sorted),
  );

/**
 * The sortListings function preserves the input order when the sort shortcut
 * is cleared and applies the selected order otherwise.
 */
export const sortListings = (
  listings: readonly AutoDevListing[],
  key: SortKey | null,
  dir: SortDir,
): AutoDevListing[] =>
  Option.match(Option.fromNullishOr(key), {
    onNone: () => A.fromIterable(listings),
    onSome: (sortKey) =>
      applyDirection(A.sort(listings, getOrder(sortKey)), dir),
  });
