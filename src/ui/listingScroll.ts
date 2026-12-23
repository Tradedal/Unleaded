import { OpenTui } from "@effect/ui-opentui";
import { Effect, Match, Option, pipe, Schema } from "effect";
import { Command, Component, Renderer } from "effect/ui";
import { Message } from "./dashboardModel.js";

/**
 * The listingsTable ref identifies the mounted scrollbox used by vertical
 * and horizontal navigation commands.
 */
export const listingsTable = OpenTui.ref("listings", "scrollbox");

/**
 * The scrollListings command asks for an adjacent page after reaching the
 * first or last row of the mounted page. Within the page it asks the dashboard
 * to scroll by one row. An unmounted scrollbox requires no action.
 *
 * @see effect/src/ui/Renderer.ts, Refs.lookup
 * @see @effect/ui-opentui README, Ref Commands
 */
export const scrollListings = Command.make(
  "Listings.scrollVertically",
  { args: { direction: Schema.Literals([-1, 1]) } },
  ({ direction }) =>
    Effect.gen(function* () {
      const refs = yield* Renderer.Refs;
      const box = yield* refs.lookup(listingsTable);

      const atPageEdge = pipe(
        box,
        Option.map(
          (box) =>
            (direction < 0 && box.scrollTop === 0) ||
            (direction > 0 &&
              box.scrollTop + box.viewport.height >= box.scrollHeight),
        ),
        Option.getOrUndefined,
      );

      const message = Match.value(atPageEdge).pipe(
        Match.when(undefined, () => Component.noop),
        Match.when(true, () =>
          Message.PageRequested({ direction, fromScroll: true }),
        ),
        Match.when(false, () => Message.TableScrolled({ x: 0, y: direction })),
        Match.exhaustive,
      );

      return message;
    }),
);
