# Issue 5540 provenance continuation

## Authority and scope

Independent check-owner source review for #5540's first criterion: "Obtain an
independent review of the changed loader inputs and guards under Dogfooding."
It continues the approval recorded in `reports/issue-1687-boundary-proposal.md`
(an independently recorded loader review is the completeness proof) and the
reviews beside this file. The reviewer wrote none of the product changes
reviewed here and wrote no production code. This is a source review and a
refresh of the stale locks only. It is not a signature, an approval tag or
token, or permission to relax AC3. The repo's signed guard for a change under
`tests/acceptance/` still applies before this lands.

Reviewed tree: main `24996ee784`, clean before this review's two files.

Read: AGENTS.md; the design's Dogfooding; `README.md`, `REVIEWED-LOADERS.md`,
`graph.mjs`, `reviewed-loaders.mjs`, `reviewed-loaders.json`, `ac3.test.mjs`
and the #5493 and #5533 reviews; issue #5540; the full diff of every stale
input below; and, for what that diff reaches, `jobs.ts`, `job-decode.ts`,
`canvas.ts`'s `decodeFrames` and `canvasCore`, `core-link.ts`,
`stop-judging.ts` and `readonly-core.ts`.

## What the checker reported

`reviewedGraph(snapshot(root)).reviewProblems`, before any edit, read six lines:
"new, removed or changed/unreviewed computed loader", and "reviewed input/guard
changed" for `extension-host/src/host.ts`, `hub/src/plant.ts`,
`hub/src/core.ts`, `hub/src/server.ts` and `hub/src/core-worker.ts`. The
computed-loader count is still ten, with the same expressions; eight sites
match the table. The two `host.ts` sites differ only by the `Host` scope
identity (`25731089f317…` in the table, `1eff1b60704b…` in the tree), lines
1498 and 1500 unchanged. `current.providerCalls` and
`current.extensionSideCalls` raised no problem.

## Which bytes the frozen table described

