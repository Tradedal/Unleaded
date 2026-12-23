import {
  Array as Arr,
  Match,
  Order,
  pipe,
  Predicate,
  Schema,
  String as Str,
} from "effect";
import { UiSchema } from "effect/ui";
import {
  bodyType,
  filterListings,
  meetsMinimumYear,
  SortKey,
  SortDir,
  sortListings,
} from "../domain/sorting.ts";
import type { AutoDevListing } from "../schema.ts";

/**
 * The Filter schema identifies the available filter selectors so typing and
 * selection messages refer to the same criteria.
 */
const Filter = Schema.Literals([
  "brand",
  "model",
  "minimum year",
  "fuel",
  "body type",
]);
type Filter = typeof Filter.Type;

const ChoiceValue = Schema.NullOr(Schema.String);

/**
 * The Editor schema keeps the temporary search text or selector choice
 * separate from the currently applied filter criteria.
 */
export const Editor = UiSchema.TaggedEnum({
  Browse: {},
  Search: { draft: Schema.String },
  Select: {
    filter: Filter,
    query: Schema.String,
    selected: Schema.optionalKey(ChoiceValue),
  },
});

/**
 * The Model schema retains the applied search, filters, order and page while
 * the dashboard receives fresh listing data.
 */
export const Model = Schema.Struct({
  editor: Editor,
  search: Schema.String,
  sortKey: Schema.NullOr(SortKey),
  sortDir: SortDir,
  page: Schema.Int,
  cpoOnly: Schema.Boolean,
  brandFilter: Schema.NullOr(Schema.String),
  modelFilter: Schema.NullOr(Schema.String),
  yearFilter: Schema.NullOr(Schema.Int),
  fuelFilter: Schema.NullOr(Schema.String),
  bodyFilter: Schema.NullOr(Schema.String),
});
export type Model = typeof Model.Type;

/**
 * The initialModel value starts each dashboard with all records eligible.
 */
export const initialModel: Model = {
  editor: Editor.Browse(),
  search: "",
  sortKey: null,
  sortDir: "asc",
  page: 0,
  cpoOnly: false,
  brandFilter: null,
  modelFilter: null,
  yearFilter: null,
  fuelFilter: null,
  bodyFilter: null,
};

/**
 * The Message schema connects the dashboard's shortcuts and native input
 * events to updates of the active editor or applied criteria.
 */
export const Message = UiSchema.TaggedEnum({
  SearchOpened: {},
  SearchEdited: { draft: Schema.String },
  SearchApplied: { search: Schema.String },
  SearchCleared: {},
  FilterOpened: { filter: Filter },
  FilterTyped: { text: Schema.String },
  FilterErased: {},
  SelectionChanged: { value: ChoiceValue },
  FilterApplied: { value: ChoiceValue },
  EditorCancelled: {},
  FiltersReset: {},
  CpoToggled: {},
  SortCycled: { key: SortKey },
  PageRequested: {
    direction: Schema.Literals([-1, 1]),
    fromScroll: Schema.Boolean,
  },
  ListingsChanged: {},
  VerticalScrolled: { direction: Schema.Literals([-1, 1]) },
  TableScrolled: { x: Schema.Int, y: Schema.Int },
  QuitRequested: {},
});
export type Message = typeof Message.Type;

type FilterChoice = {
  readonly label: string;
  readonly value: string | null;
};

