import { OpenTui } from "@effect/ui-opentui";
import { formatDistanceToNowStrict } from "date-fns";
import { Array as Arr, Match, Option, Schema, Stream } from "effect";
import { Subscription, UiSchema } from "effect/ui";
import type { AutoDevListing } from "../schema.ts";
import type { SortKey } from "../domain/sorting.ts";
import type { ListingsData } from "./listingsData.ts";
import { listingsTable } from "./listingScroll.ts";
import {
  Editor,
  Message,
  type Model,
  filterCounts,
  filteredListings,
  matchingChoices,
  pageListings,
  totalPages,
} from "./dashboardModel.ts";

const spinner = Array.from("⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏");

const Tick = UiSchema.TaggedEnum({ Tick: {} });
const Loading = OpenTui.component({
  name: "LoadingListings",
  model: Schema.Int,
  message: Tick,
  props: Schema.Struct({ status: Schema.String }),
}).make({
  init: () => 0,
  subscriptions: () => [
    Subscription.make("loading", Stream.tick(100).pipe(Stream.as(Tick.Tick()))),
  ],
  update: ($) => ($.model + 1) % spinner.length,
  view: (h, frame) =>
    h.text
      .style({ flexShrink: 0 })
      .children(
        h.span.style({ fg: "green" }).children(spinner[frame], " "),
        h.span.style({ fg: "yellow" }).children(h.props.status),
      ),
});

// The locale.formatDistance option (date-fns/formatDistanceStrict.d.ts)
// keeps the library's rounding and unit selection while the Listed heading
// supplies the context for compact ages.
const listedAgeUnits = {
  lessThanXSeconds: "s",
  xSeconds: "s",
  halfAMinute: "min",
  lessThanXMinutes: "min",
  xMinutes: "min",
  aboutXHours: "hr",
  xHours: "hr",
  xDays: "d",
  aboutXWeeks: "wk",
  xWeeks: "wk",
  aboutXMonths: "mo",
  xMonths: "mo",
  aboutXYears: "yr",
  xYears: "yr",
  overXYears: "yr",
  almostXYears: "yr",
} as const;

/**
 * The ListingsTable view uses one column layout for headings and values.
 * The native scrollbox keeps wider columns and rows available to navigation.
 */
