import { OpenTuiTest } from "@effect/ui-opentui/testing";
import {
  DateTime,
  Deferred,
  Effect,
  Layer,
  Queue,
  Schema,
  Stream,
} from "effect";
import { expect, it } from "vitest";
import { AutoDevListing } from "../schema.ts";
import {
  SearchPreparation,
  type ListingsSnapshot,
  type SearchParams,
} from "../domain/listingSearch.ts";
import { App } from "./App.ts";
import {
  LoadListings,
  PrepareSearch,
  SearchProgress,
} from "./searchCommands.ts";

const listing = (
  vin: string,
  make: string,
  model: string,
  price: number,
  createdAt = "2026-01-01T00:00:00Z",
) =>
  Schema.decodeUnknownSync(AutoDevListing)({
    "@id": vin,
    vin,
    createdAt,
    location: [0, 0],
    vehicle: { make, model, year: 2025, fuel: "Electric", squishVin: vin },
    wholesaleListing: null,
    history: null,
    retailListing: {
      city: "Boston",
      state: "MA",
      price,
      photoCount: 0,
      carfaxUrl: "https://example.org/history",
      primaryImage: "https://example.org/image",
      vdp: "https://example.org/car",
    },
  });

const params: SearchParams = { zip: "02108", distance: 50 };

const prepareLive = PrepareSearch.toLayer(({ params }) =>
  Effect.succeed(
    SearchPreparation.cases.LiveReady.make({
      search: { params, blockedDealers: [] },
    }),
  ),
);

const finished = (snapshot: ListingsSnapshot) =>
  Stream.make(
    SearchProgress.ListingsReceived({ snapshot }),
    SearchProgress.ListingsCompleted(),
  );

const mountListings = (
  size: { width: number; height: number },
  progress: Stream.Stream<typeof SearchProgress.Type>,
) =>
  OpenTuiTest.mount(App, { ...size, params, askZip: false }, size).pipe(
    Effect.provide(
      Layer.mergeAll(
        prepareLive,
        LoadListings.toLayer(() => progress),
      ),
    ),
  );

it("shows compact listing ages in the Listed column", () =>
  Effect.gen(function* () {
    const now = DateTime.nowUnsafe();
    const app = yield* mountListings(
      { width: 210, height: 30 },
      finished({
        listings: [
          listing(
            "minute",
            "Ford",
            "Fiesta",
            6000,
            DateTime.formatIso(DateTime.subtract(now, { minutes: 2 })),
          ),
          listing(
            "hour",
            "Ford",
            "Focus",
            6000,
            DateTime.formatIso(DateTime.subtract(now, { hours: 3 })),
          ),
          listing(
            "day",
            "Nissan",
            "Leaf",
            6000,
            DateTime.formatIso(DateTime.subtract(now, { days: 4 })),
          ),
          listing(
            "month",
            "Nissan",
            "Kicks",
            6000,
            DateTime.formatIso(DateTime.subtract(now, { days: 90 })),
          ),
          listing(
            "year",
            "Kia",
            "Niro",
            6000,
            DateTime.formatIso(DateTime.subtract(now, { days: 400 })),
          ),
        ],
        status: "Loaded from cache",
      }),
    );

    yield* app.settle;
    const rows = (yield* app.render).split("\n");
    expect(rows.find((row) => row.includes("Fiesta"))).toContain("2 min");
    expect(rows.find((row) => row.includes("Focus"))).toContain("3 hr");
    expect(rows.find((row) => row.includes("Leaf"))).toContain("4 d");
    expect(rows.find((row) => row.includes("Kicks"))).toContain("3 mo");
    expect(rows.find((row) => row.includes("Niro"))).toContain("1 yr");
  }).pipe(Effect.scoped, Effect.runPromise));

