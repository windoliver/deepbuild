# Acceptance tests for #1910: same bytes across target triples

Written first, blind, by a job that never saw an implementation of #1910; none exists at the base (`762da65bf`). The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding).

## What was read

- Issue #1910: its two criteria and its Proof line. The IDs are computed from the checkbox text.
- `docs/technical-design.md`, Asset job Semantics (the key, the cache, the build, "same bytes" across machines).
- The owner's surface brief for #1910 (the target triple and `DEEP_HUB_TEST_TRIPLE`, `DEEP_TARGET_TRIPLE`, the tool's
  claim, qualification records, the key and the receipt, `deep job export` / `deep job import`, the `bytes_differ`
  notice, the plants), and its clarification: a notice's `key` is the key of the entry it is about as this hub keys
  it, and an exported output's `triple` and `build` are the ones the exporting hub ran it on.
- At the base, for surfaces and conventions only: `packages/hub/src/jobs.ts` (`keyOf`, the cache in `jobs.json`, the
  receipt, the plants `job-key-no-version` / `job-key-params-text`), `packages/hub/src/confirmed-command.ts`
  (`deep job rule`), `packages/hub/src/plant.ts`, `packages/extension-host/src/job-kinds.ts` and `src/jobs.ts`
  (descriptor checks, qualification at install, how a tool is run), `packages/contracts/src/manifest.ts`. The suites
  `1922` (the template: helpers, fixtures, README, BASE-FAILURE) and `3569` (`lane.json`).

## Criteria and files

| AC | ID | File | Tests |
|---|---|---|---|
| AC1 | `#1910.6076d42e` | `ac1-reuse.test.ts` | the rerun on the other triple a hit on the first machine's bytes; a differing output raises `bytes_differ` and isn't swapped in; plants `job-key-keeps-triple`, `job-rerun-swapped` |
| AC2 | `#1910.69308804` | `ac2-qualified.test.ts` | the same-bytes stub one key and a hit; the one-byte and one-triple stubs unqualified, keys differing, misses; plants `job-key-no-triple`, `job-same-bytes-one-triple`, `job-same-bytes-unchecked` |

## Run them

```sh
npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -p deep-hook
NO_COLOR=1 node scripts/throttle.mjs test --wait 180 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1910 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1910/tsconfig.json
```

- **One at a time** (`lane.json`): each test starts two real hubs, which run sandboxed plug-ins and job tools through
  the supervisor.
- **Needs:** `ps`, and a shell that may start the supervisor's sandbox.
- **Safety:** every folder is under `/tmp/dh1910-*`, removed after its file; every hub, `deep` command and `deep mcp`
  runs with `HOME` in its world's temp folder and without the caller's `DEEP_*`, `CLAUDE*`, `CODEX*`, `NODE_OPTIONS`;
  every process this suite starts is stopped by its PID; nothing leaves 127.0.0.1; no model is called.
- **The proof** is written to `$TMPDIR/deep-1910-proof/`, one JSON file per test: every run's outputs by hash, its
  receipt (key, triple, build, same_bytes, cache), the processes it started, each export's `jobs.json`, each import's
  line or result with its notices, and each planted pair's failures.

## The world (`helpers.ts`)

Each test opens a pair of worlds: one hub with `DEEP_HUB_TEST_TRIPLE=arm64-darwin` (macOS arm64) and one with
`DEEP_HUB_TEST_TRIPLE=x64-linux` (Linux x86_64), each with its own temp home, `DEEP_HUB_TEST_CONFIRM` naming a file
holding `confirmed`, and, for a planted pair, `DEEP_HUB_PLANT` on both. Each world has a project folder and a `deep mcp`
in it spoken to as an agent's MCP client (`deep_job`), and its hub's socket as the cli role (`events.read`,
`evidence.read`, `job.import`). Plug-ins go in with `deep install <folder>`; records and outputs move with
`deep job export <folder>` on one hub and `deep job import <folder>` on the other.