const ListingsTable = (
  h: OpenTui.H<Message>,
  {
    visible,
    columns,
    compact,
    total,
    failed,
    loading,
  }: {
    readonly visible: readonly AutoDevListing[];
    readonly columns: number;
    readonly compact: boolean;
    readonly total: number;
    readonly failed: boolean;
    readonly loading: boolean;
  },
) => {
  const layout = [
    ["Year", 6],
    ["Make", [10, 8][Number(compact)]],
    ["Model", [10, 8][Number(compact)]],
    ...Match.value(columns >= 185).pipe(
      Match.when(
        true,
        () =>
          [
            ["Trim", 10],
            ["Color", 6],
            ["Miles", 7],
            ["Acc", 4],
            ["Own", 4],
            ["CPO", 4],
            ["Price", 9],
          ] as const,
      ),
      Match.orElse(
        () =>
          [
            ["Price", 9],
            ["Miles", 7],
            ["Trim", 10],
            ["Color", 6],
            ["Acc", 4],
            ["Own", 4],
            ["CPO", 4],
          ] as const,
      ),
    ),
    ["Location", 16],
    ["Dealer", 14],
    ["Listed", 7],
    ["VIN", 10],
    ["Links", 17],
  ] as const;

  const cell = (title: (typeof layout)[number][0], listing: AutoDevListing) => {
    const { vehicle, retailListing: sale, history, vin, createdAt } = listing;

    return Match.value(title).pipe(
      Match.when("Year", () => String(vehicle.year)),
      Match.when("Make", () => vehicle.make),
      Match.when("Model", () => String(vehicle.model)),
      Match.when("Trim", () => String(vehicle.trim ?? "")),
      Match.when("Color", () => vehicle.exteriorColor ?? ""),
      Match.when("Miles", () => String(sale.miles ?? "?")),
      Match.when("Acc", () => String(history?.accidentCount ?? "?")),
      Match.when("Own", () => String(history?.ownerCount ?? "?")),
      Match.when("CPO", () =>
        Match.value(sale.cpo).pipe(
          Match.when(true, () => "Yes"),
          Match.when(false, () => "No"),
          Match.orElse(() => "?"),
        ),
      ),
      Match.when("Price", () =>
        h.span.style({ fg: "green" }).children(
          Option.match(Option.fromNullishOr(sale.price), {
            onNone: () => "?",
            onSome: (price) => `$${price}`,
          }),
        ),
      ),
      Match.when("Location", () => `${sale.city}, ${sale.state}`),
      Match.when("Dealer", () => sale.dealer ?? ""),
      Match.when("Listed", () =>
        h.span.style({ fg: "#9299a1" }).children(
          formatDistanceToNowStrict(createdAt, {
            locale: {
              formatDistance: (token, count) =>
                `${count} ${listedAgeUnits[token]}`,
            },
          }),
        ),
      ),
      Match.when("VIN", () => {
        const label = Match.value(vin).pipe(
          Match.when(
            (value) => value.length > 8,
            (value) => `…${value.slice(-8)}`,
          ),
          Match.orElse((value) => value),
        );

        return Match.value(sale.vdp).pipe(
          Match.when("", () => label),
          Match.orElse((url) => h.a.href(url).children(label)),
        );
      }),
      Match.when("Links", () =>
        h.span.children(
          !!sale.carfaxUrl && h.a.href(sale.carfaxUrl).children("carfax "),
          !!sale.primaryImage && h.a.href(sale.primaryImage).children("image "),
          h.a
            .href(`https://www.google.com/search?q=${encodeURIComponent(vin)}`)
            .children("vin"),
        ),
      ),
      Match.exhaustive,
    );
  };

  const row = (listing?: AutoDevListing) =>
    h.box
      .style({
        flexDirection: "row",
        height: 1,
        flexShrink: 0,
        marginBottom: Number(!listing && !compact),
      })
      .children(
        ...Arr.map(layout, ([title, width]) => {
          const content = Option.match(Option.fromNullishOr(listing), {
            onNone: () => h.b(title),
            onSome: (listing) => cell(title, listing),
          });

          return h.text
            .style({
              width: width - 1,
              marginRight: 1,
              flexShrink: 0,
              wrapMode: "none",
              truncate: true,
            })
            .children(content);
        }),
      );

  // An empty completed search differs from a search whose applied filters
  // exclude every loaded record. Pending and failed searches display status.
  const emptyResult = () =>
    Match.value(total).pipe(
      Match.when(0, () => h.text("No listings returned")),
      Match.orElse(() =>
        h.text("No matches · [c]lear search or [x]reset filters"),
      ),
    );

  const table = h.scrollbox
    .ref(listingsTable)
    .style({
      flexGrow: 1,
      flexBasis: 0,
      minHeight: 0,
      scrollX: true,
      contentOptions: {
        minWidth: Arr.reduce(layout, 0, (sum, [, width]) => sum + width),
      },
    })
    .children(
      row(),
      ...Arr.map(visible, (listing) => row(listing)),
      visible.length === 0 && !failed && !loading && emptyResult(),
    );

  return table;
};

/**
 * The Controls view shows the applied filter labels and available choices,
 * along with the current sort and page. Draft input remains in its editor
 * until the user applies a choice.
 */