it("sorts listings, searches and applies a brand filter from the keyboard", () =>
  Effect.gen(function* () {
    const app = yield* mountListings(
      { width: 210, height: 30 },
      finished({
        listings: [
          listing("one", "Ford", "Mustang", 40000),
          listing("two", "Kia", "Niro", 22000),
        ],
        status: "Loaded from cache",
      }),
    );

    yield* app.settle;
    expect(yield* app.render).toMatch(/Ford[\s\S]*Kia/);
    const dashboard = yield* app.render;
    expect(dashboard).toMatch(/EV Search +│ +Results: 2\/2 +│ +Page: 1\/1/);
    expect(dashboard).toMatch(/SEARCH +│ +FILTERS +│ +SORT +│ +NAV/);
    const lines = dashboard.split("\n");
    const row = lines.findIndex((line) => line.startsWith("SEARCH"));
    expect(lines[row + 1].indexOf("[/]search")).toBe(
      lines[row].indexOf("SEARCH"),
    );
    expect(lines[row + 1].indexOf("[B]rand")).toBe(
      lines[row].indexOf("FILTERS"),
    );
    expect(lines[row + 1].indexOf("[p]rice")).toBe(lines[row].indexOf("SORT"));
    expect(lines[row + 1].indexOf("[b/n]page")).toBe(lines[row].indexOf("NAV"));
    expect(
      lines[row + 2].slice(lines[row].indexOf("FILTERS")).trimStart(),
    ).toMatch(/^2 +2 +1 +1 +0 +0 +│/);
    yield* app.pressKey("p");
    expect((yield* app.render).split("\n")[row + 2].indexOf("↑")).toBe(
      lines[row].indexOf("SORT"),
    );
    expect(yield* app.render).toMatch(/Kia[\s\S]*Ford/);

    yield* app.typeText("/niro");
    yield* app.pressEnter;
    expect(yield* app.render).not.toContain("Ford");

    yield* app.pressKey("c");
    yield* app.pressKey("B");
    expect(yield* app.render).toContain("Esc to cancel");
    expect(yield* app.render).toContain("2 brands");

    yield* app.typeText("for");
    expect(yield* app.render).toContain("1 brand");

    yield* app.pressEnter;
    expect(yield* app.render).toContain("Results: 1/2");
    expect(yield* app.render).toContain("Ford");
    expect(yield* app.render).not.toContain("Kia");

    yield* app.pressKey("x");
    expect(yield* app.render).toContain("Kia");
  }).pipe(Effect.scoped, Effect.runPromise));

it("shows an immediate provider failure when the search starts", () =>
  Effect.gen(function* () {
    const app = yield* mountListings(
      { width: 180, height: 24 },
      Stream.succeed(
        SearchProgress.ListingsFailed({ reason: "No API keys configured" }),
      ),
    );

    const frame = yield* app.render;
    expect(frame).toContain("Load failed: No API keys configured");
    expect(frame).toContain("Results: 0/0");
    expect(frame).toContain("FILTERS");
  }).pipe(Effect.scoped, Effect.runPromise));

