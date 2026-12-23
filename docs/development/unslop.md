# Plain English for code and documentation

Write for the person who will call the operation or act on its result. Use the terms the application uses for that decision.

## State what happens

Name the component that acts and use a direct verb. Give each sentence one idea. Connect a condition to the result it changes. For example, "If the cache cannot be decoded, the CLI reports the failure before it contacts a provider."

Use the same term for the same concept. A provider's total and the number of listings that pass local filters answer different questions. Say which count a result contains.

## Remove filler

Replace claims about reliability or convenience with observable behavior. Explain what survives a failure, what gets written, or which action a caller can take. Remove introductions that repeat the heading or declaration. End when the reader has the information needed to act.

Use ordinary verbs and complete sentences. Expand chains of nouns into the relationships between them. Group related facts into paragraphs and reserve lists for distinct items. Use sentence case for headings and straight quotation marks for prose.

## Check the claim

Trace each statement through the operation and its consumer. Check failure cases, units and timing against the implementation. Keep a library guarantee distinct from the application's choice. Put the reference beside the claim it supports.

Read the complete [code documentation contract](code-documentation.md) before editing source comments.