**The plug-ins** (copied per use, `*.fixture` renamed, `probe.json` and `tool/mode.mjs` written, digest sealed with the
extension host's `packageDigest`):

| Plug-in | Fixture | Registers |
|---|---|---|
| `test/twin-kind` | `fixtures/kind` | the check `test.twin_ok` and the kind `test.twin`: input `text`, outputs `text` and `note`, fixtures `fx-hello` and `fx-route` that `expect` only `text` |
| `test/twin-same` | `fixtures/stub` + `fixtures/tool` | `twin-same@1.0.0`, mode `same`: writes `note:0` on every triple |
| `test/twin-differ` | the same | `twin-differ@1.0.0`, mode `differ`: writes `note:1` on `x64-linux`, one byte off, in the output no fixture expects, so it installs on both |
| `test/twin-one` | the same | `twin-one@1.0.0`, mode `same`, installed on the linux hub before the mac hub's record for it comes over |
| `test/twin-drift` | the same | `twin-drift@1.0.0`, mode `drift`: same bytes on every fixture (so qualified), but `note:1` on `x64-linux` for the input `drift` alone |

No hub, CLI or extension-host module is imported but the extension host's public entry, for `packageDigest` only.

**The judges** (one per criterion, shared by its test and its planted pairs; each returns its failures, each failure
starting with the part it is about):

- `judgeReuse` (AC1): both hubs install test/twin-kind, twin-same, twin-drift and twin-differ and trade their
  qualification records (linux exports, mac imports, mac exports, linux imports). The mac hub runs twin-same on "abc"
  and exports; the linux hub imports and reruns it (`reuse:`). The linux hub runs twin-drift on "drift", then the mac
  hub runs twin-drift on "drift" and twin-differ on "abc" and exports; the linux hub takes that export through
  `job.import` (`differs on import:`) and runs twin-differ on "abc" itself (`differs in a run:`).
- `judgeQualified` (AC2): both hubs install test/twin-kind, twin-same and twin-differ; the linux hub exports its
  records and the mac hub imports them. The mac hub then installs twin-one, runs all three on "abc" and exports. The
  linux hub installs twin-one and runs it before it imports that export, so its record covers one triple; then it
  imports and reruns twin-same and twin-differ. Failures start with the stub's name (`twin-same:`, `twin-differ:`,
  `twin-one:`).

Every stub claims `qualification: {same_bytes: true, triples: ['arm64-darwin', 'x64-linux']}`. The tool
(`tool/twin.mjs`) reads `DEEP_TARGET_TRIPLE` and exits 3 naming it when it is absent; it writes `text` upper-cased and
`note`.

## Readings

1. Process counts are `process.starting` events from just before a `deep_job` call to 500 ms after its reply.
2. "Reuses the first machine's bytes by hash": the rerun's receipt reads `cache: "hit"`, its outputs' SHA-256s are the
   first machine's, no process starts, and `evidence.read` on the rerun's hub finds each hash. The export holds the
   output's files under `files/<sha256>` and its entry under the receipt's key with the triple and build it ran on.
3. "Raises a notice and is never swapped in", on import: twin-drift run on `drift` on the linux hub first, then on the
   mac hub (the same key, since it is qualified, other `note` bytes); `job.import` of the mac export returns exactly one
   `bytes_differ` notice, `{kind, tool, key, held: {triple: x64-linux, build, outputs}, rerun: {triple: arm64-darwin,
   build, outputs}}`, with the one build twice; the linux rerun is still a hit on its own bytes, and its export holds
   only its own bytes under that key. In a run: twin-differ on `abc` on the linux hub after it imported the mac
   output misses, runs once and its reply carries one `bytes_differ` notice whose `key` is its own receipt's key, held
   the mac output and rerun its own; both entries stay under their own keys.
4. "Same bytes" is the receipt's and list's `same_bytes`; "covered one triple alone" is the list's `triples`. The key
   "keeps the target triple and the tool's build" is read as: the key differs between the two hubs, and the receipt's
   `build` is the tool folder's `packageDigest`.
5. An absent surface fails with `BLOCKED:` in its message: a hub that won't start, a missing `deep job export` /
   `import`, a refused cli method, a tool with no `DEEP_TARGET_TRIPLE`.

## Plants

| Plant | Criterion | Read as failed when |
|---|---|---|
| `job-key-keeps-triple` | AC1 | a `reuse:` failure naming the triple (the rerun misses) |
| `job-rerun-swapped` | AC1 | a `differs on import:` failure naming `bytes_differ` or the swap |
| `job-key-no-triple` | AC2 | a `twin-differ:` or `twin-one:` failure about the key naming the target triple |
| `job-same-bytes-one-triple` | AC2 | a `twin-one:` failure naming `same_bytes` |
| `job-same-bytes-unchecked` | AC2 | a `twin-differ:` failure naming `same_bytes` |
