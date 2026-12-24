import {
  OpenTui,
  OpenTuiCommand,
  OpenTuiSubscription,
} from "@effect/ui-opentui";
import { Match, Redacted, Schema } from "effect";
import { type Subscription, UiSchema } from "effect/ui";
import { Loading } from "./searchMotion.ts";
import { ProviderSelection } from "../domain/listingSearch.ts";

/**
 * The Prompt schema identifies the unanswered setup question and retains a
 * cache timestamp when the user needs to choose a listing source.
 */
export const Prompt = UiSchema.TaggedEnum({
  Zip: {},
  Cache: { timestamp: Schema.Finite },
  Provider: {},
});

const Secret = Schema.Redacted(Schema.String, { disallowJsonEncode: true });

const Editor = UiSchema.TaggedEnum({
  Zip: { value: Schema.String },
  Cache: { timestamp: Schema.Finite, cached: Schema.Boolean },
  Provider: { marketCheck: Schema.Boolean },
  Key: { marketCheck: Schema.Boolean, value: Secret },
});

/**
 * The SetupResult schema identifies the user's confirmed response to the
 * active prompt. Provider credentials remain redacted when the dialog emits
 * the response to its parent.
 */
export const SetupResult = UiSchema.TaggedEnum({
  ZipEntered: { zip: Schema.String },
  CacheChosen: { cached: Schema.Boolean },
  ProviderChosen: { provider: ProviderSelection },
});

const Input = UiSchema.TaggedEnum({
  ChoiceChanged: { index: Schema.Int },
  ChoiceAccepted: { index: Schema.Int },
  ZipEdited: { value: Schema.String },
  ZipAccepted: {},
  SecretTyped: { value: Secret },
  SecretErased: {},
  SecretAccepted: {},
  Cancelled: {},
});

/**
 * The SetupDialog component collects a ZIP, cache choice or provider
 * credential for the current search. Only confirmed input reaches the
 * parent component, and the API key editor shows its length as masked text.
 */
