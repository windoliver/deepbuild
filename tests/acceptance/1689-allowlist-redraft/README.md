# Blind redraft for #1689.4556b56f: the allowlist ends at the must-keep branches, each with its reason

Written blind from issue #1689's body, the design sections it links ("One event log, with tables built from it" and
"Five ways in": adapters declare what they can do, routes come from those flags, never from an agent's name) and base
commit `7f4249e00`. The criterion is AC3, "The allowlist ends at the branches each adapter's parts must keep, each with
its reason", ID `#1689.4556b56f`. Node's test runner and built-ins only; no hub is started.

Run from the repo's root under Node 24, with no build:

```
node --test --test-concurrency=1 'tests/acceptance/1689-allowlist-redraft/*.test.mjs'
```

## The shape the tests read

The allowlist is the one the issue names: `tests/agent-name-branches.json`, read by the lint
`tests/agent-name-branches.test.mjs`. At the base it holds, per form (`comparison`, `set`, `sql`, `registry`), each
kept branch's key (`<file> <expression>`, as the lint's `branches()` makes it) and its count, and no reasons.

The reasons go in one new top-level key of that same file, `reasons`, shaped as the counts are: an object from each
form to an object from each kept branch's key, written exactly as the lint keys it, to that branch's reason, a
non-empty string that names the adapter whose name the branch compares. For example:

```json
"reasons": {
  "comparison": { "packages/hub/src/kinds.ts of.agent === 'codex'": "<why Codex's parts must keep this branch>" }
}
```

The base's lint reads only its forms' keys, so it ignores `reasons` and keeps passing with it (checked by hand: the
lint passes 2 of 2 with such a key added). The counts stay as they are.

The hub's branches come from the lint's own exported `branches(root)`, run in a child process over this checkout
(importing the lint file there also runs its two tests in that child, whose result is not read).

## The tests (`ac3-reasons.test.mjs`)

1. **Every branch has its reason, and the reasons end there**: every branch on an agent's name the lint finds in
   `packages/hub/src`, by form and key, has a non-empty reason under `reasons`, and `reasons` names no key the lint
   doesn't find in the hub. With the lint's own check that the counts match the hub (AC1), the list of reasons is the
   list of kept branches, no more and no less.
2. **Each reason names its adapter**: for each branch the lint finds, its reason names every agent the branch's
   expression names (`'claude'` or `'claude-code'` by "claude", `'codex'` by "codex", `'paseo'` by "paseo", `'pi'` by
   the word "pi", and so on, case ignored). A branch with no reason fails here too.

## On the base, and the twin

At the base both tests fail at their assertion (`BASE-FAILURE.txt`, the checkout written `<checkout>`): the hub keeps
four branches (`core.ts agent === 'claude'`, `kinds.ts of.agent === 'codex'`, `paseo-reading.ts coverage('paseo'` and
`coveredBy('paseo'`), and the allowlist gives no reason for any.

The before lane lays the change's files under the test paths, `tests/agent-name-branches.json` included, over the
merge base, so where the change only adds reasons and moves no branch, the tests can pass there. The twin
`hub-branch-without-reason` (`twins.json`) is the wrong program they catch then: a hub that keeps one more branch on an
agent's name with no reason, `export const zorvanthicKept = (agent: string): boolean => agent === 'codex';` added after
`parseYaml` in `packages/hub/src/yaml.ts`. Checked by hand at the base with reasons added to the allowlist: both tests
pass, and with the plant both fail at their assertion, naming `packages/hub/src/yaml.ts agent === 'codex'`.

## Not covered

- Whether a kept branch is truly one its adapter's parts must keep, and not one a cap or fact could carry: the reason's
  words are a person's call, not a check's. The tests prove only that each kept branch has a reason naming its adapter
  and that the reasons end exactly at the hub's branches.
- That the list only shrinks, and that a new branch fails naming its file and line: AC1 (`tests/acceptance/1689/`).
- Branches outside `packages/hub/src`, and forms the lint doesn't read.
