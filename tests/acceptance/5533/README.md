# Acceptance tests for #5533: the facts-file loader leaves the core, and the #1687 loader review sees `createRequire`

Drafted blind from these inputs only:

- issue #5533's body, as saved verbatim for this job;
- `AGENTS.md` and `docs/technical-design.md` (Wrong programs, Dogfooding, Criteria in a checked shape, the edit guard);
- the base commit `5a2aa8ea134e80ad8fe32e544ad4555b7c5778c5`, where I read `packages/hub/src/socket-adapters.ts`, the
  `createRequire` and `require` calls under `packages/`, `tests/acceptance/1687/ac3-redraft/` (`README.md`,
  `REVIEWED-LOADERS.md`, `ISSUE-5493-PROVENANCE-REVIEW.md`, `graph.mjs`, `reviewed-loaders.mjs`,
  `reviewed-loaders.json`, `loader-boundary.test.ts`), `tests/acceptance/5493/ac3-review.test.mjs`,
  `tests/acceptance/1832/README.md`, and `scripts/proof-change.mjs` and `scripts/proof-runs.mjs` for criterion IDs,
  tags and "at its assertion".

No other branch, worktree, PR or network source was read. Per AGENTS.md the implementing agent doesn't edit these
tests; a dispute goes to a blind redraft by this job.

## Run

```sh
npm ci --ignore-scripts        # once, if node_modules is missing
node --test 'tests/acceptance/5533/*.test.mjs'
```

About 25 s on this Mac. The tests read source through git and parse it with TypeScript. None builds the workspace,
starts a hub, runs a timed suite or uses the GPU.

## Surfaces

The issue names two: the core's closure (`core.ts → adapter-facts.ts → socket-adapters.ts`), and the #1687 loader
review in `tests/acceptance/1687/ac3-redraft/`. The tests reach both only through that review's exports: `snapshot`,
`graph`, `boundary` from `graph.mjs`, and `reviewedGraph`, `review`, `changedSnapshot` from `reviewed-loaders.mjs`.
The core is the review's own definition of it: every file of its core packages plus `packages/hub/src/core.ts`, and
everything those reach in its type-inclusive graph. No product module is imported or run.

`loads.mjs` is this suite's own oracle. It lists every module load in a file (`import(x)`, `require(x)`, and calls of a
require made by `createRequire`, whether called on the spot, bound to a name, imported under another name or reached
through the `node:module` namespace). It also says whether a load's path comes from `process.env`, following local
bindings, default parameters, assignments and named imports from relative modules.

## Criteria and their tests

IDs are computed as `scripts/proof-change.mjs` computes them: the text after `- [ ] `, trimmed, white space collapsed,
SHA-256, first 8 hex digits.

| ID | Criterion (short) | Test | Wrong program |
|---|---|---|---|
| `#5533.f7c5b159` | move the facts-file loader out of the core's closure, so no env-named path is loaded inside the core | `ac1-core-loads.test.mjs`: no module load in the core's closure takes a path that comes from `process.env` | the merge base: `widened()` in `socket-adapters.ts`, inside the core's closure, loads `join(DEEP_HUB_TEST_FACTS, '<agent>.parts.mjs')` |
| `#5533.74e6dcc9` | the #1687 loader review sees `createRequire` and `require` loads, with a planted wrong program that adds one; review this site | `ac2-loader-review.test.mjs`, three tests (below) | the planted programs in the test, which add a `createRequire` or `require` load, and the merge base's review, which doesn't see `createRequire` |

`ac2-loader-review.test.mjs`:

1. **A planted load fails the review.** The review's table is frozen to the tree's own computed loader sites. Then
   each of five planted files is added under `packages/hub/src/`: the facts-file loader's own shape
   (`createRequire(import.meta.url)(join(folder, ...))`), `createRequire` bound to a name, imported under another name,
   reached through the namespace, and a `require` made by `createRequire`. Each must add a review problem the tree
   without it doesn't have.
2. **A literal `createRequire` load is an edge.** A core-package file loading `@deepbuild/wiki` through
   `createRequire(import.meta.url)('@deepbuild/wiki')` must add exactly that edge to `boundary`'s violations. A literal
   `require('x')` is already an edge in the base review.
3. **This site is reviewed.** Every `createRequire` or `require` load of a computed path in the tree, wherever the fix
   moves the facts-file loader, must be a computed site the review lists, and its identity must be in
   `reviewed-loaders.json`'s `current.sites`. That is what changing the frozen table under Dogfooding leaves behind.

`ac1`'s test first plants three env-named loads in a core package (on-the-spot `createRequire`, `import()`, and an
env constant imported from another file) and asserts the oracle names all three. So an oracle that finds nothing
fails, and the tree's own empty list then means something.

No `twins.json`: every tagged test fails on the merge base at a `node:assert` assertion in this folder. The before lane
lays twins only for a tagged test that passes on the merge base. A wrong program for the review can't be a line twin:
the review lives under the test paths, and a twin never edits a file there. So criterion 2's planted programs live in
test code, as the design requires.

## Results on the base

`BASE-FAILURE.txt`, run once on `5a2aa8ea13` (Node v22.22.1, local paths redacted): 4 tests, 0 pass, 4 fail, each at
its assertion.

- `#5533.f7c5b159`: the oracle's qualification passes. Then the core holds one env-named load:
  `packages/hub/src/socket-adapters.ts:26 createRequire(import.meta.url)(join(folder, `${name}.parts.mjs`))`.
- `#5533.74e6dcc9` test 1: the review misses four of the five plants, all four `createRequire` forms. The `require`
  plant is caught already, as a control.
- `#5533.74e6dcc9` test 2: no boundary violation is added; the expected edge is
  `packages/record/src/planted-wiki.ts -> packages/wiki/src/index.ts`.
- `#5533.74e6dcc9` test 3: the review doesn't see `socket-adapters.ts:26`.

I also ran the suite once on a scratch copy holding a sketch fix: the loader moved to an outer hub file that the core
doesn't import, injected inward; `graph.mjs` taught the `createRequire` forms; the new site added to the table. All 4
pass there. That shows the tests can be met. It is not a proposed implementation, and nothing of it is kept.

## Limits

- The env oracle follows values within a file and through named imports of relative modules. It does not follow a
  value passed as an argument from another file into a parameter without a default, nor `eval`, workers or child
  processes. A core function that loads a path its caller read from the environment would slip past it.
- `require` is recognized by its name; `module.require` and `require.call` are not modelled.
- Test 3 covers `createRequire` and `require` loads only. A facts-file loader rewritten as `import()` is held by the
  #1687 suite's own completeness test, not here.
- The issue body has no `### Acceptance criteria` heading. `readIssue` in `scripts/proof-change.mjs` reads criteria
  only under that heading, so as saved it would find none, and these tags would match no criterion. The IDs above are
  computed from the two `- [ ]` lines as written. If the heading is added without changing the lines, the IDs stay.
- On the base, the #1687 review's table already differs from the tree: five changed inputs and a changed computed
  loader. That is why tests 1 and 2 compare the planted tree with the unplanted one rather than asking for an empty
  problem list. It is not this issue's failure.
