# Issue 5493 provenance continuation

## Authority and scope

Independent check-owner source review for #5493 AC3: "Obtain independent review
of loader and package roles under Dogfooding. Keep the check definitions and
decisions intact." It continues the approval recorded in
`reports/issue-1687-boundary-proposal.md` and the three reviews beside this file.
The reviewer did not write #5493's change and wrote no production code. This is a
source review, two role classifications and a metadata correction. It is not a
signature, an approval tag or token, an acceptance-test result, or permission to
relax AC3. The repo's signed guard for a change under `tests/acceptance/` still
applies before this lands; nothing here stands in for it.

Reviewed tree: `4cf133a07c`, the merge of main `654f38c25e` into the #5493
branch, whose own commit is `a5be5037ee`. Clean; the `node_modules` that
`npm ci` installed is ignored.

Read first: AGENTS.md; the design's #arch and #dogfooding sections, with its
Composition hub slots, Exposure and One input passages; `README.md`,
`REVIEWED-LOADERS.md`, `graph.mjs`, `reviewed-loaders.mjs`,
`reviewed-loaders.json`, `ac3.test.mjs` and the three earlier reviews; the
`briefs` and `checks-exposure` READMEs.

## What the checker reported

`reviewedGraph(snapshot(root))` with `completeReview`'s inputs, before any
edit, listed eleven problems: "new, removed or changed/unreviewed computed
loader"; "reviewed input/guard changed" for `extension-host/src/host.ts`,
`extension-host/src/digest.ts`, `extension-host/runtime/deep.mjs`,
`extension-host/runtime/runner.mjs`, `hub/src/plant.ts`, `hub/src/core.ts`,
`hub/src/server.ts`, `hub/src/core-worker.ts` and `hub/src/search.ts`; and
"outer provider caller/input boundary changed". `boundary` listed
`@deepbuild/briefs` and `@deepbuild/checks-exposure` as unclassified, with no
forbidden edge. `conformance/src/bin.ts` is the one locked input unchanged.

## Which bytes the frozen table described

The hashes were not regenerated and compared with themselves. Each frozen
`current` input identity was matched to committed bytes by walking the full
history of each input, merges included (`git log --full-history -m`), and
computing the checker's own AST identity for every blob. Each identity belongs
to exactly one blob, and each is that file's blob at `5909a30a11`, the last
commit that touched the table. Their raw SHA-256 values are the ones the #1906
review recorded for its reviewed files, so the chain of reviews is unbroken.

| Input | Blobs walked | Blob behind the frozen identity | Raw SHA-256 of that blob |
|---|---:|---|---|
| conformance/src/bin.ts | 2 | `031f5020dfeb` | `4d96ffd9d02a24396aa8c9451b2f339ac534004b151388b5c5d8334cff3ed5f9` |
| extension-host/src/host.ts | 261 | `6fb16b604414` | `922bf5d9cf76598e6bcee91cbe86ce77b27f623b83f55f37ca31ea77e2f1ee16` |
| extension-host/src/digest.ts | 3 | `e09fe41531bd` | `ad0dc924822cfe6fdb709384123a74f32f82e4e669240af063a6d2951f3beeb8` |
| extension-host/runtime/deep.mjs | 43 | `26010f29c436` | `a8c8974eb29b16112f62ecf9b1a5ec1ed4d4f64aabb9f430e6d3d89442ab3b4b` |
| extension-host/runtime/runner.mjs | 5 | `5bac358a44a0` | `4f353bfc410c5a2724e906b5b72153b32f5a17669347ca87f08fa1c952fbdc65` |
| hub/src/plant.ts | 430 | `815604d353fd` | `14db6f7643aa6fea90daecdc4208403705af9e1515fcc2fd19423a2490205eea` |
| hub/src/core.ts | 1202 | `8b1c2a6abafb` | `2a23276598237497848f9e0f5e273b6ac6864b4c0b24a403454d7e2c32db59cf` |
| hub/src/server.ts | 541 | `1af0dbd67453` | `06b818ac6f947df7d69e7c348f50ad4cec1b4bbf6bebfcc76490f5f54192e36c` |
| hub/src/core-worker.ts | 59 | `451f01ff382c` | `c2074e871da6d1a59b22eb204b33c9e4ccee85cfaceee31918de7a0e4e58df8f` |
| hub/src/search.ts | 20 | `63f229aa33d8` | `68066052c30353e8a0ebee59a8a29479c0ba7de6070594b1335b64a34b616d2b` |

