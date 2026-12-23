import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { ListingsSnapshot } from "../domain/listingSearch.js";

/**
 * The ListingsData schema associates the most recent snapshot with loading,
 * completion or failure. The dashboard can continue showing the snapshot
 * when a subsequent provider operation fails.
 */
export const ListingsData = UiSchema.TaggedEnum({
  Loading: { snapshot: ListingsSnapshot },
  Loaded: { snapshot: ListingsSnapshot },
  Failed: { snapshot: ListingsSnapshot, reason: Schema.String },
});
export type ListingsData = typeof ListingsData.Type;

/**
 * The initialSnapshot value represents a search before its first provider result.
 */
export const initialSnapshot: ListingsSnapshot = {
  listings: [],
  status: "Loading cache",
};
