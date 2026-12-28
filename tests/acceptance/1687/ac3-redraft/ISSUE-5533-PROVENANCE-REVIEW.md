# Issue 5533 provenance continuation

## Authority and scope

Independent check-owner source review for #5533's second criterion: "Review this
site under Dogfooding." It continues the approval recorded in
`reports/issue-1687-boundary-proposal.md` (an independently recorded loader
review is the completeness proof) and the four reviews beside this file. The
reviewer did not write #5533's change and wrote no production code. This is a
source review of one loader site and one added table entry. It is not a
signature, an approval tag or token, or permission to relax AC3. The repo's
signed guard for a change under `tests/acceptance/` still applies before this
lands.

Reviewed tree: `d9d0b73675`, three commits on main `5a2aa8ea13` (the blind
tests, the product change, and the owner-approved `graph.mjs` edit that counts
`createRequire` loads). Clean before this review's two files.

Read: AGENTS.md; the design's Wrong programs and Dogfooding; `README.md`,
`REVIEWED-LOADERS.md`, `graph.mjs`, `reviewed-loaders.mjs`,
`reviewed-loaders.json`, `ac3.test.mjs` and the #5493 review; issue #5533;
`tests/acceptance/5533/`; the branch's diff; and `test-adapters.ts`,
`socket-adapters.ts`, `adapter-facts.ts`, `core-worker.ts`, `parser.ts`, the
worker starts, the head of `packages/cli/src/main.ts`, and every other reader
of `DEEP_HUB_TEST_FACTS`.

## The site

`packages/hub/src/test-adapters.ts`, line 13, `load(join(folder, file))`, where
`load` is `createRequire(import.meta.url)`.

- **Who chooses the path.** `folder` is `process.env.DEEP_HUB_TEST_FACTS`.
  `file` is each name the module's own `readdirSync(folder)` returns that ends
  in `.parts.mjs`, except a name `ADAPTERS` already holds, so a shipped
  adapter's parts are never replaced. No function parameter, hook line, socket
  request or MCP argument reaches the path. Whoever sets the variable and
  writes the folder chooses the code.
- **What it loads.** Any module at that path, with no digest, trust or
  conformance step and no sandbox. Its default export is kept as an agent's
  `AdapterParts` in `testParts`, a map `socket-adapters.ts` exports.
  `widened()` there registers a fake agent only when the folder also holds a
  facts file of that name and `testParts` has it.
