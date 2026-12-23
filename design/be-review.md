# CLI and service review

## Commands and services

- [ ] Trace a real invocation from [argument handling](../src/main.ts) through the affected service to the result the caller receives. Check how flags, defaults and decoded provider responses affect the records, ordering and errors.
- [ ] For a [listing search](../src/services/ListingsService.ts), compare the requested filters with both the provider request and the displayed results. Check which source supplied the data. With no credentials, a matching cache entry requires an explicit choice. Exercise the live path after declining it. For quota handling, check the reported source with and without a second provider configured.
- [ ] For a write, read the result through the production reader. Check that a fresh service graph can read persisted changes and that isolated test stores do not affect one another. Exercise the relevant failure path.

## Shared review

- [ ] Read the complete changed operation and its callers. Trace the command through the shared Layer graph to the service, then follow the result message into the component update and rendered view. Resolve duplicate state, repeated domain decisions or competing schema definitions before approving the change.
- [ ] Compare the [public service API](../docs/development/code-documentation.md#effect-services) with the operations its callers use. Check that the method comments explain the caller's decisions and that blank lines separate distinct steps in each operation.
- [ ] Compare library calls with the [checked-in references](development-workflow.md#shared-library-references) and installed versions. Check imports and callers after moving a declaration. Explain any gap in the public API before proposing custom behavior.
- [ ] Identify the application failure each [test](testing-spec.md) would catch. Exercise the production operation, wait for the consumer to receive its result and assert that outcome. Reuse existing coverage when it already detects the failure.
- [ ] Confirm that [validation](development-workflow.md#scoped-validation) covered the files and revision under review. Check diagnostic output for skipped files and ineffective rules. Inspect the [terminal](fe-review.md) when a change affects the display and [review accompanying documentation](review-docs.md).

## Decision

Record the revision, relevant pending changes, action and observed result separately from command results. **Passed** requires evidence for every applicable check. **Failed** identifies an observed mismatch and the expected result. **Blocked** identifies missing evidence or a decision and what would resolve it. Keep failed or blocked work open. After a correction, repeat the affected checks and retain valid evidence for unchanged behavior.
