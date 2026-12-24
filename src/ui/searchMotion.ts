import { OpenTui, OpenTuiSubscription } from "@effect/ui-opentui";
import { Array as Arr, Match, Schema, Stream } from "effect";
import { Subscription, UiSchema } from "effect/ui";

const Tick = UiSchema.TaggedEnum({ Tick: {} });

const paint: Record<string, string> = {
  ".": "transparent",
  R: "#ff603a",
  H: "#ffa077",
  D: "#bb3621",
  G: "#82cbd0",
  W: "#23414e",
  T: "#374553",
  O: "#fff6e6",
  L: "#ffe398",
};

const hatchback = [
  "..................",
  ".....HHHHHH.......",
  "...RRGGWGGGHR.....",
  ".RRWWWWWWWWWRHHH..",
  "ORRRRRRRRRRRRRRRLL",
  "RRTTTRRRRRRRTTTRR.",
  ".DTOTDDDDDDDTOTD..",
  "..TTT.......TTT...",
];

/**
 * Each upper half block pairs two paint colors in one terminal cell.
 * The same side view fits the startup road and the provider status line.
 *
 * @see @effect/ui-opentui README, A terminal app; OpenTui.TextElement.children
 */
const car = <Message>(
  h: OpenTui.H<Message>,
  pixels: readonly string[],
  left: number,
  top: number,
) =>
  h.box
    .style({
      position: "absolute",
      left,
      top,
      width: pixels[0].length,
      height: pixels.length / 2,
    })
    .children(
      ...Arr.makeBy(pixels.length / 2, (row) =>
        h.text.style({ height: 1 }).children(
          ...Arr.makeBy(pixels[0].length, (x) =>
            h.span
              .style({
                fg: paint[pixels[2 * row][x]],
                bg: paint[pixels[2 * row + 1][x]],
              })
              .children("▀"),
          ),
        ),
      ),
    );

const wide = {
  parked: [
    "OORRROO",
    "OHRRRHO",
    "ORWWWRO",
    "RRWWWRR",
    "ORRRRRO",
    "ORRRRRO",
    "ORRRRRO",
    "ORWWWRO",
    "ORRRRRO",
    "OORRROO",
  ],
  turns: [
    [
      "███▀███      ███████",
      "███ ███      ███████",
      "███████      ███████",
      "███ ███      ███████",
      "███▄███      ███████",
      "███████      ███████",
      "▀███████▄▄▄▄███████▀",
      " ▀███▄████████▄███▀ ",
      "  ▀██████▄▄██████▀  ",
      "     ▀▀██████▀▀     ",
    ],
    [
      "   ███████▀         ",
      "  ███████▀      ██▄▄",
      " ████████      ▄████",
      "▄███████      ▄█████",
      "███████      ▄██████",
      "███████      ███████",
      "▀███████▄▄▄▄███████▀",
      " ▀████████████████▀ ",
      "  ▀██████████████▀  ",
      "     ▀▀██████▀▀     ",
    ],
    [
      "    ▄█████████▀     ",
      "  ▄█████████▀       ",
      " ▄████████▀        ▄",
      "▄███████▀        ▄██",
      "███████        ▄████",
      "███████      ▄██████",
      "▀███████▄▄▄▄████████",
      " ▀█████████████████▀",
      "  ▀██████████████▀  ",
      "     ▀▀██████▀▀     ",
    ],
    [
      "     ▄▄██████████   ",
      "  ▄███████████████  ",
      " ▄███████████▀▀     ",
      "▄███████▀▀▀         ",
      "███████            ▄",
      "███████       ▄▄▄███",
      "▀███████▄▄▄▄████████",
      " ▀██████████████████",
      "  ▀███████████████▀▀",
      "     ▀▀██████▀▀▀    ",
    ],
    [
      "     ▄▄█████████████",
      "  ▄█████████████████",
      " ▄██████████████████",
      "▄███████▀▀▀▀▀▀▀▀▀▀▀▀",
      "███████             ",
      "███████             ",
      "▀███████▄▄▄▄▄▄▄▄▄▄▄▄",
      " ▀██████████████████",
      "  ▀█████████████████",
      "     ▀▀█████████████",
    ],
  ],
  letters: [
    "              ████                                       ███                         ███",
    "              ████                                       ███                         ███",
    "              ████                                       ███                         ███",
    "███▄██████▄   ████   ▄████████▄    ▄████████▄    ▄██████▄███   ▄████████▄    ▄██████▄███",
    "████▀▀▀▀████  ████  ███▀    ▀███   ▀▀      ███  ████▀▀▀▀████  ███▀    ▀███  ████▀▀▀▀████",
    "███      ███  ████  ███      ███    ▄▄▄▄▄▄▄███  ███      ███  ███      ███  ███      ███",
    "███      ███  ████  ████████████  ▄██▀▀▀▀▀▀███  ███      ███  ████████████  ███      ███",
    "███      ███  ████  ███           ███      ███  ███      ███  ███           ███      ███",
    "███      ███  ████  ███▄▄▄▄▄▄██   ███▄▄▄▄▄████  ████▄▄▄▄████  ███▄▄▄▄▄▄██   ████▄▄▄▄████",
    "███      ███  ████   ▀████████▀    ▀██████▀███   ▀██████▀███   ▀████████▀    ▀██████▀███",
  ],
};

