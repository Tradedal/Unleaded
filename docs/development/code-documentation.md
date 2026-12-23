# Code documentation

Read each declaration with its implementation and callers. Write the contract a caller needs to make a decision. Apply the [plain English guide](unslop.md) when you review the result.

## Effect services

Give each public operation a domain name inside the service factory. Put its JSDoc directly above the definition. End the factory with a separate return block that lists the public operations by name, one per line. TypeScript infers the service API from those definitions. A second list of method signatures can drift from the implementation.

For an Effect UI command, the exported command class declares the arguments and the messages the caller receives. Explain when to issue it, which results can arrive, and when work ends. Keep provider details beside the operation that depends on them.

## Comments

Use JSDoc for public methods, exported functions, helpers and schemas. Identify the entity and its kind in the opening sentence through a fact the caller needs. A class comment explains the contract common to its consumers. Each method comment explains what the caller can accomplish and how to interpret the result. Describe input conditions, side effects, failures and cancellation when they affect that decision.

For example, a caller deciding whether to request credentials needs to know how to interpret a cache offer:

```ts
/**
 * The prepareSearch method returns CacheOffered when a fresh cache entry
 * is available and the user has no configured key. The caller can display
 * the cached listings immediately if the user accepts the offer.
 */
```

Explain which application decision depends on a schema and what a malformed value would prevent. Leave the field list to the declaration. For generated APIs, put the explanation in the generator.

Beside a substantial block, name the domain operation and explain the condition or constraint that makes the block necessary. For a library integration, cite the guide section and public API that establish the behavior. Follow the [reference workflow](../../design/development-workflow.md#shared-library-references).

Use separate lines for the opening and closing JSDoc delimiters. Leave a blank comment line between paragraphs and before an `@see` tag.

## Code layout

Separate logical steps with blank lines. In a service method, give a read, the decision that depends on it and the final result distinct space. Keep a continuous pipeline together. In a component, separate independent message handlers and keep each state transition beside the command it issues.

Keep dependent reads in a single Effect operation. When several facts determine the same outcome, make that decision once. A long staircase of closing delimiters is a reason to check for nested callbacks that can become sequential reads or one exhaustive match. Extract a separate operation only when it represents a domain capability or shared behavior.

## Review

Read the comment and the entire operation again. Remove sentences that repeat the signature, narrate assignments or claim a benefit without explaining the consequence. Verify remaining claims against the caller and the actual failure paths. Follow the [documentation review](../../design/review-docs.md) before reporting the result.