it("keeps controls usable on resize and the filtered listing visible when a refresh fails", () =>
  Effect.gen(function* () {
    const progress = yield* Queue.unbounded<typeof SearchProgress.Type>();

    const app = yield* mountListings(
      { width: 185, height: 26 },
      Stream.fromQueue(progress),
    );

    yield* Queue.offer(
      progress,
      SearchProgress.ListingsReceived({
        snapshot: {
          listings: [listing("one", "Ford", "Mustang", 40000)],
          status: "AUTO.dev loaded 1 / 20",
        },
      }),
    );

    yield* app.settle;
    expect(yield* app.render).toContain("AUTO.dev loaded 1 / 20");

    yield* app.resize(94, 24);
    const narrow = yield* app.render;
    expect(narrow).toMatch(/SEARCH +│ +FILTERS[\s\S]*SORT +│ +NAV/);
    expect(narrow).toContain("Mustang");
    expect(narrow).toContain("$40000");

    yield* app.resize(136, 24);
    const wrapped = (yield* app.render).split("\n");
    const searchRow = wrapped.findIndex((line) => line.startsWith("SEARCH"));
    const sortRow = wrapped.findIndex((line) => line.startsWith("SORT"));

    expect(wrapped[searchRow].match(/│/g)).toHaveLength(1);
    expect(wrapped[sortRow].match(/│/g)).toHaveLength(1);
    expect(wrapped[searchRow].indexOf("FILTERS")).toBe(
      wrapped[sortRow].indexOf("NAV"),
    );
    expect(wrapped[sortRow - 1].trim()).toBe("");

    const filterKeys = wrapped[searchRow + 1];
    const sortKeys = wrapped[sortRow + 1];

    expect(filterKeys.indexOf("[f]model") - filterKeys.indexOf("[B]rand")).toBe(
      "[B]rand".length + 2,
    );
    expect(sortKeys.indexOf("[m]iles") - sortKeys.indexOf("[p]rice")).toBe(
      "[p]rice".length + 2,
    );

    yield* app.resize(40, 10);
    yield* Queue.offer(
      progress,
      SearchProgress.ListingsReceived({
        snapshot: {
          listings: [
            listing("one", "Ford", "Mustang", 40000),
            listing("two", "Volkswagen", "Golf", 18000),
          ],
          status: "Auto.dev quota reached · MarketCheck loaded 2 / 20",
        },
      }),
    );

    yield* app.settle;
    const pending = yield* app.render;
    expect(pending).toContain("MarketCheck");
    expect(pending).toContain("$40000");

    yield* app.typeText("Bvol");
    yield* app.pressEnter;
    expect(yield* app.render).toContain("$18000");

    yield* Queue.offer(
      progress,
      SearchProgress.ListingsFailed({
        reason: "Auto.dev quota reached. MarketCheck request failed.",
      }),
    );

    yield* app.settle;
    const failed = yield* app.render;
    expect(failed).toContain("Showing previous results");
    expect(failed).toContain("1/2");
    expect(failed).toContain("$18000");
    expect(failed).not.toContain("$40000");
  }).pipe(Effect.scoped, Effect.runPromise));

it("keeps all listings reachable after wrapping and resizing the controls", () =>
  Effect.gen(function* () {
    const size = { width: 80, height: 24 };
    const app = yield* mountListings(
      size,
      finished({
        listings: Array.from({ length: 32 }, (_, i) =>
          listing(`VIN-${i}`, "東京", "Leaf", 21500 + i),
        ),
        status: "Loaded from cache",
      }),
    );

    yield* app.settle;
    const narrow = yield* app.render;
    expect(narrow).toMatch(/^SORT +│ NAV\s*\n\[p\]rice/m);
    expect(narrow).toContain("$21500");

    yield* app.resize(40, 12);
    expect(yield* app.render).toContain("Page 1/3");
    expect(yield* app.render).toContain("[q]uit");
    expect(yield* app.render).toContain("$21500");

    yield* Effect.forEach(
      Array.from({ length: 11 }),
      () => app.pressArrow("down"),
      { discard: true },
    );
    expect(yield* app.render).toContain("$21514");

    yield* app.pressArrow("down");
    expect(yield* app.render).toContain("$21515");

    yield* app.pressArrow("up");
    expect(yield* app.render).toContain("$21514");

    yield* app.pressKey("n");
    yield* app.resize(185, 26);
    expect(yield* app.render).toContain("VIN-29");

    yield* app.pressArrow("down");
    expect(yield* app.render).toContain("VIN-31");

    yield* app.pressKey("b");
    expect(yield* app.render).toContain("VIN-15");

    yield* app.typeText("ff");
    expect(yield* app.render).toContain("1 model");
    expect(yield* app.render).toContain("▶ Leaf");

    yield* app.pressEscape;
    yield* app.typeText("ox");
    expect(yield* app.render).toContain("Results: 32/32");
  }).pipe(Effect.scoped, Effect.runPromise));

