import { OpenTui, OpenTuiHost, OpenTuiSubscription } from "@effect/ui-opentui";
import { Match, Schema, Struct } from "effect";
import { UiSchema } from "effect/ui";
import {
  ListingsSnapshot,
  PreparedSearch,
  ProviderSelection,
  SearchParams,
  SearchPreparation,
} from "../domain/listingSearch.ts";
import { Startup } from "./searchMotion.ts";
import { Dashboard } from "./Dashboard.ts";
import { ListingsData, initialSnapshot } from "./listingsData.ts";
import {
  LoadListings,
  PrepareSearch,
  SearchProgress,
} from "./searchCommands.ts";
import { PreparingSearch, Prompt, SetupDialog, SetupResult } from "./Setup.ts";

const Screen = UiSchema.TaggedEnum({
  Zip: {},
  Preparing: {},
  Cache: {
    search: PreparedSearch,
    timestamp: Schema.Finite,
    snapshot: ListingsSnapshot,
  },
  Provider: { search: PreparedSearch },
  Dashboard: { data: ListingsData },
});

const Window = UiSchema.TaggedEnum({
  Resize: { width: Schema.Int, height: Schema.Int },
});

const Message = Schema.Union([
  Window,
  SetupResult,
  SearchPreparation,
  SearchProgress,
]);

const Model = Schema.Struct({
  width: Schema.Int,
  height: Schema.Int,
  screen: Screen,
});
type Model = typeof Model.Type;

const Props = Schema.Struct({
  width: Schema.Int,
  height: Schema.Int,
  params: SearchParams,
  askZip: Schema.Boolean,
});

/**
 * The App component receives the CLI search parameters and advances the
 * setup dialog according to the listing service's preparation result. It
 * retains each listing snapshot for the dashboard while the command runs.
 */
export const App = OpenTui.component({
  name: "UnleadedWindow",
  model: Model,
  props: Props,
  message: Message,
}).make({
  init: ($) => {
    const { width, height, params, askZip } = $.props;

    return Match.value(askZip).pipe(
      Match.when(true, (): Model => ({ width, height, screen: Screen.Zip() })),
      Match.orElse(() =>
        $.set({ width, height, screen: Screen.Preparing() }).run(
          PrepareSearch.make({ params }),
        ),
      ),
    );
  },

  subscriptions: () => [
    OpenTuiSubscription.onResize(({ width, height }) =>
      Window.Resize({ width, height }),
    ),
  ],

  update: {
    Resize: ($, { width, height }) => $.evolve({ width, height }),

    ZipEntered: ($, { zip }) =>
      $.evolve({ screen: Screen.Preparing() }).run(
        PrepareSearch.make({ params: Struct.assign($.props.params, { zip }) }),
      ),

    CacheOffered: ($, { search, timestamp, snapshot }) =>
      $.evolve({
        screen: Screen.Cache({ search, timestamp, snapshot }),
      }),

    Cached: ($, { snapshot }) =>
      $.evolve({
        screen: Screen.Dashboard({ data: ListingsData.Loaded({ snapshot }) }),
      }),

    CacheChosen: ($, { cached }) =>
      Match.value({ screen: $.model.screen, cached }).pipe(
        Match.when(
          { screen: { _tag: "Cache" }, cached: true },
          ({ screen: { snapshot } }) =>
            $.evolve({
              screen: Screen.Dashboard({
                data: ListingsData.Loaded({ snapshot }),
              }),
            }),
        ),

        Match.when({ screen: { _tag: "Cache" } }, ({ screen: { search } }) =>
          $.evolve({ screen: Screen.Provider({ search }) }),
        ),

        Match.orElse(() => $.model),
      ),

    ProviderRequired: ($, { search }) =>
      $.evolve({ screen: Screen.Provider({ search }) }),

    ProviderChosen: ($, { provider }) =>
      Match.value($.model.screen).pipe(
        Match.tag("Provider", ({ search }) =>
          $.evolve({
            screen: Screen.Dashboard({
              data: ListingsData.Loading({ snapshot: initialSnapshot }),
            }),
          }).run(LoadListings.make({ search, provider })),
        ),
        Match.orElse(() => $.model),
      ),

    LiveReady: ($, { search }) =>
      $.evolve({
        screen: Screen.Dashboard({
          data: ListingsData.Loading({ snapshot: initialSnapshot }),
        }),
      }).run(
        LoadListings.make({
          search,
          provider: ProviderSelection.cases.Configured.make({}),
        }),
      ),

    PreparationFailed: ($, { reason }) =>
      $.evolve({
        screen: Screen.Dashboard({
          data: ListingsData.Failed({ snapshot: initialSnapshot, reason }),
        }),
      }),

    ListingsReceived: ($, { snapshot }) =>
      $.evolve({
        screen: Screen.Dashboard({ data: ListingsData.Loading({ snapshot }) }),
      }),

    ListingsCompleted: ($) =>
      Match.value($.model.screen).pipe(
        Match.tag("Dashboard", ({ data }) =>
          $.evolve({
            screen: Screen.Dashboard({
              data: ListingsData.Loaded({ snapshot: data.snapshot }),
            }),
          }),
        ),
        Match.orElse(() => $.model),
      ),

    ListingsFailed: ($, { reason }) =>
      Match.value($.model.screen).pipe(
        Match.tag("Dashboard", ({ data }) =>
          $.evolve({
            screen: Screen.Dashboard({
              data: ListingsData.Failed({ snapshot: data.snapshot, reason }),
            }),
          }),
        ),
        Match.orElse(() => $.model),
      ),
  },

  view: (h, { width, height, screen }) => {
    // Component.ts, child events: the dialog's accepted choice becomes a
    // message for the parent, which decides the next screen and command.
    const content = Screen.match(screen, {
      Zip: () =>
        SetupDialog(h, {
          key: "zip",
          props: { width, height, prompt: Prompt.Zip() },
          onEmit: (event) => event,
        }),

      Preparing: () => PreparingSearch(h, { props: { compact: height < 13 } }),

      Cache: ({ timestamp }) =>
        SetupDialog(h, {
          key: "cache",
          props: { width, height, prompt: Prompt.Cache({ timestamp }) },
          onEmit: (event) => event,
        }),

      Provider: () =>
        SetupDialog(h, {
          key: "provider",
          props: { width, height, prompt: Prompt.Provider() },
          onEmit: (event) => event,
        }),

      Dashboard: ({ data }) => Dashboard(h, { props: { width, height, data } }),
    });

    const viewport = h.box.style({ height: "100%" }).children(
      content,
      (screen._tag === "Zip" || screen._tag === "Preparing") &&
        Startup(h, { props: { width, height } }),
    );
    return viewport;
  },
});

/**
 * The renderApp function starts the terminal using its current viewport. The
 * caller provides the listing command layers, and the host closes the
 * component's command scopes when the terminal exits.
 *
 * @see @effect/ui-opentui README, OpenTuiHost.run
 */
export const renderApp = (params: SearchParams, askZip: boolean) =>
  OpenTuiHost.run(App, {
    width: process.stdout.columns,
    height: process.stdout.rows,
    params,
    askZip,
  });
