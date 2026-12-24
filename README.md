<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Tradedal/Unleaded/master/media/brand/logos/unleaded-logo-for-dark-1140w.png">
    <img src="https://raw.githubusercontent.com/Tradedal/Unleaded/master/media/brand/logos/unleaded-logo-for-light-1140w.png" alt="Unleaded" width="480">
  </picture>
</p>

Unleaded is a fast, open-source CLI for car shopping. Search and compare live listings right in your terminal.

![Unleaded startup, car search, sorting and filtering](https://raw.githubusercontent.com/Tradedal/Unleaded/master/media/unleaded.gif)

## Find cars in your budget

Set a price range, mileage limit and search radius. Unleaded puts matching cars in one table you can filter and sort instantly without using another search.

- Filter by make, model, minimum year, fuel type or body style. Press `o` for certified pre-owned cars only.
- Sort by price (`p`), mileage (`m`), year (`y`) or date listed (`l`).
- Check the number of reported accidents and owners. Each row links to a VIN search and, when available, the dealer's listing, a photo and a history report.

## Get started

With Node.js 26.4.0 or newer, run:

```bash
npm install unleaded
npx unleaded
```

A free account with [Auto.dev](https://www.auto.dev/pricing) or [MarketCheck](https://developers.marketcheck.com/pricing) gives you a set number of searches each month. When prompted, paste the API key from your account.

<details>
<summary>Use both services</summary>

Set `AUTO_DEV_API_KEY` and `MARKETCHECK_API_KEY` in your shell. Unleaded switches to MarketCheck when you reach Auto.dev's limit.

</details>

## Example: cars up to $15,000

Search within 100 miles of ZIP code 90089 for model years 2018 through 2026 with up to 80,000 miles:

```bash
npx unleaded -z 90089 -d 100 -P 0-15000 -M 0-80000 -Y 2018-2026
```

To search all of California, replace `-z 90089 -d 100` with `--state CA`. Run `npx unleaded --help` for all options.

## Block dealers

Blocked dealers stay hidden in future searches from the same folder.

```bash
npx unleaded block add "Example Motors"
npx unleaded block list
npx unleaded block remove "Example Motors"
npx unleaded block clear
```

## Development

```bash
yarn install
node --experimental-ffi src/main.ts
```

Build with `yarn compile`. Run `yarn check` for lint, type checks and tests.

Unleaded uses TypeScript, Effect, Effect UI and OpenTUI. See the [development guide](https://github.com/Tradedal/Unleaded/blob/master/design/development-workflow.md) for setup, testing and releases.

[Tradedal](https://tradedal.com/) maintains Unleaded under the [Apache 2.0 license](https://github.com/Tradedal/Unleaded/blob/master/LICENSE).
