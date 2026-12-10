# #1880.fe1487a3, blind redraft from the amended issue

Criterion: no new comparison against an agent's name and no new entry in its list: `tests/agent-name-branches.test.mjs`
passes, and `tests/agent-name-branches.json` gains no entry and no count (removing entries is allowed).

## Inputs read

- The amended issue #1880 text.
- `docs/technical-design.md`: "Reading by reference" and "What each agent gives us, and the limits we design around".
- The repo at base 34f55736e: `tests/agent-name-branches.test.mjs`, `tests/agent-name-branches.json`,
  `packages/hub/src/wiki-build.ts`, `scripts/lanes-lists.mjs`, and the line-twin spec.

## Tests

`names.test.mjs`, node:test:

- `tests/agent-name-branches.test.mjs passes at the change`: runs that file with `node --test` in a child at the repo
  root, with `NODE_TEST_CONTEXT` taken out of its environment (left in, a nested `node --test` runs nothing and exits 0),
  and needs exit 0, at least one pass and `fail 0`.
- `tests/agent-name-branches.json gains no entry and no count over the base list`: every form and entry in the change's
  list must be in the base list with a count no higher. Entries the base has and the change drops are allowed.

## The base list

A lane copy may carry no git history, so the base list is not read from git. `base-agent-name-branches.json` is a
byte-for-byte copy of `tests/agent-name-branches.json` at 34f55736e, kept in this folder. If main lowers the list before
the change lands, this copy still allows the higher base counts; it never allows more than 34f55736e had.

## What the base does

At 34f55736e both tests pass: the check passes and the list equals the copy.

## Twins

Line form, under `twins/`, named for `#1880.fe1487a3` in `twins.json`:

- `listed-new-comparison`: adds `agent === 'pi'` in `wiki-build.ts` and lists it in the json; the check passes, the
  second test fails naming the new entry.
- `raised-count`: adds a second `r.agent === 'codex'` in `wiki-build.ts` and raises its count to 2; the check passes,
  the second test fails naming the count.
- `unlisted-comparison`: adds `agent === 'pi'` in `wiki-build.ts` without listing it; the first test fails.

## How to run

No `lane.json`: the folder runs with others. From the repo root, with Node 24:

    node --test tests/acceptance/1880-redraft-amended/names.test.mjs