const standard = {
  parked: wide.parked,
  turns: [
    [
      "███▀███      ███████",
      "███ ███      ███████",
      "███████      ███████",
      "███ ███      ███████",
      "███▄███      ███████",
      "▀███████▄▄▄▄███████▀",
      " ▀███▄████████▄███▀ ",
      "  ▀██████▄▄██████▀  ",
      "     ▀▀██████▀▀     ",
    ],
    [
      "   ███████▀         ",
      "  ███████▀      ██▄▄",
      " ████████      ▄████",
      "▄███████      ▄█████",
      "███████      ▄██████",
      "▀███████▄▄▄▄███████▀",
      " ▀████████████████▀ ",
      "  ▀██████████████▀  ",
      "     ▀▀██████▀▀     ",
    ],
    [
      "    ▄█████████▀     ",
      "  ▄█████████▀       ",
      " ▄████████▀        ▄",
      "▄███████▀        ▄██",
      "███████        ▄████",
      "▀███████▄▄▄▄████████",
      " ▀█████████████████▀",
      "  ▀██████████████▀  ",
      "     ▀▀██████▀▀     ",
    ],
    [
      "     ▄▄██████████   ",
      "  ▄███████████████  ",
      " ▄███████████▀▀     ",
      "▄███████▀▀▀         ",
      "███████            ▄",
      "▀███████▄▄▄▄████████",
      " ▀██████████████████",
      "  ▀███████████████▀▀",
      "     ▀▀██████▀▀▀    ",
    ],
    [
      "     ▄▄█████████████",
      "  ▄█████████████████",
      " ▄██████████████████",
      "▄███████▀▀▀▀▀▀▀▀▀▀▀▀",
      "███████             ",
      "▀███████▄▄▄▄▄▄▄▄▄▄▄▄",
      " ▀██████████████████",
      "  ▀█████████████████",
      "     ▀▀█████████████",
    ],
  ],
  letters: [
    "            ███                              ███                   ███",
    "            ███                              ███                   ███",
    "            ███                              ███                   ███",
    " ███▄████▄  ███  ▄██████▄   ▄██████▄   ▄████▄███  ▄██████▄   ▄████▄███",
    " ████▀▀████ ███ ███▀  ▀███  ▀▀   ▄███ ███▀▀▀████ ███▀  ▀███ ███▀▀▀████",
    " ███    ███ ███ ███▄▄▄▄███  ▄████████ ███    ███ ███▄▄▄▄███ ███    ███",
    " ███    ███ ███ ███▀▀▀▀▀▀▀ ███▀   ███ ███    ███ ███▀▀▀▀▀▀▀ ███    ███",
    " ███    ███ ███ ███▄▄▄▄██  ███▄▄▄████ ███▄▄▄████ ███▄▄▄▄██  ███▄▄▄████",
    " ███    ███ ███  ▀██████▀   ▀████▀███  ▀████▀███  ▀██████▀   ▀████▀███",
  ],
};