The site scopes match the same commit: `Host` one blob of 261, `createCore` in
`hub-runtime.ts` one of 25 (`e4fb5bd97d35`), `runMcp` one of 43
(`2593c8e3cb3a`), `deepbuild` in `pi/src/index.ts` one of 24 (`4c92d45bbe1b`),
the runner's `if` one of 5 and `main` in `bin.ts` one of 2. The `extensionSide`
scope alone matches seven `deep.mjs` blobs, since it stayed unchanged across
several versions of that file; the input digest pins the one.

The delta reviewed is therefore `5909a30a11` → `4cf133a07c`. Among the reviewed
files, #5493's commit touches only `core.ts` and `hub-runtime.ts`. Non-merge
commits in the delta touch host.ts 84 times, plant.ts 100, core.ts 213,
server.ts 117, core-worker.ts 12, deep.mjs 9, search.ts 5, digest.ts and
runner.mjs once each, `hub-runtime.ts` 17, `mcp.ts` 19 and `pi/src/index.ts` 8;
#5493's one commit is among the core.ts and `hub-runtime.ts` counts.

## Review of each delta

A member-level AST comparison (every top-level statement and class member of the
old blob against the current file) bounds what was read. Within the changed and
added members, every line naming `import(`, `require`, `createRequire`,
`registerHooks`, a worker, `pathToFileURL`, the host and index options, the
release list, the placement guard or the snapshot folder was then read, along
with every member listed below.

- **host.ts** (328 → 340 members: 60 changed, 51 added, 39 removed; most
  removals moved to `host-api.ts`, `package-process.ts`, `lifecycle.ts`,
  `packs-named.ts`, `schema-break.ts` and `view-refusal.ts`). `hubBound`,
  `runTests`, `testPackage` and `testCall` are unchanged. `start`'s hub branch
  is unchanged: the snapshot's `index.ts` with the digest/start query, and the
  test importer joined under `ext.folder`; its sandbox branch now calls
  `PackageProcesses.start`, and a planted method name joins the load params as
  data. `snapshot` copies with `cpSync` in place of the mode-copying helper,
  because the digest now records git's modes; `packageDigest` still refuses a
  symlink, so a copy holding one fails before any code loads. `loadNow` keeps
  trust, snapshot and the exact-digest conformance gate; it adds a load timer,
  marks a version proven, and after a failed start loads the previous installed
  version through `loadNow` itself (`Versions.takeBack`), under the same gates.
  `restart` and `rollback` go through unload and `loadNow`. `replayed` (#103's
  contract tests) starts a snapshot with place `sandbox`. `dispatch` keeps
  `test.*` and wraps the rest in `PackageProcesses.calling`, which replays
  repeated declarations; no argument becomes a path. `install` is split into
  `install` and `installNow`; `builtBy` still comes from the caller, and a new
  refusal fires when the copy's digest differs from the one confirmed.
  `package-process.ts`, not a locked input, now starts the sandbox with the same
  `[process.execPath, RUNNER, socket, folder, entry]`, `cwd: folder`,
  `inherit: false`, `PATH` and `HOME: folder`, and the same read and socket
  grant. New there: an idle process ends and restarts on the same folder and
  entry with the load params it was first sent, and a `main` entry whose
  interpreter is the Mac's `/usr/bin/python3` may read the command line tools
  folder, named in `DEVELOPER_DIR`. Neither chooses a module.