it("keeps native selection visible across wraparound, overflow and resize", () =>
  Effect.gen(function* () {
    const size = { width: 140, height: 24 };
    const app = yield* mountListings(
      size,
      finished({
        listings: Array.from({ length: 12 }, (_, i) =>
          listing(String(i), `Brand ${i}`, "Leaf", 21500),
        ),
        status: "Loaded from cache",
      }),
    );

    yield* app.settle;
    yield* app.pressKey("B");
    const first = yield* app.render;
    expect(first).toContain("12 brands");
    expect(first).toContain("▶ All brands");
    expect(first).toMatch(/^ +Brand 0 +█/m);
    expect(first).not.toContain("Brand 9");

    yield* app.pressArrow("up");
    const last = yield* app.render;
    expect(last).toContain("▶ Brand 9");
    expect(last).not.toContain("All brands");
    expect(last).toMatch(/^ +(?:▶ )?Brand .*█/m);

    yield* app.resize(40, 10);
    const narrow = yield* app.render;
    expect(narrow).toContain("▶ Brand 9");
    expect(narrow).not.toContain("All brands");
    expect(narrow).toMatch(/^ +(?:▶ )?Brand .*█/m);

    yield* app.pressArrow("down");
    expect(yield* app.render).toContain("▶ All brands");

    yield* app.typeText("Brand 9");
    const filtered = yield* app.render;
    expect(filtered).toContain("▶ Brand 9");
    expect(filtered).not.toMatch(/^ +(?:▶ )?Brand .*█/m);

    yield* app.pressEnter;
    expect(yield* app.render).toContain("1/12");
  }).pipe(Effect.scoped, Effect.runPromise));

it("keeps provider body types distinct when their labels share a search term", () =>
  Effect.gen(function* () {
    const size = { width: 160, height: 24 };
    const car = listing("one", "Volvo", "V60", 24000);
    const app = yield* mountListings(
      size,
      finished({
        listings: [
          {
            ...car,
            vehicle: {
              ...car.vehicle,
              bodyStyle: "Station Wagon",
              style: "T5",
            },
          },
          { ...car, vin: "two", vehicle: { ...car.vehicle, style: "Wagon" } },
          {
            ...car,
            vin: "three",
            vehicle: { ...car.vehicle, bodyStyle: "Estate" },
          },
          listing("four", "Kia", "Niro", 20000),
        ],
        status: "Loaded from cache",
      }),
    );

    yield* app.settle;
    expect(yield* app.render).toContain("[t]ype");

    yield* app.pressKey("t");
    expect(yield* app.render).toContain("3 body types");
    expect(yield* app.render).toContain("Estate");

    yield* app.typeText("wag");
    expect(yield* app.render).toContain("▶ Station Wagon");

    yield* app.pressArrow("down");
    expect(yield* app.render).toContain("▶ Wagon");

    yield* app.pressEnter;
    expect(yield* app.render).toContain("Results: 1/4");

    yield* app.pressKey("x");
    expect(yield* app.render).toContain("Results: 4/4");
  }).pipe(Effect.scoped, Effect.runPromise));

