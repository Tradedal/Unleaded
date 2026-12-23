import {
  OpenTui,
  OpenTuiCommand,
  OpenTuiSubscription,
} from "@effect/ui-opentui";
import { Array as Arr, Match, Schema } from "effect";
import { Component, type Subscription } from "effect/ui";
import { ListingsData } from "./listingsData.ts";
import {
  Editor,
  Message,
  Model,
  filteredListings,
  initialModel,
  matchingChoices,
  totalPages,
} from "./dashboardModel.ts";
import { dashboardView } from "./dashboardView.ts";
import { listingsTable, scrollListings } from "./listingScroll.ts";
import type { AutoDevListing } from "../schema.ts";

const resetScroll = OpenTuiCommand.scrollTo(
  listingsTable,
  { x: 0, y: 0 },
  () => Component.noop,
);

const editFilter = (
  listings: readonly AutoDevListing[],
  model: Model,
  editor: Extract<typeof Editor.Type, { _tag: "Select" }>,
  query: string,
) =>
  Editor.Select({
    filter: editor.filter,
    query,
    selected: matchingChoices(listings, model, editor.filter, query)[0]?.value,
  });

/**
 * The Dashboard component keeps the user's applied filters, sorting, page and
 * current editor as the listing data changes. Opening an editor preserves the
 * applied criteria until the user confirms the draft.
 */
