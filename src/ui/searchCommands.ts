import { Effect, Schema, Stream } from "effect";
import { Command, UiSchema } from "effect/ui";
import {
  ListingsSnapshot,
  PreparedSearch,
  ProviderSelection,
  SearchParams,
  SearchPreparation,
} from "../domain/listingSearch.js";
import { ListingsService } from "../services/ListingsService.js";

/**
 * The SearchProgress schema distinguishes a cumulative listing snapshot from
 * successful completion and failure. A component can retain the last received
 * snapshot when the stream fails.
 */
export const SearchProgress = UiSchema.TaggedEnum({
  ListingsReceived: { snapshot: ListingsSnapshot },
  ListingsCompleted: {},
  ListingsFailed: { reason: Schema.String },
});

/**
 * The PrepareSearch command service accepts resolved SearchParams and returns
 * SearchPreparation before the application presents a cache or provider
 * choice. The result includes a displayable failure when the cache cannot
 * be read.
 */
export class PrepareSearch extends Command.Service<PrepareSearch>()(
  "Listings.prepare",
  {
    args: { params: SearchParams },
    success: SearchPreparation,
  },
) {
  /**
   * Command.Service.toLayer captures the ListingsService supplied by the
   * application's Layer graph, which is also available to its CLI commands.
   *
   * @see effect/src/ui/Command.ts, Command.Service.toLayer
   */
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const service = yield* ListingsService;

      return ({ params }: Command.Definition.Args<typeof PrepareSearch>) =>
        service.prepareSearch(params);
    }),
  );
}

/**
 * The LoadListings command service accepts a prepared search and its chosen
 * credential. It delivers cumulative provider results as SearchProgress
 * messages, ending with a completion or failure message. The component's
 * command scope interrupts the stream when the component unmounts.
 */
export class LoadListings extends Command.Service<LoadListings>()(
  "Listings.load",
  {
    args: { search: PreparedSearch, provider: ProviderSelection },
    success: SearchProgress,
    stream: true,
  },
) {
  /**
   * Command.Service.toLayer supplies the application's ListingsService to the
   * streaming command. The command maps service failures into UI messages.
   *
   * @see effect/src/ui/Command.ts, Command.Service
   */
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const service = yield* ListingsService;

      const loadListings = ({
        search,
        provider,
      }: Command.Definition.Args<typeof LoadListings>) =>
        service.searchLive(search, provider).pipe(
          Stream.map((snapshot) =>
            SearchProgress.ListingsReceived({ snapshot }),
          ),

          Stream.concat(Stream.succeed(SearchProgress.ListingsCompleted())),

          Stream.catch((error) =>
            Stream.succeed(
              SearchProgress.ListingsFailed({ reason: error.message }),
            ),
          ),
        );

      return loadListings;
    }),
  );
}