const Controls = (
  h: OpenTui.H<Message>,
  {
    view,
    listings,
    filtered,
    compact,
    columns,
    page,
    short,
  }: {
    readonly view: Model;
    readonly listings: readonly AutoDevListing[];
    readonly filtered: readonly AutoDevListing[];
    readonly compact: boolean;
    readonly columns: number;
    readonly page: string;
    readonly short: boolean;
  },
) => {
  const counts = filterCounts(listings, view, filtered);

  const controlGap = [2, 1][Number(compact || columns < 96)];

  const shortcut = (
    key: string,
    label: string,
    value: string | null = null,
    count?: number,
  ) =>
    h.box
      .style({
        minWidth: key.length + label.length + 2,
        flexShrink: 1,
        flexDirection: "column",
      })
      .children(
        h.text
          .style({ wrapMode: "none" })
          .children(
            h.span.style({ fg: "#9299a1" }).children("["),
            h.b(key),
            h.span.style({ fg: "#9299a1" }).children("]"),
            label,
          ),

        h.text
          .style({ wrapMode: "none", truncate: true })
          .children(
            count !== undefined && String(count),
            count !== undefined && !!value && " ",
            value,
          ),
      );

  const filters = [
    shortcut("B", "rand", view.brandFilter, counts.brands),
    shortcut("f", "model", view.modelFilter, counts.models),
    shortcut(
      "F",
      "year",
      Option.match(Option.fromNullishOr(view.yearFilter), {
        onNone: () => "",
        onSome: (year) => `≥${year}`,
      }),
      counts.years,
    ),
    shortcut("u", "fuel", view.fuelFilter, counts.fuels),
    shortcut("t", "ype", view.bodyFilter, counts.bodies),
  ];

  const cpo = shortcut(
    "o",
    "CPO",
    ["", "On"][Number(view.cpoOnly)],
    counts.cpo,
  );

  const group = (
    title: string,
    color: string,
    width: number,
    border: "right"[],
    ...controls: OpenTui.NoTextInput<Message>[]
  ) =>
    h.box
      .style({
        width,
        height: 3,
        flexShrink: 0,
        flexDirection: "column",
        border,
        borderColor: "#707070",
      })
      .children(
        h.text.style({ fg: color }).children(h.b(title)),
        h.box
          .style({ flexDirection: "row", columnGap: controlGap })
          .children(...controls),
      );

  const sort = (key: SortKey) =>
    Match.value(view.sortKey).pipe(
      Match.when(key, () => ({ asc: "↑", desc: "↓" })[view.sortDir]),
      Match.orElse(() => ""),
    );

  const searchGroup = (width: number) =>
    group(
      "SEARCH",
      "cyan",
      width,
      ["right"],
      shortcut("/", "search", view.search),
      shortcut("c", "lear"),
    );

  const filtersGroup = (width: number, border: "right"[]) =>
    group("FILTERS", "magenta", width, border, ...filters, cpo);

  const sortGroup = (width: number) =>
    group(
      "SORT",
      "yellow",
      width,
      ["right"],
      shortcut("p", "rice", sort("price")),
      shortcut("m", "iles", sort("miles")),
      shortcut("y", "ear", sort("year")),
      shortcut("l", "isted", sort("listed")),
    );

  const navigationGroup = () =>
    group(
      "NAV",
      "cyan",
      29,
      [],
      shortcut("b/n", "page", page),
      shortcut("x", "reset"),
      shortcut("q", "uit"),
    );

  const wrappedControls = () => {
    const leftWidth = [40, 32][Number(columns < 96)];

    // OpenTUI Box rowGap separates the rows; a common left column width
    // keeps the dividers and the right column aligned after a resize.
    const row = (...groups: OpenTui.NoTextInput<Message>[]) =>
      h.box
        .style({
          flexDirection: "row",
          columnGap: 1,
          flexShrink: 0,
          border: false,
        })
        .children(...groups);

    return h.box
      .key("wrapped-controls")
      .style({
        flexDirection: "column",
        rowGap: 1,
        flexShrink: 0,
        marginBottom: 1,
        border: false,
      })
      .children(
        row(searchGroup(leftWidth), filtersGroup(columns - leftWidth - 1, [])),
        row(sortGroup(leftWidth), navigationGroup()),
      );
  };

  const controls = Match.value({ compact, columns }).pipe(
    Match.when({ compact: true }, () =>
      h.box
        .key("compact-controls")
        .style({ flexShrink: 0 })
        .children(
          short &&
            h.text(
              "[/] [c]lear [b/n] [q]uit [o]CPO ",
              String(counts.cpo),
              view.cpoOnly && " On",
            ),
          !short && h.text(h.b("[/]"), "search [c]lear [b/n]page [q]uit"),
          h.box
            .key("compact-filters")
            .style({
              flexDirection: "row",
              columnGap: controlGap,
              border: false,
            })
            .children(...filters),
          h.text("[p]rice [m]iles [y]ear [l]isted [x]reset"),
          !short &&
            h.text
              .style({ wrapMode: "none", truncate: true })
              .children(
                "[o]CPO ",
                String(counts.cpo),
                view.cpoOnly && " On",
                "  ↔ ↕  ",
                view.sortKey ?? "",
                view.sortKey && sort(view.sortKey),
                " ",
                view.search,
              ),
        ),
    ),
    Match.when({ columns: (width) => width >= 147 }, () =>
      h.box
        .key("wide-controls")
        .style({
          flexDirection: "row",
          columnGap: 1,
          flexShrink: 0,
          marginBottom: 1,
        })
        .children(
          searchGroup(20),
          filtersGroup(55, ["right"]),
          sortGroup(40),
          navigationGroup(),
        ),
    ),

    Match.orElse(wrappedControls),
  );

  return controls;
};

