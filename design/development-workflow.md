# Development workflow

[AGENTS.md](../AGENTS.md) defines the implementation and scope rules. The [testing](testing-spec.md) and [linting](linting-spec.md) specifications define the required checks for this single-package CLI.

## Worktrees and task scope

Define the requested outcome, the files or modules available for changes, and the acceptance criteria before editing. Keep nearby defects and unrelated work outside the change.

Use the primary checkout for `dev` (integration) or `master` (stable releases). Create a linked worktree only when requested or approved. Give each task a named branch, such as `fix/selector-navigation`, `feat/listing-sort`, or `docs/cli-setup`. Use `git worktree list` and `git status --short` to establish the current branches and pending work before switching or reassigning a checkout. Preserve staged, unstaged and untracked work, and preserve detached revisions on a named branch before switching tasks.

For an approved new task worktree, create it from the agreed `dev` revision. For example:

```sh
git worktree add -b fix/selector-navigation .worktrees/selector-navigation dev
```

Keep `.worktrees/` and local reference material out of commits; add `/.worktrees/` and `/refs` to the repository's local Git excludes (`.git/info/exclude` in the primary checkout) if needed. The latter pattern excludes both the shared directory and its symlinks.

## Shared library references

Follow the [code documentation contract](../docs/development/code-documentation.md) for service APIs, source comments and spacing between logical steps.

Maintain reference checkouts under `refs/` in the primary checkout. When creating a linked worktree, ensure the shared directory exists and link the new worktree's `refs` path to it from the linked checkout's root before installing dependencies:

```sh
ln -s "$(git rev-parse --path-format=absolute --git-common-dir)/../refs" refs
```

If reference files already exist in the linked worktree, reconcile them with the primary `refs/` directory first. Preserve distinct revisions and local reference files when updating a checkout. All linked worktrees read the shared files through their symlinks.

For library work, read the relevant guides, examples and source, trace the documented public API, and compare the reference version against the installed dependency. Consult the primary checkout's references for any remaining questions before considering external research. Cite the relevant reference and API or section in integration comments.

## Local setup and project commands

Use the tooling versions specified by [package.json](../package.json) and the [build workflow](../.github/workflows/build.yml): Yarn 4.19.0 and Node 26.4.0 or newer. Install dependencies in the checkout used for development and validation:

```sh
npm install -g corepack
corepack enable
yarn install --immutable
```

Project configuration and dependencies are defined in [.projenrc.ts](../.projenrc.ts). Make authorized configuration changes there and regenerate the affected files with `node .projenrc.ts`. Review the generated diff and lockfile before including them in the change. A checkout prepared for an ordinary source task uses the committed configuration.

Before running a package script, inspect its definition in [package.json](../package.json) and the generated [task graph](../.projen/tasks.json). Confirm its prerequisites, input scope, supported arguments and side effects. Use the commands documented for this repository. Tasks that build or prepare a release can write generated files; the `clobber` task resets history and removes local files and must not be used for routine setup or recovery.

## Scoped validation

Run `yarn check` for the full local validation used by CI. Determine which existing checks cover the changed behavior and its consumer. For a code or test change, run these checks from the checkout root:

```sh
./node_modules/.bin/biome lint <changed-file-or-dir>
./node_modules/.bin/effect-tsgo tsc -p tsconfig.json --noEmit
./node_modules/.bin/vitest run
```

Replace the lint target with the assigned source files or directory. Follow the [linting specification](linting-spec.md) for Effect diagnostics and compiler fallback. Reuse existing tests, adding regression coverage for a demonstrated gap in observable CLI or service behavior. For changes to the terminal UI, review the affected interactive state against its intended behavior. Package and build changes may also require `yarn compile` and `npm pack --dry-run`, as used by the build workflow.

Review Markdown changes for placement, accuracy and references without running source checks. Wait for each required command's result and record its actual outcome. An interrupted command leaves the check incomplete. Repeat or broaden checks only when further edits, failures or unresolved acceptance questions justify it.

## Review and commits

Review one complete outcome in the worktree where it was developed. Begin with `git status --short`, `git diff --cached` and `git diff`. Read relevant untracked files separately. Include earlier commits for the same outcome, its callers, tests and documentation. Review prerequisites before the changes that depend on them.

Apply the [shared checks](be-review.md#shared-review) and the relevant [service](be-review.md#commands-and-services), [terminal](fe-review.md) and [documentation](review-docs.md) reviews. For a failure, trace the observed result to its cause using evidence from that run. Before calling it a regression, confirm the same case worked on an earlier revision. Record missing evidence as [blocked](be-review.md#decision).

When authorized to stage, select only the reviewed files or hunks. Preserve unrelated work in the index and working tree. Inspect `git diff --cached --check` and the complete staged diff. Verify that the outcome does not depend on omitted files or unrelated local edits. Keep credentials, machine paths, caches, captures and private project references out of the commit.

Use a concise conventional commit subject naming the result, for example `fix(selector): keep selected listing visible`. Explain the problem, the resulting behavior and relevant validation in the body when needed. Before integration, inspect the subject, body and parent diff of each incoming commit, then read the combined diff against the receiving branch. Resolve any mismatch between the commit description and its contents before advancing that branch.

For a pull request, the existing [title check](../.github/workflows/pull-request-lint.yml) accepts `feat`, `fix` and `chore`. The [merge queue](../.mergify.yml) requires approval and a successful build, and uses squash merges. Describe the reviewable outcome and its validation in the pull request.

## Integration and releases

Integrate reviewed feature and fix batches into `dev` first. Name the source and target and check both worktrees for pending work. Read each incoming commit's subject, body and parent diff, then compare the combined change with the target. Stop if a commit mixes independent outcomes, leaves a required change for a later fix or describes a different result. Review any authorized corrections on the unpublished branch before integration.

Ensure both checkouts are clean before integration. If pending work needs to be moved out of the way, preserve staged, unstaged and untracked files in a named stash and record its commit ID. If the target advances, reconcile the source branch with the new target revision and repeat affected validation.

For authorized local integration, merge from the checkout holding `dev`, preserving the reviewed commits in one merge:

```sh
git switch dev
git merge --no-ff <reviewed-branch> -m "Merge <reviewed outcome> into dev"
```

Verify that `dev` contains the reviewed commits and that the source worktree is clean. Preserve any recovery stash until every original change is accounted for, including the original index state. Restore or revert exact files only when authorized. Do not discard pending changes or rewrite published history.

Promote reviewed changes to `master` for a stable release. Inspect branch-specific version metadata and changelog changes before promoting; `dev` has prerelease versions and `master` has stable versions. The [release workflow](../.github/workflows/release.yml) runs on pushes to both branches and handles development and stable publication separately. A local merge prepares the selected revision for review; pushing, merging remote pull requests and triggering releases require explicit authorization.
