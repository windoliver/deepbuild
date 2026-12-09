# #1689 AC3: the allowlist ends at the must-keep branches, each with its reason

Blind suite, written from the issue, the design and base `7f4249e00`.

| AC | ID | Tests | At the base |
| --- | --- | --- | --- |
| AC3 | `#1689.4556b56f` | `ac3-allowlist.test.mjs` (2) | both fail at their assertion (`BASE-FAILURE.txt`) |

Run, from the repo's root, under Node 24 (no build needed; the suite reads files and runs the lint's own test file):

```
node --test --test-concurrency=1 'tests/acceptance/1689-allowlist/*.test.mjs'
```

## The reasons' shape

The reasons live in `tests/agent-name-branches.json` itself, in a top-level `"reasons"` object keyed exactly as the
entries are under `comparison`, `set`, `sql` and `registry`, each value a non-empty string:

```json
"reasons": {
  "packages/hub/src/core.ts agent === 'claude'": "<why this branch stays>"
}
```

The lint in `tests/agent-name-branches.test.mjs` reads only its four forms, so it ignores this key and keeps reading the
forms as counts.

## What each test proves

- **every entry carries a reason, and every reason names an entry still listed**: first the lint's own test file passes
  over the real hub, so the list agrees with the code; then the file holds a `reasons` object; each key listed under any
  of the four forms has a non-empty string reason there; no reason is left for a key no form lists. Fails on a list with
  an unreasoned entry or an orphan reason, and on a list (reasons and all) laid over code that still branches where the
  list no longer allows it: on the merge base under the change's list, the lint names `kinds.ts` `of.agent === 'codex'`.
- **the allowlist ends at the must-keep branches, and the lint still finds each**: the keys listed under the four forms
  are exactly the three must-keep branches the blind suites name, `core.ts` `agent === 'claude'` (the `claude` →
  `claude-code` alias fold, `tests/acceptance/1689-core/README.md`, "Must-keep branches") and `paseo-reading.ts`
  `coverage('paseo'` and `coveredBy('paseo'` (paseo's own install and doctor check,
  `tests/acceptance/1689-paseo-rest-2/README.md`, "Must keep"); each one's expression is still in its file; and the
  lint's own test file passes, so each listed count is still found in the hub's code and nothing unlisted is. Fails on
  a list that still holds a movable branch (on the base, `kinds.ts` `of.agent === 'codex'`) or one that drops a
  must-keep branch.

Both fail on the base at their assertion, so the suite has no twin. The allowlist is under the test paths, so no twin
may plant a wrong list; the first test runs the lint over the hub so that the change's list over the merge base's code
fails it at its assertion.

## Not covered

- Whether each reason's text is right: the test checks it is there and non-empty, not what it says.
- Other blind READMEs judge further branches must-keep (`1689-singles`: `kinds.ts`, `mcp-operations.ts`,
  `session-memory.ts`; `1689-server`: `holdFor`'s Codex path). This suite takes the must-keep set as the two READMEs
  above name it; a family that keeps one of those branches must redraft this suite.
- The list's counts per entry: the lint's own test checks them against the code.