export const Dashboard = OpenTui.component({
  name: "Unleaded",
  model: Model,
  props: Schema.Struct({
    width: Schema.Int,
    height: Schema.Int,
    data: ListingsData,
  }),
  message: Message,
}).make({
  init: () => initialModel,

  // Component.ts, onPropsChange: a listing update reaches the model before the
  // next render, letting the existing page and selection follow the new data.
  onPropsChange: (props, previous) =>
    Match.value(
      props.data.snapshot.listings !== previous.data.snapshot.listings,
    ).pipe(
      Match.when(true, () => Message.ListingsChanged()),
      Match.orElse(() => undefined),
    ),

  // @effect/ui-opentui README, "A terminal app": shortcuts are cancelled
  // before focused controls receive them. The menu consumes text edits
  // (including the native select's j/k aliases), leaving its navigation
  // and item selection to the widget.
  subscriptions: ({ model }): readonly Subscription.Subscription<Message>[] =>
    Editor.match(model.editor, {
      Browse: () => [
        OpenTuiSubscription.shortcuts([
          {
            key: "b",
            shift: true,
            message: Message.FilterOpened({ filter: "brand" }),
          },
          { key: "B", message: Message.FilterOpened({ filter: "brand" }) },
          {
            key: "f",
            shift: true,
            message: Message.FilterOpened({ filter: "minimum year" }),
          },
          {
            key: "F",
            message: Message.FilterOpened({ filter: "minimum year" }),
          },
          { key: "f", message: Message.FilterOpened({ filter: "model" }) },
          { key: "u", message: Message.FilterOpened({ filter: "fuel" }) },
          { key: "t", message: Message.FilterOpened({ filter: "body type" }) },

          { key: "/", message: Message.SearchOpened() },
          { key: "c", message: Message.SearchCleared() },
          { key: "o", message: Message.CpoToggled() },
          { key: "x", message: Message.FiltersReset() },

          { key: "p", message: Message.SortCycled({ key: "price" }) },
          { key: "m", message: Message.SortCycled({ key: "miles" }) },
          { key: "y", message: Message.SortCycled({ key: "year" }) },
          { key: "l", message: Message.SortCycled({ key: "listed" }) },

          {
            key: "n",
            message: Message.PageRequested({ direction: 1, fromScroll: false }),
          },
          {
            key: "b",
            message: Message.PageRequested({
              direction: -1,
              fromScroll: false,
            }),
          },
          {
            key: "up",
            repeat: true,
            message: Message.VerticalScrolled({ direction: -1 }),
          },
          {
            key: "down",
            repeat: true,
            message: Message.VerticalScrolled({ direction: 1 }),
          },
          {
            key: "left",
            repeat: true,
            message: Message.TableScrolled({ x: -16, y: 0 }),
          },
          {
            key: "right",
            repeat: true,
            message: Message.TableScrolled({ x: 16, y: 0 }),
          },
          { key: "q", message: Message.QuitRequested() },
        ]),
      ],

      Search: () => [
        OpenTuiSubscription.shortcuts([
          {
            key: "escape",
            whileTyping: true,
            message: Message.EditorCancelled(),
          },
        ]),
      ],

      Select: () => [
        OpenTuiSubscription.onKeyPress(
          (event) =>
            Match.value(event).pipe(
              Match.whenOr(
                { ctrl: true },
                { meta: true },
                { option: true },
                () => undefined,
              ),

              Match.when({ key: "escape" }, () => Message.EditorCancelled()),
              Match.when({ key: Match.is("backspace", "delete") }, () =>
                Message.FilterErased(),
              ),

              Match.when(
                ({ sequence }) =>
                  Array.from(sequence).length === 1 && sequence >= " ",
                ({ sequence }) => Message.FilterTyped({ text: sequence }),
              ),

              Match.orElse(() => undefined),
            ),
          { preventDefault: true },
        ),
        OpenTuiSubscription.onPaste(
          ({ text }) => Message.FilterTyped({ text }),
          { preventDefault: true },
        ),
      ],
    }),

  update: {
    SearchOpened: ($) =>
      $.evolve({ editor: Editor.Search({ draft: $.model.search }) }),

    SearchEdited: ($, { draft }) =>
      $.evolve({ editor: Editor.Search({ draft }) }),

    SearchApplied: ($, { search }) =>
      $.evolve({ search, page: 0, editor: Editor.Browse() }),

    SearchCleared: ($) => $.evolve({ search: "", page: 0 }).run(resetScroll),

    FilterOpened: ($, { filter }) =>
      $.evolve({
        editor: Editor.Select({ filter, query: "", selected: null }),
      }),

    FilterTyped: ($, { text }) =>
      Match.value($.model.editor).pipe(
        Match.tag("Select", (editor) =>
          $.evolve({
            editor: editFilter(
              $.props.data.snapshot.listings,
              $.model,
              editor,
              editor.query + text,
            ),
          }),
        ),
        Match.orElse(() => $.model),
      ),

    FilterErased: ($) =>
      Match.value($.model.editor).pipe(
        Match.tag("Select", (editor) =>
          $.evolve({
            editor: editFilter(
              $.props.data.snapshot.listings,
              $.model,
              editor,
              Array.from(editor.query).slice(0, -1).join(""),
            ),
          }),
        ),
        Match.orElse(() => $.model),
      ),

    SelectionChanged: ($, { value }) =>
      Match.value($.model.editor).pipe(
        Match.tag("Select", (editor) =>
          $.evolve({
            editor: Editor.Select({
              filter: editor.filter,
              query: editor.query,
              selected: value,
            }),
          }),
        ),
        Match.orElse(() => $.model),
      ),

    FilterApplied: ($, { value }) => {
      const filter = Match.value($.model.editor).pipe(
        Match.tag("Select", ({ filter }) => filter),
        Match.orElse(() => undefined),
      );

      const accepted = $.evolve({ editor: Editor.Browse(), page: 0 });

      return Match.value({ filter, value }).pipe(
        Match.when({ filter: "brand" }, () =>
          accepted.evolve({ brandFilter: value }),
        ),

        Match.when({ filter: "model" }, () =>
          accepted.evolve({ modelFilter: value }),
        ),

        Match.when({ filter: "minimum year", value: null }, () =>
          accepted.evolve({ yearFilter: null }),
        ),

        Match.when({ filter: "minimum year" }, ({ value }) =>
          accepted.evolve({ yearFilter: Number(value) }),
        ),

        Match.when({ filter: "fuel" }, () =>
          accepted.evolve({ fuelFilter: value }),
        ),

        Match.when({ filter: "body type" }, () =>
          accepted.evolve({ bodyFilter: value }),
        ),

        Match.orElse(() => $.model),
      );
    },

    EditorCancelled: ($) => $.evolve({ editor: Editor.Browse() }),

    FiltersReset: ($) =>
      $.evolve({
        brandFilter: null,
        modelFilter: null,
        yearFilter: null,
        fuelFilter: null,
        bodyFilter: null,
        cpoOnly: false,
        page: 0,
      }).run(resetScroll),

    CpoToggled: ($) =>
      $.evolve({ cpoOnly: (value) => !value, page: 0 }).run(resetScroll),

    SortCycled: ($, { key }) =>
      Match.value($.model)
        .pipe(
          Match.when({ sortKey: Match.is(key), sortDir: "asc" }, () =>
            $.evolve({ sortDir: "desc" }),
          ),
          Match.when({ sortKey: Match.is(key), sortDir: "desc" }, () =>
            $.evolve({ sortKey: null, sortDir: "asc" }),
          ),
          Match.orElse(() => $.evolve({ sortKey: key, sortDir: "asc" })),
        )
        .evolve({ page: 0 })
        .run(resetScroll),

    PageRequested: ($, { direction, fromScroll }) => {
      const page = $.model.page + direction;

      return Match.value(
        page >= 0 &&
          page <
            totalPages(
              filteredListings($.props.data.snapshot.listings, $.model).length,
            ),
      ).pipe(
        Match.when(true, () => {
          const y = Match.value(fromScroll && direction < 0).pipe(
            Match.when(true, () => Infinity),
            Match.orElse(() => 0),
          );

          return $.evolve({ page }).run(
            OpenTuiCommand.scrollTo(
              listingsTable,
              { x: 0, y },
              () => Component.noop,
            ),
          );
        }),
        Match.orElse(() => $.model),
      );
    },

    ListingsChanged: ($) => {
      const { listings } = $.props.data.snapshot;

      const page = Math.min(
        $.model.page,
        totalPages(filteredListings(listings, $.model).length) - 1,
      );

      const editor = Match.value($.model.editor).pipe(
        Match.tag("Select", (selection) => {
          const choices = matchingChoices(
            listings,
            $.model,
            selection.filter,
            selection.query,
          );

          return Match.value(
            Arr.some(choices, ({ value }) => value === selection.selected),
          ).pipe(
            Match.when(true, () => selection),
            Match.orElse(() =>
              Editor.Select({
                filter: selection.filter,
                query: selection.query,
                selected: choices[0]?.value,
              }),
            ),
          );
        }),

        Match.orElse((editor) => editor),
      );

      return $.evolve({ page, editor });
    },

    VerticalScrolled: ($, { direction }) =>
      $.run(scrollListings.make({ direction })),

    TableScrolled: ($, { x, y }) =>
      $.run(
        OpenTuiCommand.scrollBy(listingsTable, { x, y }, () => Component.noop),
      ),

    QuitRequested: ($) => $.run(OpenTuiCommand.quit()),
  },

  view: (h, model) => dashboardView(h, model, h.props),
});