const filterChoices = (
  listings: readonly AutoDevListing[],
  model: Model,
  filter: Filter,
) => {
  const values = Match.value(filter).pipe(
    Match.when("brand", () =>
      pipe(
        listings,
        Arr.map(({ vehicle }) => vehicle.make),
        Arr.filter((make) => make.length > 0),
        Arr.dedupe,
        Arr.sort(Order.String),
      ),
    ),

    Match.when("model", () =>
      pipe(
        listings,
        Arr.filter(
          ({ vehicle }) =>
            model.brandFilter === null || vehicle.make === model.brandFilter,
        ),
        Arr.map(({ vehicle }) => vehicle.model),
        Arr.filter((value) => value.length > 0),
        Arr.dedupe,
        Arr.sort(Order.String),
      ),
    ),

    Match.when("minimum year", () =>
      pipe(
        listings,
        Arr.map(({ vehicle }) => vehicle.year),
        Arr.dedupe,
        Arr.sort(Order.flip(Order.Number)),
        Arr.map(String),
      ),
    ),

    Match.when("body type", () =>
      pipe(
        listings,
        Arr.map(bodyType),
        Arr.filter(Predicate.isNotUndefined),
        Arr.dedupe,
        Arr.sort(Order.String),
      ),
    ),

    Match.when("fuel", () =>
      pipe(
        listings,
        Arr.filter(
          (listing) =>
            (model.brandFilter === null ||
              listing.vehicle.make === model.brandFilter) &&
            (model.modelFilter === null ||
              listing.vehicle.model === model.modelFilter) &&
            meetsMinimumYear(model.yearFilter, listing),
        ),
        Arr.map(({ vehicle }) => vehicle.fuel),
        Arr.dedupe,
        Arr.sort(Order.String),
      ),
    ),
    Match.exhaustive,
  );

  const choices: readonly FilterChoice[] = pipe(
    values,
    Arr.map((value): FilterChoice => ({ label: value, value })),
    Arr.prepend({
      label: `All ${filter.replace("minimum ", "")}s`,
      value: null,
    }),
  );

  return choices;
};

/**
 * The matchingChoices function filters the eligible choices by the editor
 * query. It preserves their ordering and the distinct value for clearing the
 * filter when the query matches its label.
 */
export const matchingChoices = (
  listings: readonly AutoDevListing[],
  model: Model,
  filter: Filter,
  query: string,
) => {
  const matches: readonly FilterChoice[] = pipe(
    filterChoices(listings, model, filter),
    Arr.filter((choice) =>
      Str.toLowerCase(choice.label).includes(Str.toLowerCase(query)),
    ),
  );

  return matches;
};

/**
 * The filteredListings function reads the committed dashboard criteria so
 * temporary editor text does not change the underlying result count.
 */
export const filteredListings = (
  listings: readonly AutoDevListing[],
  model: Model,
) =>
  filterListings(
    listings,
    model.search,
    model.cpoOnly,
    model.brandFilter,
    model.modelFilter,
    model.yearFilter,
    model.fuelFilter,
    model.bodyFilter,
  );

const pageSize = 15;

/**
 * The totalPages function keeps the first page available when no listing
 * matches, allowing the dashboard to report an empty result as page one.
 */
export const totalPages = (count: number) =>
  Math.max(1, Math.ceil(count / pageSize));

/**
 * The pageListings function orders the matching records before taking the
 * current page, so a sort change and page navigation use the same ordering.
 */
export const pageListings = (
  filtered: readonly AutoDevListing[],
  model: Model,
) => {
  const rows: readonly AutoDevListing[] = pipe(
    sortListings(filtered, model.sortKey, model.sortDir),
    Arr.drop(model.page * pageSize),
    Arr.take(pageSize),
  );

  return rows;
};

/**
 * The filterCounts function counts available selector values without their
 * clearing option. The CPO count reflects the currently matching records.
 */
export const filterCounts = (
  listings: readonly AutoDevListing[],
  model: Model,
  filtered: readonly AutoDevListing[],
) => ({
  brands: filterChoices(listings, model, "brand").length - 1,
  models: filterChoices(listings, model, "model").length - 1,
  years: filterChoices(listings, model, "minimum year").length - 1,
  bodies: filterChoices(listings, model, "body type").length - 1,
  fuels: filterChoices(listings, model, "fuel").length - 1,
  cpo: Arr.filter(filtered, (listing) => Boolean(listing.retailListing.cpo))
    .length,
});