- **Where it runs.** At module evaluation, only when the variable is set, in
  the three places that import the module: the CLI entry
  (`if (process.env.DEEP_HUB_TEST_FACTS) await import('@deepbuild/hub/test-adapters')`,
  so the main thread of any `deep` command, the hub's event loop included), the
  core worker thread (`core-worker.ts`, first import) and each parser worker
  thread (`parser.ts`, first import). All are the hub's own process. The
  checker also draws the `mcp.ts` plant's whole-folder edge to it, as to every
  top-level hub file.
- **Can the core reach it.** No. The core's type-inclusive closure, computed as
  `reviewed-loaders.mjs` computes it, is 441 modules (423 at runtime) and holds
  `socket-adapters.ts` and `adapter-facts.ts`, but not `test-adapters.ts`,
  `core-worker.ts`, `parser.ts`, `mcp.ts` or the CLI entry. The module imports
  `socket-adapters.ts`, the two `@deepbuild/adapters` entries and three `node:`
  built-ins; nothing in the closure imports it back.
- **Anything else in the core's closure.** The computed loaders the checker
  lists inside the closure are the five already reviewed (`bin.ts`, `deep.mjs`,
  `runner.mjs`, and the Host's two); none takes a path from the environment.
  The closure's other `createRequire` calls load constants (`yaml`,
  `node:child_process`) or only resolve a package path, its workers start on
  fixed entries, and the other readers of `DEEP_HUB_TEST_FACTS` (`widened`,
  `status.ts`, `server-error.ts`, `hub-shared.ts`, `rule-load.ts`, `guards.ts`)
  parse `.facts.json` as JSON. #5533's own oracle agrees: its first test passes.

**Disposition: passes as `outer-test-provider`.** It is the class the approved
disposition calls unsafe inside the core and safe for this criterion only
outside the core's closure, as the two `hub-runtime.ts` loaders are. That kind
makes the review fail if the core ever reaches the module. On main
`5a2aa8ea13` the same load sat in `widened()`, inside the closure.

## Entry added

One site in `current.sites`, between `mcp.ts` and `pi/src/index.ts`. Its
identity is the row `graph(snapshot(root)).unknown` gives for the file, copied
by script:

```json
{
  "from": "packages/hub/src/test-adapters.ts",
  "line": 13,
  "expression": "load(join(folder, file))",
  "expressionDigest": "277b2fdc2de06a4e8d59c5fe270ba1327a714c15dbf3bb87927b5daeb3af6620",
  "scope": "IfStatement",
  "scopeDigest": "116f923b3d4c0a6905da942a22c9dca6a82309cdd788ed813f711701e2054005",
  "kind": "outer-test-provider",
  "origin": "DEEP_HUB_TEST_FACTS (only tests set it) names the folder; the module's own readdirSync of that folder gives each *.parts.mjs file name, skipping the names of shipped adapters. No caller, hook, socket or MCP argument reaches the path.",
  "boundary": "Arbitrary module path with no sandbox, so it cannot be approved inside core. Only outer entries import this module: the CLI entry when the variable is set, and the core and parser worker entries. It hands the parts inward through socket-adapters' testParts map; the core imports nothing back. Acceptance computes core closure and refuses any reach to this module.",
  "proof": [
    "5533/ac1-core-loads.test.mjs"
  ]
}
```

Raw SHA-256 of the reviewed `test-adapters.ts`:
`4a90bdf6879c37370586087192a1da41df7e45cbf903d48063e2e48ac7f99d47`.
`reviewed-loaders.json` went from SHA-256 `9bdd468283e5…a252561d` to
`23212777b421…b499eda9`: 14 added lines, none changed or removed. A parsed
comparison with the entry taken out equals the file before. No other file was
edited.

## What the checker reads

`reviewedGraph(snapshot(root)).reviewProblems`, before and after the entry, is
the same six lines: "new, removed or changed/unreviewed computed loader", and
"reviewed input/guard changed" for `extension-host/src/host.ts`,
`hub/src/plant.ts`, `hub/src/core.ts`, `hub/src/server.ts` and
`hub/src/core-worker.ts`. Main `5a2aa8ea13` reads the same six, with its own
checker and with this branch's.

- Before: ten computed sites, three not in the table: this one, and the Host's
  two, whose scope identity main has changed since the #5493 review
  (`25731089f317…` in the table, `1eff1b60704b…` in the tree).
- After: this site matches. The Host's two still differ, so the first problem
  line stays.

Left stale on purpose, since refreshing them is not this review: the `Host`
scope of both `host.ts` sites and the five inputs above. All five inputs are
stale on main already. `core-worker.ts` also changes again on
this branch, by the one line `import './test-adapters.js';`, which this review
read. Its next reviewer should expect that line. `current.providerCalls`
and `current.extensionSideCalls` raise no problem. The `base` block was not
re-read.

## Checks run

Each once, Node v22.22.1, on the tree with the entry:

- `node --test --test-reporter=tap 'tests/acceptance/5533/*.test.mjs'`: 4
  tests, 4 pass. The third `#5533.74e6dcc9` test is the one this entry
  satisfies.
- `node --test --test-reporter=tap tests/acceptance/1687/ac3-redraft/ac3.test.mjs`:
  10 tests, 8 pass, 2 fail. `AC3 completeness` and the reviewed-loaders
  qualification case both stop at `completeReview(current)` on the six problem
  lines above. Main `5a2aa8ea13` gives the same six lines, so both fail there
  too; that was read from the checker's list on main's blobs, not by running the
  file on a main checkout. Cycles read runtime 3/1 and type-inclusive 18/3, and
  the boundary test passes.

## Limits

- The closure is a module graph. At run time the loaded module executes in the
  hub's process, on the core's worker thread among others, as the two
  `hub-runtime.ts` test loaders do. The approved disposition accepts that for
  an outer test provider; this review claims no more.
- The parts go inward through an exported, mutable map in a module the core
  reaches, not through `createCore`'s providers. The checker proves that
  `test-adapters.ts` is outside the closure. It does not prove that no other
  module fills `testParts`; at this tree only `test-adapters.ts` writes it.
- Not reviewed: whether every process and thread that needs a fake agent's
  parts imports the module before its registry is first read (the path-state,
  children and live-steps workers and direct in-process hub tests do not import
  it). That is behavior for #1689's suites, which this review did not run.
- No build, hub, timed suite or sandbox test was run. The `graph.mjs` edit and
  the blind tests were read, not reviewed as checks. The stale locks above
  remain BLOCKED until their own review.