const full = {
  parked: ["ORRO", "RRRR", "RWWR", "RWWR", "RRRR", "RRRR", "RWWR", "ORRO"],
  turns: [
    [
      "████      ████",
      "█▀██      ████",
      "████      ████",
      "█▄██      ████",
      "█████▄  ▄█████",
      " ▀████▀▀████▀ ",
      "   ▀██████▀   ",
    ],
    [
      "  ████▀       ",
      " ████▀     ▄██",
      "█████      ███",
      "████      ████",
      "█████▄  ▄█████",
      " ▀██████████▀ ",
      "   ▀██████▀   ",
    ],
    [
      "   ▄█████▀    ",
      " ▄█████▀      ",
      "█████▀      ▄█",
      "████      ▄███",
      "█████▄  ▄█████",
      " ▀██████████▀ ",
      "   ▀██████▀   ",
    ],
    [
      "   ▄████████  ",
      " ▄██████▀▀▀   ",
      "█████▀        ",
      "████         ▄",
      "█████▄  ▄▄▄███",
      " ▀████████████",
      "   ▀██████▀▀  ",
    ],
    [
      "   ▄██████████",
      " ▄███▀▀███▀▀██",
      "█████▀        ",
      "████          ",
      "█████▄        ",
      " ▀███▄▄███▄▄██",
      "   ▀██████████",
    ],
  ],
  letters: [
    "          ███                           ███                 ███",
    "          ███                           ███                 ███",
    "███▄███▄  ███  ▄█████▄   ██████▄   ▄███▄███  ▄█████▄   ▄███▄███",
    "███▀▀▀███ ███ ███   ███   ▄▄▄▄███ ███▀▀▀███ ███   ███ ███▀▀▀███",
    "███   ███ ███ █████████ ▄██▀▀▀███ ███   ███ █████████ ███   ███",
    "███   ███ ███ ███    ▄  ███  ▄███ ███▄▄▄███ ███    ▄  ███▄▄▄███",
    "███   ███ ███  ▀█████▀   ▀███▀███  ▀███▀███  ▀█████▀   ▀███▀███",
  ],
};

const narrow = {
  parked: ["ORO", "RWR", "RRR", "ORO"],
  turns: [
    ["█▄█    ███", "███    ███", "█▀█    ███", "▀███▄▄███▀", " ▀▀████▀▀ "],
    [" ███▀    ▄", "▄██▀    ██", "███    ███", "▀███▄▄███▀", " ▀▀████▀▀ "],
    [" ▄████▀   ", "▄███▀    ▄", "███    ▄██", "▀███▄▄████", " ▀▀████▀▀ "],
    [" ▄▄█████▀ ", "▄███▀▀    ", "███      ▄", "▀███▄▄▄███", " ▀▀████▀▀▀"],
    [" ▄▄███████", "▄███▀▀▀▀▀▀", "███       ", "▀███▄▄▄▄▄▄", " ▀▀███████"],
  ],
  letters: [
    "        ██                   ██            ██",
    "▄▄▄▄▄   ██  ▄▄▄▄   ▄▄▄▄   ▄▄▄██  ▄▄▄▄   ▄▄▄██",
    "██▀▀██  ██ ██▄▄██  ▄▄▄██ ██▀▀██ ██▄▄██ ██▀▀██",
    "██  ██  ██ ██▀▀▀▀ ██▀▀██ ██  ██ ██▀▀▀▀ ██  ██",
    "▀▀  ▀▀  ▀▀  ▀▀▀▀   ▀▀▀▀▀  ▀▀▀▀▀  ▀▀▀▀   ▀▀▀▀▀",
  ],
};

const splashEnd = 48;
const Reveal = UiSchema.TaggedEnum({ Tick: {}, Dismiss: {} });

/**
 * The splash covers the prompt until the lettering settles or input arrives.
 * Key and paste subscriptions leave default delivery enabled so the focused
 * ZIP field receives the same input that dismisses the splash.
 *
 * @see @effect/ui-opentui README, OpenTuiSubscription.onKeyPress and onPaste
 * @see effect/src/ui/Subscription.ts, Subscription.make and keyed stream lifetime
 */