it("keeps pasted secrets out of the TUI and returns to listings after provider selection", () =>
  Effect.gen(function* () {
    const size = { width: 80, height: 24 };

    const prepareCache = PrepareSearch.toLayer(({ params }) =>
      Effect.succeed(
        SearchPreparation.cases.CacheOffered.make({
          search: { params, blockedDealers: [] },
          timestamp: 0,
          snapshot: { listings: [], status: "Loaded from cache" },
        }),
      ),
    );

    const providerListings = LoadListings.toLayer(({ search, provider }) =>
      finished({
        listings: [],
        status: `${search.params.zip} · ${provider._tag}`,
      }),
    );

    const app = yield* OpenTuiTest.mount(
      App,
      { ...size, params, askZip: true },
      size,
    ).pipe(Effect.provide(Layer.mergeAll(prepareCache, providerListings)));

    expect(yield* app.render).not.toContain("Enter a five-digit ZIP code");

    yield* app.typeText("02");
    expect(yield* app.render).toContain("Enter a five-digit ZIP code");
    expect(yield* app.render).toContain("02");

    yield* app.pressEnter;
    expect(yield* app.render).toContain("Search location");

    yield* app.typeText("108");
    yield* app.pressEnter;
    expect(yield* app.render).toContain("Use cached listings");

    yield* app.pressKey("\t");
    expect(yield* app.render).toContain("▶ Use cached listings");

    yield* app.pressArrow("up");
    yield* app.pressEnter;
    yield* app.settle;
    expect(yield* app.render).toContain("Choose a provider");

    yield* app.pressArrow("down");
    yield* app.pressEnter;
    yield* Effect.promise(() =>
      app.setup.mockInput.pasteBracketedText("test-q/B-123"),
    );

    yield* app.settle;
    const frame = yield* app.render;
    expect(frame).toContain("MarketCheck API key");
    expect(frame).toContain("••••");
    expect(frame).not.toContain("test-q/B-123");

    yield* app.pressEnter;
    yield* app.settle;
    expect(yield* app.render).toContain("02108 · MarketCheck");
    expect(yield* app.render).toContain("EV Search");
  }).pipe(Effect.scoped, Effect.runPromise));

it("preserves the draft choice through a listing refresh and cancels without changing the applied filter", () =>
  Effect.gen(function* () {
    const progress = yield* Queue.unbounded<typeof SearchProgress.Type>();

    const size = { width: 160, height: 24 };
    const app = yield* mountListings(size, Stream.fromQueue(progress));
    const kia = listing("kia", "Kia", "Niro", 22000);
    const volkswagen = listing("vw", "Volkswagen", "Golf", 18000);
    yield* Queue.offer(
      progress,
      SearchProgress.ListingsReceived({
        snapshot: {
          listings: [kia, volkswagen],
          status: "Loading listings",
        },
      }),
    );

    yield* app.settle;
    yield* app.typeText("Bk");
    expect(yield* app.render).toContain("▶ Kia");

    yield* app.pressArrow("down");
    expect(yield* app.render).toContain("▶ Volkswagen");

    yield* Queue.offer(
      progress,
      SearchProgress.ListingsReceived({
        snapshot: {
          listings: [
            listing("skoda", "Skoda", "Enyaq", 24000),
            kia,
            volkswagen,
          ],
          status: "Loading listings",
        },
      }),
    );

    yield* app.settle;
    expect(yield* app.render).toContain("▶ Volkswagen");

    yield* app.pressEnter;
    expect(yield* app.render).toContain("Results: 1/3");
    expect(yield* app.render).toContain("$18000");

    yield* app.typeText("Bjq");
    expect(yield* app.render).toContain("Select brand: jq");
    expect(yield* app.render).toContain("No matching brands");
    expect(app.setup.renderer.isDestroyed).toBe(false);

    yield* app.pressEscape;
    expect(yield* app.render).toContain("Results: 1/3");
    expect(yield* app.render).toContain("$18000");

    yield* app.typeText("/q");
    expect(yield* app.render).toContain("Search: q");

    yield* app.pressEscape;
    expect(yield* app.render).toContain("Results: 1/3");
    expect(yield* app.render).toContain("$18000");
  }).pipe(Effect.scoped, Effect.runPromise));

