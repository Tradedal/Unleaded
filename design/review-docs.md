# Documentation review

Review the documents for one outcome together with its implementation, tests and user decisions. Include examples and links that readers need to complete the task.

- [ ] Trace each behavior claim to the operation and the result its caller receives. For example, compare a search example with the flags accepted by [the CLI](../src/main.ts) and what the user sees when credentials are absent. Distinguish current behavior, known defects and planned changes.
- [ ] Verify prerequisites, working directories and side effects against the [package scripts](../package.json), [generated tasks](../.projen/tasks.json) and [build workflow](../.github/workflows/build.yml). Explain when a restriction applies and what happens if the reader violates it.
- [ ] Name the component or person performing each action and give the consequence beside it. Keep names consistent with the code. Review [source comments](../docs/development/code-documentation.md) with their declarations and callers. They should explain a constraint, failure or decision the caller needs to understand.
- [ ] Put usage in the [README](../README.md), requirements in the relevant specification and procedures in the [development workflow](development-workflow.md). Check links, section anchors and examples. Use repository-relative paths and synthetic values that readers can safely replace.
- [ ] If a tracker is part of the task, summarize the delivered behavior and evidence once. List unfinished items with the blocker and next action.

For Markdown-only changes, verify placement, references and technical claims against the current revision. Reuse existing evidence for unchanged behavior. Record the [review decision](be-review.md#decision) and identify any claim that still needs verification.