export const Startup = OpenTui.component({
  name: "Startup",
  model: Schema.Int,
  message: Reveal,
  props: Schema.Struct({ width: Schema.Int, height: Schema.Int }),
}).make({
  init: () => 0,
  subscriptions: ({ model }) => [
    model < splashEnd &&
      Subscription.make(
        "reveal",
        Stream.tick(60).pipe(Stream.drop(4), Stream.as(Reveal.Tick())),
      ),
    model < splashEnd && OpenTuiSubscription.onKeyPress(() => Reveal.Dismiss()),
    model < splashEnd && OpenTuiSubscription.onPaste(() => Reveal.Dismiss()),
  ],
  update: {
    Tick: ($) => $.model + 1,
    Dismiss: () => splashEnd,
  },
  view: (h, frame) => {
    const { turns, letters, parked } = Match.value(h.props).pipe(
      Match.when(
        ({ width, height }) => width >= 109 && height >= 10,
        () => wide,
      ),
      Match.when(
        ({ width, height }) => width >= 91 && height >= 9,
        () => standard,
      ),
      Match.when(
        ({ width, height }) => width >= 78 && height >= 7,
        () => full,
      ),
      Match.orElse(() => narrow),
    );
    const road = turns[Math.max(0, 4 - Math.abs(frame - 4))];

    const width = road[0].length + 1 + letters[0].length;
    const progress = Math.min(1, Math.max(0, frame - 4) / 24);
    const exit = road[0].length - 3;
    const left = Math.round(exit + (width - exit) * progress ** 1.6);

    const logo = h.box
      .style({ width, height: road.length, overflow: "hidden" })
      .children(
        ...Arr.map(road, (line, y) =>
          h.text
            .style({ fg: "#fff6e6", height: 1 })
            .children(
              line,
              " ",
              letters[y].slice(0, Math.max(0, left - line.length - 1)),
            ),
        ),
        frame >= 4 && frame < 28 && car(h, hatchback, left, road.length - 4),
        (frame === 0 || frame >= 28) &&
          car(h, parked, road[0].length - parked[0].length, 1),
      );

    const splash = h.box
      .visible(frame < splashEnd && h.props.width >= 56 && h.props.height >= 5)
      .style({
        position: "absolute",
        width: "100%",
        height: "100%",
        backgroundColor: "#181818",
        justifyContent: "center",
        alignItems: "center",
        gap: 1,
      })
      .children(
        logo,
        h.props.height >= road.length + 2 &&
          h.text
            .style({ height: 1, fg: "#b5c3d1" })
            .children(frame >= 28 && "I am speed"),
      );

    return splash;
  },
});

/**
 * The provider status stays visible as snapshots arrive. Short terminals
 * reserve one row for progress so the table remains reachable.
 *
 * @see @effect/ui-opentui README, A terminal app; effect/src/ui/Subscription.ts, Subscription.make
 */
export const Loading = OpenTui.component({
  name: "LoadingListings",
  model: Schema.Int,
  message: Tick,
  props: Schema.Struct({ status: Schema.String, compact: Schema.Boolean }),
}).make({
  init: () => 0,
  subscriptions: () => [
    Subscription.make("loading", Stream.tick(80).pipe(Stream.as(Tick.Tick()))),
  ],
  update: ($) => ($.model + 1) % 24,
  view: (h, frame) => {
    const indicator = h.box
      .style({
        flexDirection: "row",
        alignItems: "center",
        flexShrink: 0,
        gap: 1,
      })
      .children(
        h.props.compact &&
          h.text
            .style({ width: 9, flexShrink: 0, fg: "#ff603a" })
            .children(" ".repeat(5 - Math.floor(frame / 4)), "🚗", "╶╶"),
        !h.props.compact &&
          h.box
            .style({ width: 30, height: 4, flexShrink: 0 })
            .children(
              h.text
                .style({ fg: "#6c8d93", position: "absolute", top: 3 })
                .children(
                  "━━━     ".repeat(5).slice(frame % 8, (frame % 8) + 30),
                ),
              car(
                h,
                hatchback,
                Math.round(5 - 4 * Math.cos((frame * Math.PI) / 12)),
                0,
              ),
            ),
        h.text.style({ fg: "yellow", flexShrink: 1 }).children(h.props.status),
      );
    return indicator;
  },
});