export const SetupDialog = OpenTui.component({
  name: "SearchSetupDialog",
  model: Editor,
  props: Schema.Struct({
    width: Schema.Int,
    height: Schema.Int,
    prompt: Prompt,
  }),
  message: Input,
  events: SetupResult,
}).make({
  init: ($) =>
    Prompt.match($.props.prompt, {
      Zip: () => Editor.Zip({ value: "" }),
      Cache: ({ timestamp }) => Editor.Cache({ timestamp, cached: false }),
      Provider: () => Editor.Provider({ marketCheck: false }),
    }),

  subscriptions: ({
    model,
  }): readonly Subscription.Subscription<typeof Input.Type>[] =>
    Match.value(model).pipe(
      // @effect/ui-opentui README, "A terminal app": focused inputs receive
      // their editing keys. InputRenderableOptions has no password masking
      // option, so the key editor consumes redacted text messages instead.
      Match.tag("Key", () => [
        OpenTuiSubscription.onKeyPress(
          (event) =>
            Match.value(event).pipe(
              Match.whenOr(
                { ctrl: true },
                { meta: true },
                { option: true },
                () => undefined,
              ),

              Match.when({ key: "escape" }, () => Input.Cancelled()),
              Match.when({ key: "return" }, () => Input.SecretAccepted()),
              Match.when({ key: Match.is("delete", "backspace") }, () =>
                Input.SecretErased(),
              ),

              Match.when(
                ({ sequence }) =>
                  Array.from(sequence).length === 1 && sequence >= " ",
                ({ sequence }) =>
                  Input.SecretTyped({ value: Redacted.make(sequence) }),
              ),

              Match.orElse(() => undefined),
            ),
          { preventDefault: true },
        ),
        OpenTuiSubscription.onPaste(
          ({ text }) =>
            Input.SecretTyped({ value: Redacted.make(text.trim()) }),
          { preventDefault: true },
        ),
      ]),

      Match.orElse(() => [
        OpenTuiSubscription.shortcuts([
          { key: "escape", whileTyping: true, message: Input.Cancelled() },
        ]),
      ]),
    ),

  update: {
    Cancelled: ($) =>
      Match.value($.model).pipe(
        Match.tag("Key", ({ marketCheck }) => Editor.Provider({ marketCheck })),
        Match.orElse(() => $.run(OpenTuiCommand.quit())),
      ),

    ChoiceChanged: ($, { index }) =>
      Match.value($.model).pipe(
        Match.tag("Provider", () =>
          Editor.Provider({ marketCheck: index === 1 }),
        ),
        Match.tag("Cache", ({ timestamp }) =>
          Editor.Cache({ timestamp, cached: index === 1 }),
        ),
        Match.orElse(() => $.model),
      ),

    ChoiceAccepted: ($, { index }) =>
      Match.value($.model).pipe(
        Match.tag("Provider", () =>
          Editor.Key({ marketCheck: index === 1, value: Redacted.make("") }),
        ),
        Match.tag("Cache", () =>
          $.emit(SetupResult.CacheChosen({ cached: index === 1 })),
        ),
        Match.orElse(() => $.model),
      ),

    ZipEdited: (_, { value }) =>
      Editor.Zip({ value: value.replace(/\D/g, "").slice(0, 5) }),

    ZipAccepted: ($) =>
      Match.value($.model).pipe(
        Match.when(
          { _tag: "Zip", value: (zip) => zip.length === 5 },
          ({ value }) => $.emit(SetupResult.ZipEntered({ zip: value })),
        ),
        Match.orElse(() => $.model),
      ),

    SecretTyped: ($, { value }) =>
      Match.value($.model).pipe(
        Match.tag("Key", (state) =>
          Editor.Key({
            marketCheck: state.marketCheck,
            value: Redacted.make(
              Redacted.value(state.value) + Redacted.value(value),
            ),
          }),
        ),
        Match.orElse(() => $.model),
      ),

    SecretErased: ($) =>
      Match.value($.model).pipe(
        Match.tag("Key", ({ marketCheck, value }) =>
          Editor.Key({
            marketCheck,
            value: Redacted.make(
              Array.from(Redacted.value(value)).slice(0, -1).join(""),
            ),
          }),
        ),
        Match.orElse(() => $.model),
      ),

    SecretAccepted: ($) =>
      Match.value($.model).pipe(
        Match.when(
          {
            _tag: "Key",
            value: (key) => Redacted.value(key).trim().length > 0,
          },
          ({ marketCheck, value }) => {
            const apiKey = Redacted.make(Redacted.value(value).trim());

            const provider: ProviderSelection = Match.value(marketCheck).pipe(
              Match.when(true, () =>
                ProviderSelection.cases.MarketCheck.make({
                  apiKey,
                }),
              ),
              Match.orElse(() =>
                ProviderSelection.cases.AutoDev.make({
                  apiKey,
                }),
              ),
            );

            return $.emit(SetupResult.ProviderChosen({ provider }));
          },
        ),
        Match.orElse(() => $.model),
      ),
  },

  view: (h, model) => {
    const roomy = Number(h.props.height >= 14 && h.props.width >= 46);

    // @effect/ui-opentui README, "A terminal app": selectionChanged keeps the
    // model's choice current, and itemSelected accepts the visible option.
    const choice = (
      selectedIndex: number,
      options: { name: string; description: string }[],
      showDescription: boolean,
    ) =>
      h.select
        .style({
          height: options.length * (1 + Number(showDescription) + roomy),
          itemSpacing: roomy,
          showDescription,
          wrapSelection: true,
          selectedBackgroundColor: "#12434b",
          focusedBackgroundColor: "#202933",
          textColor: "#d6dfe9",
          selectedTextColor: "#ffffff",
          focusedTextColor: "#d6dfe9",
          descriptionColor: "#acbbcd",
          selectedDescriptionColor: "#a8e5df",
          keyBindings: [
            { name: "left", action: "move-up" },
            { name: "right", action: "move-down" },
            { name: "tab", action: "move-down" },
          ],
        })
        .options(options)
        .selectedIndex(selectedIndex)
        .focused(true)
        .on("selectionChanged", ({ index }) => Input.ChoiceChanged({ index }))
        .on("itemSelected", ({ index }) => Input.ChoiceAccepted({ index }));
    const field = (value: string, description: string) =>
      h.box
        .style({ gap: roomy })
        .children(
          h.text.style({ fg: "#b5c3d1" }).children(description),
          h.box
            .style({ backgroundColor: "#12434b", paddingX: 2, paddingY: roomy })
            .children(
              h.text
                .style({ fg: "#ffffff", height: 1, wrapMode: "none" })
                .children(value, h.span.style({ fg: "#62f1df" }).children("▏")),
            ),
        );

    const footer = (action: string, escapeAction: string, select = false) =>
      h.text
        .style({ fg: "#adbdcd" })
        .children(
          select && h.span.style({ fg: "#e2eaf2" }).children("↑↓"),
          select && " Move   ",
          h.span.style({ fg: "#e2eaf2" }).children("Enter"),
          " ",
          action,
          "   ",
          h.span.style({ fg: "#e2eaf2" }).children("Esc"),
          " ",
          escapeAction,
        );

    const heading = (title: string) =>
      h.text
        .style({ fg: "#f3f6fa" })
        .children(
          h.span.style({ fg: "#62f1df" }).children(h.b("UNLEADED")),
          h.span.style({ fg: "#65798d" }).children("  /  "),
          h.b(title),
        );

    const content = Match.value(model).pipe(
      Match.tag("Cache", ({ cached, timestamp }) =>
        h.box.style({ gap: 1 }).children(
          heading("Listing source"),
          choice(
            Number(cached),
            [
              {
                name: "Search live listings",
                description: "Requires an API key",
              },
              {
                name: "Use cached listings",
                description: `Saved ${new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(timestamp)}`,
              },
            ],
            true,
          ),
          footer("Select", "Quit", true),
        ),
      ),
      Match.tag("Provider", ({ marketCheck }) =>
        h.box.style({ gap: 1 }).children(
          heading("Choose a provider"),
          choice(
            Number(marketCheck),
            [
              { name: "Auto.dev", description: "" },
              { name: "MarketCheck", description: "" },
            ],
            false,
          ),
          footer("Select", "Quit", true),
        ),
      ),
      Match.tag("Zip", ({ value }) =>
        h.box.style({ gap: 1 }).children(
          heading("Search location"),
          h.box.style({ gap: roomy }).children(
            h.text
              .style({ fg: "#b5c3d1" })
              .children("Enter a five-digit ZIP code"),
            h.box
              .style({
                backgroundColor: "#12434b",
                paddingX: 2,
                paddingY: roomy,
              })
              .children(
                h.input
                  .style({
                    backgroundColor: "#12434b",
                    focusedBackgroundColor: "#12434b",
                    textColor: "#ffffff",
                    focusedTextColor: "#ffffff",
                  })
                  .value(value)
                  .focused(true)
                  .on("input", ({ value }) => Input.ZipEdited({ value }))
                  .on("enter", Input.ZipAccepted()),
              ),
          ),
          footer("Continue", "Quit"),
        ),
      ),
      Match.tag("Key", ({ marketCheck, value }) =>
        h.box
          .style({ gap: 1 })
          .children(
            heading(
              `${["Auto.dev", "MarketCheck"][Number(marketCheck)]} API key`,
            ),
            field(
              "•".repeat(Math.min(30, Redacted.value(value).length)),
              "Paste a key for this session only",
            ),
            footer("Search", "Back"),
          ),
      ),
      Match.exhaustive,
    );

    const dialog = h.box
      .style({ height: "100%", justifyContent: "center", alignItems: "center" })
      .children(
        h.box
          .style({
            width: "100%",
            maxWidth: 54,
            backgroundColor: "#151d26",
            paddingX: 2 + roomy,
            paddingY: roomy,
            gap: 1,
          })
          .children(content),
      );

    return dialog;
  },
});

const PendingMessage = UiSchema.TaggedEnum({ QuitRequested: {} });

/**
 * The PreparingSearch component keeps the quit shortcut available during
 * preparation, when an unanswered setup prompt or dashboard is not displayed.
 */
export const PreparingSearch = OpenTui.component({
  name: "PreparingSearch",
  model: Schema.Null,
  props: Schema.Struct({ compact: Schema.Boolean }),
  message: PendingMessage,
}).make({
  init: () => null,
  subscriptions: () => [
    OpenTuiSubscription.shortcuts([
      { key: "q", message: PendingMessage.QuitRequested() },
      { key: "escape", message: PendingMessage.QuitRequested() },
    ]),
  ],
  update: ($) => $.run(OpenTuiCommand.quit()),
  view: (h) =>
    Loading(h, {
      props: { status: "Loading… · [q]uit", compact: h.props.compact },
    }),
});