it("applies minimum year and fuel selections, and resets CPO and filters together", () =>
  Effect.gen(function* () {
    const size = { width: 160, height: 24 };
    const car = listing("one", "Ford", "Mustang", 20000);
    const app = yield* mountListings(
      size,
      finished({
        listings: [
          { ...car, vehicle: { ...car.vehicle, year: 2024 } },
          {
            ...car,
            vin: "two",
            vehicle: { ...car.vehicle, fuel: "Hybrid" },
            retailListing: { ...car.retailListing, cpo: true },
          },
          { ...car, vin: "three", vehicle: { ...car.vehicle, year: 2026 } },
          {
            ...car,
            vin: "four",
            vehicle: { ...car.vehicle, year: 2026, fuel: "Hybrid" },
          },
        ],
        status: "Loaded from cache",
      }),
    );

    yield* app.settle;
    yield* app.typeText("F2025");
    expect(yield* app.render).toContain("▶ 2025");

    yield* app.pressEnter;
    expect(yield* app.render).toContain("Results: 3/4");

    yield* app.typeText("uhyb");
    expect(yield* app.render).toContain("▶ Hybrid");

    yield* app.pressEnter;
    expect(yield* app.render).toContain("Results: 2/4");

    yield* app.pressKey("o");
    expect(yield* app.render).toContain("Results: 1/4");

    yield* app.pressKey("x");
    expect(yield* app.render).toContain("Results: 4/4");
  }).pipe(Effect.scoped, Effect.runPromise));

it("keeps the active search editable when the first results arrive", () =>
  Effect.gen(function* () {
    const progress = yield* Queue.unbounded<typeof SearchProgress.Type>();
    const app = yield* mountListings(
      { width: 80, height: 24 },
      Stream.fromQueue(progress),
    );

    yield* app.typeText("/ni");

    const waiting = yield* app.render;
    expect(waiting).toContain("Loading cache");
    expect(waiting).toContain("Search: ni");

    yield* Queue.offer(
      progress,
      SearchProgress.ListingsReceived({
        snapshot: {
          listings: [
            listing("kia", "Kia", "Niro", 22000),
            listing("vw", "Volkswagen", "Golf", 18000),
          ],
          status: "Loading listings",
        },
      }),
    );
    yield* app.settle;
    yield* app.typeText("ro");

    expect(yield* app.render).toContain("Search: niro");

    yield* app.pressEnter;
    yield* Queue.offer(progress, SearchProgress.ListingsCompleted());
    yield* app.settle;

    const results = yield* app.render;
    expect(results).toContain("Results: 1/2");
    expect(results).toContain("Niro");
    expect(results).not.toContain("Golf");
  }).pipe(Effect.scoped, Effect.runPromise));

it("stops an in-flight listing stream when the terminal exits", () =>
  Effect.gen(function* () {
    const released = yield* Deferred.make<void>();
    const size = { width: 80, height: 24 };
    const app = yield* mountListings(
      size,
      Stream.succeed(
        SearchProgress.ListingsReceived({
          snapshot: {
            listings: [],
            status: "Waiting for provider",
          },
        }),
      ).pipe(
        Stream.concat(Stream.never),
        Stream.ensuring(Deferred.succeed(released, undefined)),
      ),
    );

    yield* app.settle;
    expect(yield* app.render).toContain("Waiting for provider");

    yield* app.pressKey("q");
    expect(app.setup.renderer.isDestroyed).toBe(true);

    return released;
  }).pipe(Effect.scoped, Effect.flatMap(Deferred.await), Effect.runPromise));

it("can quit while preparing the search after entering a ZIP", () =>
  Effect.gen(function* () {
    const released = yield* Deferred.make<void>();
    const size = { width: 80, height: 24 };

    const pendingPreparation = PrepareSearch.toLayer(() =>
      Effect.never.pipe(Effect.ensuring(Deferred.succeed(released, undefined))),
    );

    const app = yield* OpenTuiTest.mount(
      App,
      { ...size, params, askZip: true },
      size,
    ).pipe(
      Effect.provide(
        Layer.mergeAll(
          pendingPreparation,
          LoadListings.toLayer(() => Stream.empty),
        ),
      ),
    );

    yield* app.typeText("02108");
    yield* app.pressEnter;
    expect(yield* app.render).toContain("Loading…");

    yield* app.pressKey("q");
    expect(app.setup.renderer.isDestroyed).toBe(true);

    return released;
  }).pipe(Effect.scoped, Effect.flatMap(Deferred.await), Effect.runPromise));