Each stale identity was matched by walking the file's full history, merges
included (`git log --full-history -m`), and computing the checker's own
`syntaxDigest` for every distinct blob. Each identity belongs to exactly one
blob, and each is the file's blob at `50daebe7c3`, the #5493 review's commit,
which last set these values (#5533's commit `63dd3f3122` changed only the
table's site list). The raw SHA-256 values equal those the #5493 review
recorded for its reviewed files, so the chain is unbroken.

| Input | Blobs walked | Blob behind the frozen identity | Raw SHA-256 of that blob |
|---|---:|---|---|
| extension-host/src/host.ts | 262 | `7fc5617a6d7c` | `471f3cc187eb0dd18682823af16b650e02cf095c73987682c68c870d253b59bb` |
| hub/src/plant.ts | 440 | `380149bc1eec` | `89bc2d08f367bb6caa1fc10a3a4a6d0e8628fddc75a62368b72688c3889af228` |
| hub/src/core.ts | 1207 | `ce4adafac34d` | `02c7c27b919a8763a074b2e817d09a83bf670001c3d928039ff8cf3807d66a25` |
| hub/src/server.ts | 548 | `8cb9fc326fbb` | `f41b6db9c1cf08387ea6f99fb06366c3862f580818080a443e8552ed12cbe667` |
| hub/src/core-worker.ts | 61 | `c691a1454d0d` | `a51b2939636648fe70b1ada2f207b02a056faadc09c2de785266300cdaa2bb4f` |

The `Host` scope identity `25731089f317…` likewise matches one `host.ts` blob
of 262, the same `7fc5617a6d7c`.

The delta reviewed is `50daebe7c3` → `24996ee784`: 23 lines added and 10
removed across the five files, from nine non-merge commits (`5660593283`,
`ae2f50c48f`, `6009ac202a`, `7923aef761`, `3c9d8ddbcb`, `66a1928e1d`,
`1064e6fdc7`, `8c4dddd92f`, `7a63754027`). Every changed line was read.

## Review of each delta

- **host.ts** (3 lines). `JobToolsOptions` joins a type import;
  `ExtensionHostOptions` extends `Pick<JobToolsOptions, 'decode'>`; and the
  constructor passes `options.decode`, when given, into `new JobTools(…)`. That
  constructor line is the whole change to `Host`'s scope. `start`, `hubBound`,
  `runTests`, `testPackage`, `testCall`, `loadNow`, `snapshot` and `dispatch`
  are byte-identical, so the `hub-unless-agent-built` / sandbox placement in
  `Host.start` and both loader expressions are unchanged. `decode` is a
  function the core hands in; `jobs.ts` passes it to `decodeService`
  (`job-decode.ts`), which serves `POST /decode/<name>` on loopback, accepts
  only a plain file name (`/^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/`) joined under the
  job's own outputs folder, and calls `decode(path, out)`. No path reaches a
  module loader. Passes.
- **core.ts** (2 lines). A blank line removed, and in `openExtensions` the host
  options gain `decode: async (path, out) => (await import('./canvas.js')).decodeFrames(path, out)`.
  This new `await import` is a **literal edge**: the graph counts it
  (`core.ts` → `packages/hub/src/canvas.ts`, line 932), and `canvas.ts` was
  already in the core's closure, runtime included, at the frozen bytes, so the
  edge adds no module. `decodeFrames` spawns `canvasCore()`, the shipped or
  built `deep-show` binary at a fixed name, with a fixed `decode-worker`
  argument; the path is data on its stdin. It is a process entry, outside this
  check's scope, and chooses no module. The added method `unheld(meta)` awaits
  the hook's settling and replay, then calls `judging.unheld`; no loader. Both
  provider calls (`providers.environment.host`, `providers.knowledge.index`)
  are unchanged by their locked identities. Passes.
- **core-worker.ts** (3 lines). `import './test-adapters.js';` is a **literal
  edge** the graph counts; the #5533 review read it and expected it, and it
  keeps `test-adapters.ts` an outer entry. A new message kind
  `{ op: 'unheld'; meta: HookMeta }` and its case,
  `core.unheld(message.meta)`: a fixed method, its argument hook metadata. The
  op chooses no module. The worker's `createCore(workerData.core, …)` call is
  unchanged by its locked identity. Passes.
- **server.ts** (3 lines). Two **role entries** in `ALLOWED`:
  `['live.run', ['app', 'cli']]` and `['live.release', ['app', 'cli']]`. They are
  data deciding which client roles may call a method; neither names a path or
  module. A blank line removed. In the hook path a Stop the hub lets through
  unheld now posts `{ op: 'unheld', meta }` to the core, behind already
  imported guards (`adapterOf(…).caps.holdStop`, `keepsCodexSettings`); not
  dynamic. Passes.
- **plant.ts** (16 lines). Twenty-eight new **plant names**, each added to both
  the `Plant` union and `PLANTS` (`live-app-*`, `live-*` from #1448, `clip-*`,
  `drawing-still-slow`, the reduce/snap/hold names from #2423 and #2425, and
  `edit-*` from #2427). They are strings `plantOf` accepts; `activePlant`, the
  `mcp-loads-hub` name and the inspector read are unchanged. No name selects a
  module. Passes.

Checked on this tree with the checker's own functions (read-only): no new,
missing or changed computed loader expression; no new `extensionSide` caller;
the provider-call list unchanged; the core's type-inclusive closure grows from
433 to 441 modules (419 → 423 runtime) through files outside the locks
(`stored.ts`, `action-types.ts`, `job-decode.ts`, `live-ledger.ts`,
`doctor-item.ts`, `workspace-service.ts`, `claim-types.ts`,
`standing-types.ts`), none holding a computed loader; neither `hub-runtime.ts`
nor `test-adapters.ts` (the `outer-test-provider` sites) is in it; `boundary`
reads zero forbidden edges and zero unclassified packages.

No new or changed computed loader or path transformation, no new
`extensionSide` caller, no changed provider call, no new core → extension or
core → outer-provider reach, and no dispatch argument that chooses a module was
found.

## Exact locks updated

Only these values in `current` changed; the site lines stay 1498 and 1500.

| Lock | Previously reviewed | Reviewed current |
|---|---|---|
| host.ts / Host scope (both sites) | `25731089f31757321f1e0d0cebc72135036da33744bbcf6b128615588f4768d8` | `1eff1b60704b5b428349ec96c70e4dd74dfc2f8e8cf563d1d32680d9a5674ef4` |

| Input | Previously reviewed | Reviewed current | Raw SHA-256 of reviewed file |
|---|---|---|---|
| extension-host/src/host.ts | `8f7bab9c7239…` | `78abaf935b1f76b07cd99a0a1abae32d7c0dcabfe86472f76c9581336a400e5a` | `24f07a63ca04da40b757b5437c0a2e45406f770971ca364934c25005a6bc3fd2` |
| hub/src/plant.ts | `23d768c45019…` | `271ed5e2ca386da9ebcbeffdbbb2008a9f8a65cddde1596d485ce1ae85620721` | `ff4bc6c73a4f0be2cce1059c6e8b45286306e1cf9b3d098cfec4c7ad7013bf25` |
| hub/src/core.ts | `d5f795bc12b1…` | `b6664d20e5bb983304de13a6d91fa4505829f79a4edbae100d666d5d7da21c4d` | `8b60b25fc2c104ea11ec46c2aa9ae50437c22539519fa494332cfedcf54963d9` |
| hub/src/server.ts | `7daf3b184b1d…` | `f1726b7a597f6561be35336ac888a4c37fbcb590845fe41a4e27e9568b561c70` | `9311581b9ebf4cb32b6556d17e80ee78a4b3006cec6bad6dffe5c3edecfdc449` |
| hub/src/core-worker.ts | `8d79a6a6767c…` | `402157f6397a5226a45b7be74d28ad6ffbcc26c97e746a31d6778c95ec0037c5` | `668355da48550d56de563dd135fb19ee0514cc5bd310ba938a2a5df3236f2bb8` |

`reviewed-loaders.json` went from SHA-256 `23212777b421…b499eda9` to
`eb472c5d5af5…7386ef66`: seven changed lines, none added or removed. A parsed
comparison with the inputs and site scope digests set aside equals the file
before, and the input keys keep their order. `format`, `basis`,
`baseRevision`, the `base` block, every other site field, `extensionSideCalls`
and `providerCalls` are unchanged. No other file was edited.

## What the checker reads after

`reviewedGraph(snapshot(root)).reviewProblems` is `[]`. All ten computed sites
match the table.

## Limits

- This certifies loader provenance for the five inputs and the `Host` scope at
  `24996ee784` and nothing else: not the behavior of the live-picture, clip,
  reduce, edit or unheld-stop changes, and not release or full-issue PASS.
- `decodeFrames` starts a `deep-show` process; worker and process entries stay
  outside this check, as its limits say. Its binary path comes from fixed
  locations, not from input.
- AST identity is a review lock, not a proof of what arbitrary code does;
  aliased loaders and `eval` stay outside it.
- No test, build or runner was run here; `ac3.test.mjs` was not run. The
  checker was read with plain `node` scripts that only read source. #5540's
  second criterion, that both AC3 completeness and its planted loader oracle
  pass, still needs that suite's own run.
- No signed approval exists for this change, and none was created.