/**
 * The FilterSelector view passes the matching options to the native select
 * so navigation wraps and retains the selected row after resizing.
 *
 * @see @effect/ui-opentui README, "A terminal app"
 */
const FilterSelector = (
  h: OpenTui.H<Message>,
  model: Model,
  editor: Extract<typeof Editor.Type, { _tag: "Select" }>,
  listings: readonly AutoDevListing[],
  compact: boolean,
) => {
  const items = matchingChoices(listings, model, editor.filter, editor.query);
  const noun = editor.filter.replace("minimum ", "");
  const count = Arr.filter(items, ({ value }) => value !== null).length;

  const selector = h.box
    .style({ flexDirection: "column", flexShrink: 1, minHeight: 0 })
    .children(
      h.text
        .style({
          fg: "yellow",
          height: 1,
          wrapMode: "none",
          truncate: true,
          flexShrink: 0,
        })
        .children(
          `Select ${editor.filter}: ${editor.query}█`,
          items.length > 0 && compact && "  ↑↓ Enter Esc",
          items.length > 0 &&
            !compact &&
            "  (↑↓ move, Enter to apply, Esc to cancel)",
        ),
      h.text
        .style({ flexShrink: 0 })
        .children(h.b(String(count), " ", noun, count !== 1 && "s")),
      items.length === 0 &&
        h.text("No matching ", noun, "s · Backspace to edit or Esc to cancel"),
      // @effect/ui-opentui README, "A terminal app": passing the entire option
      // list to the focused, controlled select lets it maintain the viewport
      // during navigation and resize. Its selection events update the model.
      items.length > 0 &&
        h.select
          .style({
            width: 36,
            height: Math.min(items.length, 9),
            minHeight: 1,
            flexShrink: 1,
            wrapSelection: true,
            showScrollIndicator: true,
            showDescription: false,
            selectedBackgroundColor: "transparent",
            selectedTextColor: "cyan",
            backgroundColor: "transparent",
            focusedBackgroundColor: "transparent",
          })
          .options(
            Arr.map(items, ({ label }) => ({ name: label, description: "" })),
          )
          .selectedIndex(
            items.findIndex(({ value }) => value === editor.selected),
          )
          .focused(true)
          .on("selectionChanged", ({ index }) =>
            Message.SelectionChanged({ value: items[index].value }),
          )
          .on("itemSelected", ({ index }) =>
            Message.FilterApplied({ value: items[index].value }),
          ),
    );
  return selector;
};

const StatusLine = (
  h: OpenTui.H<Message>,
  data: ListingsData,
  compact: boolean,
) =>
  Match.value(data).pipe(
    Match.tag("Failed", ({ reason, snapshot }) =>
      h.text
        .key("failure")
        .style({ fg: "red", flexShrink: 0 })
        .children(
          `Load failed: ${reason}${["", " · Showing previous results"][Number(!compact && snapshot.listings.length > 0)]}`,
        ),
    ),

    Match.tag("Loading", ({ snapshot }) =>
      Loading(h, { props: { status: snapshot.status } }),
    ),

    Match.tag(
      "Loaded",
      ({ snapshot }) =>
        !compact &&
        h.text
          .style({
            height: 1,
            fg: "#9299a1",
            wrapMode: "none",
            truncate: true,
          })
          .children(snapshot.status),
    ),

    Match.exhaustive,
  );