- **digest.ts**. `packageDigest` writes 755 or 644 from the owner's execute bit
  (#2629). It still covers every file and still refuses links and non-files.
- **deep.mjs**. The API list gains five methods. `extensionSide` keeps the
  outputs a host sent once and runs a check under its scope. Its default
  importer and its `test` branch are unchanged, and both production callers
  still pass three arguments with unchanged identities. `peer` takes a line cap.
- **runner.mjs**. The sandbox side reads the host's lines uncapped
  (`peer(socket, side.serve, Infinity)`). `imported` is unchanged.
- **core.ts** (304 → 337 members: 103 changed, 60 added, 27 removed). Both
  inward provider calls are identical by their locked identities:
  `this.providers.knowledge.index(this.root.wiki, this.options.index)` and
  `this.providers.environment.host(this.supervisor, this.options.host)`, and
  `this.options` is still `{ ...options, forge }`. #5493's part replaces the
  direct `Numbers`, `liveFetch` and `liveGraphql` with `providers.numbers` and
  `providers.forge.issues`, `graphql`, `request` and `reads`, hands
  `telemetryDoctor` and `checks.rulesRead` to the control and memory services,
  and imports types from `numbers-port.ts` and pure code from
  `issue-source.ts`. None passes a module path. Main adds one literal
  `import('./held.js')` under a test variable. Of all changed members only
  `openExtensions` touches a loader input: it passes the extension host the
  `release` list read as JSON from `this.options.release`, which `server.ts`
  sets from `DEEP_HUB_TEST_RELEASE` (#2402, `f32ace7eb8`), where the reviewed
  bytes passed `release: []`. Reviewed: with the variable unset the list is
  still empty; the file names id, version and digest, never a path; `hubBound`
  is unchanged and still needs `builtBy === null`, an `index.ts` and the
  snapshot's exact digest, with trust and exact-digest conformance before any
  load; the in-hub import still loads only the snapshot's `index.ts`; and what
  the variable can place in the hub is a subset of what the already reviewed
  `hub-unless-agent-built` plant places there. It changes which installed,
  checked bytes a test-configured hub runs in process, not what the loader
  loads or who chooses its path. It passes. The Host sites' boundary text says
  "signed-release"; that now holds for a hub without the variable. The text is
  left as written: decisions stay intact.
- **server.ts** (177 → 178 members: 44 changed, 55 added, 54 removed). The core
  worker, the inline core and the parser pool moved to `core-link.ts` and
  `parser-pool.ts`. In `Hub.open` the `DEEP_HUB_TEST_HOST` and
  `DEEP_HUB_TEST_INDEX` lines are unchanged; new options are `safe`, `triple`,
  `hello`, `registry` and `release` (above). Its other loads are literal: the
  gate's fault list, `./hub-log.js`, and the built-in TLS module.
  `core-link.ts` starts the worker on `./core-worker.js` with
  `workerData: { core: options }`, and the inline core imports
  `./hub-runtime.js` literally and calls `createCore(options, …)` with the
  options untouched and one more event sink.
- **core-worker.ts**. Request and message kinds, their cases, and two more sinks
  (`forgot`, `replayTold`) for the worker's `createCore`; the options are still
  `workerData.core`.
- **search.ts**. No loader. The word helpers come from `@deepbuild/record`, a
  reply with no hit says why, and decisions come first.
- **plant.ts**. New plant names in `Plant` and `PLANTS`, and `plantedKeeps`,
  which keeps a value under a named plant. `activePlant`, the `mcp-loads-hub`
  name and the built-in inspector read are unchanged.
- **Scopes outside the locked inputs.** In `createCore` the host and index
  loaders and their path transformations are unchanged. New there: literal lazy
  imports of the command and review check kinds, config-eval, otlp and
  `./wiki-build.js`; stacks through `selectEnvironment`, which reaches an
  installed environment@1 package through the extension host and names no path;
  and #5493's `forge.request`, `reads`, `issues`, `graphql`, `numbers`,
  `telemetryDoctor` and `checks.rulesRead`. No provider loads a path chosen by
  input. In `runMcp` the plant guard, directory, `.js` filter and import are
  unchanged; around them come a capped line reader, protocol revisions read as
  JSON from the contracts package's schema folder, and literal imports of
  `./remote.js`, `./generations.js` and `./codex-settings.js`. In the pi
  adapter's `deepbuild` the constant version import is unchanged; the hook
  spool and acknowledgement timing changed.

Checked on the current tree with the checker's own functions (read-only
diagnostic, not a test): nine computed loaders, the same nine expressions, the
same count per file; no new or missing site; eight scope identities changed,
all reviewed above, and `bin.ts`'s unchanged. Both `extensionSide` callers are
unchanged. Of the four provider and `createCore` calls, Core's two are
unchanged; the worker's changed and the server's moved to `core-link.ts`, both
reviewed above. Core's type-inclusive closure (433 modules, 419 at runtime) does
not reach `hub-runtime.ts`, `core-link.ts`, `core-worker.ts`, `kinds.ts`,
`forge.ts`, `github-source.ts`, `numbers.ts` or `mcp.ts`. Zero unresolved
literal edges. The base table's two arbitrary Core loaders keep their UNSAFE
disposition, and the qualification case still requires the base to fail.

No unreviewed loader input and no boundary violation was found in the locked
inputs.

## Package roles

Classified from the design and each package's README, not from which modules
import them. Every earlier role is kept.

- `briefs`: **extension**. Its README places it in the Extension layer, with no
  hub in it: `node:` built-ins only, imported by the hub's intake. It reads your
  words, files and links into a brief, its checks, page and card, the design's
  One input. That is none of the record, gate enforcement, asks or the adapter
  contract, and the hub's intake that uses it is outer composition
  (`workspaces.intake` in `hub-runtime.ts`).
- `checks-exposure`: **extension**. Its README calls it a `check.kind@1`
  plug-in under #68's rules that may import only `@deepbuild/conformance`,
  `@deepbuild/briefs` and `node:` built-ins. The design's Extensions row puts
  everything beyond the core and the trusted ring outside the core, Composition
  makes `check.kind@1` a hub slot filled through `deep.registerCheck`, and
  Checks for work beyond code describes Exposure as such a check.

Both join `extensionPackages` in `graph.mjs`; nothing else there changed. With
them, `boundary` reads zero unclassified packages and zero forbidden edges on
this tree. The same role sets read ten forbidden edges on main `654f38c25e`:
hub modules on Core's side reaching the forge, telemetry, command-check and
review-check packages, the reach #5493 moves outward. That is a reading for
AC1, not part of this review.

## Outside this lock, noted for the parent

`packages/hub/src/socket-adapters.ts` (main, `8717199621`, #1689), in
`widened()`, loads `<folder>/<agent>.parts.mjs` through
`createRequire(import.meta.url)(…)`, where the folder comes from
`DEEP_HUB_TEST_FACTS`. Only tests set it, but it names an arbitrary module that
then runs in the hub process with no sandbox. The module sits in Core's
type-inclusive closure (`core.ts` → `adapter-facts.ts` → `socket-adapters.ts`).
That is the class of loader the approved disposition calls unsafe inside core.
`graph.mjs` lists only `import(…)` and `require(…)` calls, and the README's
limits exclude aliased loaders, so this loader is in neither table and no check
fails on it. It is not #5493's change and this review does not certify it. It
needs its own follow-up: move the parts loading to outer composition, or teach
the check to see `createRequire` calls.

The other `createRequire` calls load constants (`yaml`, `node:child_process`) or
only resolve a package path, and every new worker has a fixed entry. Worker and
process entries stay outside this check, as its limits say.

## Exact locks updated

Only `current` changed: eight site scopes with their diagnostic lines, nine
input digests and the provider-call list. Each prior value is the identity of
the blob in the table above. Each new value is the checker's identity of the
reviewed file, whose raw SHA-256 is given so a later import can detect drift.

| Lock | Previously reviewed | Reviewed current |
|---|---|---|
| host.ts / Host scope (both sites; lines 1743, 1745 → 1498, 1500) | `ba6705627643…` | `25731089f31757321f1e0d0cebc72135036da33744bbcf6b128615588f4768d8` |
| hub-runtime.ts / createCore scope (both sites; lines 43, 54 → 63, 84) | `629b1f89309d…` | `90e98d121d1af4971ed0587766c9c16ff9458c35b0cd051a7ec0809aa2b26e96` |
| deep.mjs / extensionSide scope (line 87 → 96) | `7daf33f89588…` | `fb429936e25d774416c4d9fd4dd7b8452aa3630bd46946114de1dd716e9be320` |
| runner.mjs / IfStatement scope (line 33) | `a05d48a252f9…` | `b93165d8decacd13e201823de6bec899788b4689723fe88ebea99df72fbefefe` |
| mcp.ts / runMcp scope (line 118 → 275) | `a0a3031f3d2b…` | `5f9a1df0250a0cafb4fe91a947335333150d1c087997a14dd55230041e4912ae` |
| pi/src/index.ts / deepbuild scope (line 398 → 458) | `67466a188ddb…` | `8dc54561463cebd86736011a24dd7daeb6c3fa8bc65c11431fd22b5978100d88` |

| Input | Previously reviewed | Reviewed current | Raw SHA-256 of reviewed file |
|---|---|---|---|
| extension-host/src/host.ts | `53c5a887b123…` | `8f7bab9c7239c75cf273e9c5629ae2a70874b2621aac20a66908a13a321a8dbd` | `471f3cc187eb0dd18682823af16b650e02cf095c73987682c68c870d253b59bb` |
| extension-host/src/digest.ts | `04753795c54a…` | `00a99e373bb466bc12ab12bf7dbb938cfa9d5fba95625e8f0739bc56d8c5b1b1` | `86c7cc7b022e4a7bfe6a3f04f01c933fd51c454a42c506a0f136672b9d6928c8` |
| extension-host/runtime/deep.mjs | `34873cb206cc…` | `43ef5f71ae9393d96353c2fb8f1290751eb285cf852f3e6ff2db4a322c87fdfc` | `61837cfce9ad78f88e78bfec3bbd81b54f7812c142a483453a9c07081b7ca468` |
| extension-host/runtime/runner.mjs | `a2e4ec2e91fe…` | `0f4327f181c05c68bb067a7d52ef807de83780eebf2ba7e82a935e7b7b761c32` | `4dfd085020b8aaeb29d213af1194419a6a4347254aa590f5c3de201d9929eeee` |
| hub/src/plant.ts | `647c34f14409…` | `23d768c450192b91455a80208209a794faa91bdf5a19e7e2418b7b5a955cbff3` | `89bc2d08f367bb6caa1fc10a3a4a6d0e8628fddc75a62368b72688c3889af228` |
| hub/src/core.ts | `72b082a9b6ad…` | `d5f795bc12b1a15266b929a300a62c4f6fb94fe38ea899ff853ddff12e90de19` | `02c7c27b919a8763a074b2e817d09a83bf670001c3d928039ff8cf3807d66a25` |
| hub/src/server.ts | `abeb21c7be1c…` | `7daf3b184b1d5aa0bd2dfec49651ee20a6d3b9262a9f06e283f9e997db8c0bf3` | `f41b6db9c1cf08387ea6f99fb06366c3862f580818080a443e8552ed12cbe667` |
| hub/src/core-worker.ts | `7f6455593a94…` | `8d79a6a6767c4fe68e5d4efe65e3576e1f7ae983d2b3cc800a370425cd0f2810` | `a51b2939636648fe70b1ada2f207b02a056faadc09c2de785266300cdaa2bb4f` |
| hub/src/search.ts | `50880b61da48…` | `343c7f25b1010fe3e043c8cc42e9880a9124bed81ddae5e00cb9d736b2035496` | `2115a53963eb4b1a417eba29566ae4053ea93a9c9684503b8f7fcfd28a60642f` |

The scope files' raw SHA-256: `hub-runtime.ts`
`96944cb86448c1dad5227ee42955cabb8419a988d794aec61fef60185119666b`, `mcp.ts`
`4bfda9eec88a43866c76a0e445cc22584e34e6c84104f02afa957ad2dbd4fdc9`,
`pi/src/index.ts`
`93f68d57134b3231d8e778056f92d524c90aa0fcf8045977a0d3496d30b0311e`,
`core-link.ts`
`65dda913b598be3125d385c4a0617b587dc75c4718f1a309f54e48ec8c006ac6`.

Provider calls: `core.ts:7c5b277b8c21…` and `core.ts:ee88c11d5cc9…` stay;
`core-worker.ts:017570be520d…` becomes
`core-worker.ts:b12e93aa22498ca4f46b904a9e5b916f522a16b3b7bfdd783866c3fadee16edd`;
`server.ts:130dfe5944b1…` is gone and
`core-link.ts:7a16032521f6f756fdb0661ae5f6de1160493f95c9fcfc4867b239d25a314e6b`
takes its place.

`reviewed-loaders.json` went from SHA-256 `8b8534e38c2d…eb8876` to
`9bdd468283e5…a252561d`: 27 changed lines. `format`, `basis`, `baseRevision`,
the whole `base` block, the site count (9), every site's `from`, `expression`,
`expressionDigest`, `scope`, `kind`, `origin`, `boundary`, `proof` and `target`,
the `bin.ts` site and input, and `current.extensionSideCalls` are unchanged.
`graph.mjs` changed in one line, the two role names. `reviewed-loaders.mjs`,
every test, `README.md` and `REVIEWED-LOADERS.md` are untouched.

## Requirement → change → evidence

- Package roles from the design → `briefs` and `checks-exposure` in
  `extensionPackages` → before, `boundary` named both as unclassified; after,
  zero unclassified and zero forbidden edges.
- Computed-loader completeness → the locks above → before, the eleven problems
  listed at the top; after, `reviewProblems` is empty on this tree.
- Wrong sources still rejected → nothing changed → the qualification case in
  `ac3.test.mjs` plants an unreviewed loader file, a changed import expression,
  a `tests/` path escaping to `..`, a core-to-runtime import, a hidden Core
  loader and a concrete extension path in Core's index argument; each must fail
  `completeReview`, as must the base.

## Checks run

Each test ran once, under `node scripts/throttle.mjs test --wait 60 -- …`:

- `node --test --test-reporter=tap tests/acceptance/1687/ac3-redraft/ac3.test.mjs`
- `node --test --test-concurrency=1 --test-reporter=tap tests/acceptance/5493/ac3-review.test.mjs`
  (#5493's blind suite, unedited)

The #1687 file ran 10 tests: 9 pass and 1 fails.
- The five oracle tests pass, as does the qualification case.
- The runtime cycle test passes (`runtime cyclic edges=3/1`).
- The boundary test passes, and so does the completeness test.
- `AC3: no new type-inclusive import cycle against the pinned issue base` fails.
  It reports `type-inclusive cyclic edges=18/42`, with thirty new cyclic edges:
  - `checks-journey`: keys, screens, run.
  - `config-eval`: cases, index, launcher, recording, removal, archive.
  - `evidence`: index, records.
  - `extension-host`: action-schema, host-shared, devices, host-types.
  - `hub`: audit-runs, gate-runner, host-gate, unsilenced, doctor,
    footprint-doctor, wiki-doctor, holds, standing, intake-port,
    workspaces-port.

  The same graph read on main `654f38c25e` gives the same 18/42 and the same
  thirty edges, with none only in this tree and none only on main. The failure
  is main's. It is not caused by #5493's change or by this review, and it was
  not fixed here.

The #5493 suite ran 2 tests, and both pass:
- the role and loader review;
- its twin, in which an unclassified package, a new loader, a changed loader
  input, a changed provider argument and an outer loader pulled into the core
  each fail the review.

Script checks, each run once on the working tree before the commit:
- `node scripts/comment-ratchet.mjs`: PASS, every file at its ceiling. This
  change adds no code comment.
- `node scripts/proof.mjs guard`: PASS. It checked 4 commits and found no
  guarded edit lacking its own approved proposal. It reads commits, so it ran
  again after the commit; that result is in the commit's report, not here.
- `node scripts/public-text.mjs`: FAIL on four studied names, all in open
  issues: #4813, #4443 and #3974 twice. It found none in the change.
- `node scripts/repo-rules.mjs`: all PASS except one BLOCKED. The BLOCKED row
  is `physics-build`, which needs a `deep-physics` binary this worktree never
  built. The secrets scan, which includes the home-folder check, passes.

Diagnostic, read-only, run with the checker's own functions after the edit:
- `reviewProblems` is empty;
- there are zero unclassified packages;
- there are zero forbidden edges.

## Limits

This certifies loader provenance and the two roles for the tree named above and
nothing else: not #5493's behaviour, not AC1 or AC2, not the sandbox on every
platform, not release or full-issue PASS. Any later edit to a locked input or
scope fails the check again and needs its own review. AST identity is a review
lock, not a proof of what arbitrary code does; aliased loaders, `eval`, worker
and process entries stay outside it, as the finding above shows. No build,
remote lane, affected run or preflight was run here; dependencies were
installed with `npm ci` under `scripts/lease`, which found no `deep` and no
built CLI and so ran under the throttle's build grant alone. No signed approval
exists for this change, and none was created.