// @effect/ui-opentui README, "A terminal app": the focused, controlled input
// reports the draft and submits its current value to the dashboard.
const SearchEditor = (h: OpenTui.H<Message>, draft: string) =>
  h.box.style({ flexDirection: "row" }).children(
    h.text.style({ fg: "yellow", flexShrink: 0 }).children("Search: "),

    h.input
      .style({
        flexGrow: 1,
        flexBasis: 0,
        backgroundColor: "transparent",
        focusedBackgroundColor: "transparent",
        textColor: "yellow",
        focusedTextColor: "yellow",
      })
      .value(draft)
      .focused(true)
      .on("input", ({ value }) => Message.SearchEdited({ draft: value }))
      .on("enter", ({ value }) => Message.SearchApplied({ search: value })),
  );

/**
 * The dashboardView renders one listing snapshot with the user's existing
 * search criteria. Its compact layout reduces the controls so narrow
 * terminals can still show matching records and the active editor.
 */
export const dashboardView = (
  h: OpenTui.H<Message>,
  model: Model,
  {
    width: columns,
    height,
    data,
  }: {
    readonly width: number;
    readonly height: number;
    readonly data: ListingsData;
  },
) => {
  const { listings, source } = data.snapshot;
  const loading = data._tag === "Loading";
  const failed = data._tag === "Failed";

  const compact = columns < 79 || height < 17;
  const short = height < 13 && (loading || failed);
  const selecting = Editor.is("Select")(model.editor);

  const filtered = filteredListings(listings, model);
  const page = `${model.page + 1}/${totalPages(filtered.length)}`;

  const title = Match.value({
    compact,
    failed,
    loading,
    previous: listings.length > 0,
  }).pipe(
    Match.when(
      { compact: true, failed: true, previous: true },
      () => "Showing previous results",
    ),
    Match.when({ compact: true, loading: false }, () => source ?? "EV Search"),
    Match.orElse(() => "EV Search"),
  );

  const summary = () =>
    Match.value(columns < 60).pipe(
      Match.when(true, () =>
        h.text(
          h.b(title),
          "  ",
          h.b(`${filtered.length}/${listings.length}`),
          "  ",
          !(short && failed) && "Page ",
          h.b(page),
        ),
      ),

      Match.orElse(() =>
        h.text
          .key("summary")
          .style({
            height: 1,
            flexShrink: 0,
            marginTop: Number(!compact && (loading || failed)),
            marginBottom: Number(!compact),
          })
          .children(
            h.span.style({ fg: "cyan" }).children(h.b(title)),
            h.span.style({ fg: "#707070" }).children("  │  "),
            "Results: ",
            h.b(`${filtered.length}/${listings.length}`),
            h.span.style({ fg: "#707070" }).children("  │  "),
            "Page: ",
            h.b(page),
            !compact &&
              !selecting &&
              h.span.style({ fg: "#9299a1" }).children("  │  ↔ ↕ scroll"),
          ),
      ),
    );

  const content = () =>
    Editor.match(model.editor, {
      Search: ({ draft }) => SearchEditor(h, draft),

      Select: (editor) => FilterSelector(h, model, editor, listings, compact),

      Browse: () =>
        ListingsTable(h, {
          visible: pageListings(filtered, model),
          columns,
          compact,
          total: listings.length,
          failed,
          loading,
        }),
    });

  const dashboard = Match.value(columns < 40 || height < 10).pipe(
    Match.when(true, () => h.text("Resize to 40×10 · [q]uit")),
    Match.orElse(() =>
      h.box.style({ flexDirection: "column", height: "100%" }).children(
        StatusLine(h, data, compact),

        summary(),

        !(compact && selecting) &&
          Controls(h, {
            view: model,
            listings,
            filtered,
            compact,
            columns,
            page,
            short,
          }),

        content(),
      ),
    ),
  );

  return dashboard;
};
