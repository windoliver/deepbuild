# Acceptance tests for #4579: windowed evidence scrub, its memory, an event-count hub soak, and HostMemoryAndSoakBounds

These were written first and blind. The job saw only issue #4579, the design and base commit `7bce7b840`, and no
implementation existed. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a
blind redraft of this job (design: Dogfooding).

## What was read

- Issue #4579 as of December 3, 2026: the section "Re-scoped 2026-12-02, owner-approved", its Scope, its five
  acceptance criteria and Proof. The findings above it were read as context only. Its one comment
  (issuecomment-7369413839), the readings on main and the proposed re-scope, was read as context. No expected value
  comes from it.
- The design: `node scripts/design-section.mjs --issue 4579 --all` (Numbers), `docs/technical-design.md` Lease, and
  AGENTS.md and GLOSSARY.md.
- The base, read for surfaces and never for expected values: `benchmarks/evidence.mjs`, `benchmarks/hub-soak.mjs`,
  `packages/evidence/src/index.ts` (`openEvidenceStore`, `connect`, `text`, `read`), `scrubbing.ts` (`scrubText`),
  `scrub.ts` (`Run`, `scrubPrefix`, `scrubReach`), `packages/evidence/package.json`, `packages/hub/src/plant.ts`
  (`plantOf`), `formal/tla-perf/` (its README, TLC-RUN.txt and `<Model>.<plant>.cfg` naming),
  `scripts/proof-change.mjs` (`criterionId`), `scripts/proof-runs.mjs` (`twinOverlay`), `scripts/lanes-lists.mjs` and
  `scripts/lanes.mjs` (lane.json). For format: `tests/acceptance/4471`, `4467`, `4430`, `4428`, `41/soak` and
  `3537/evidence.test.mjs`.

## Run them

```sh
npm ci
npm run build --workspaces
cargo build --locked -p deep-hook
JAVA=<a java 11+> TLA2TOOLS=<path to tla2tools.jar> node node_modules/vitest/vitest.mjs run tests/acceptance/4579
node node_modules/typescript/bin/tsc -p tests/acceptance/4579/tsconfig.json
```

Run from the checkout's root with the repo's Node (24.22). `lane.json` runs the folder alone: `memory.test.ts` is
timed (ten to twenty `/usr/bin/time -l` runs of the benchmark), and `soak.test.ts` is slow (two hubs, 100,000 hook
events each, run side by side, each bounded at 90 minutes). Without `JAVA` and `TLA2TOOLS`, `model.test.ts` throws
`BLOCKED:`. Off macOS, `memory.test.ts` throws `BLOCKED:`. Neither passes in that case.

## Criteria and tests

| Criterion | Test | At base |
| --- | --- | --- |
| 1 `#4579.0bc879cc` | `evidence-bench.test.ts`: `redact-8mb` has its 8 MB input in a file before the store opens, feeds the text sink that file in 64 KiB chunks, and stores bytes identical to `scrubText` of the whole input with the same `run` | Fails: no 8 MB file exists when the store opens |
| 2 `#4579.21915877` | `memory.test.ts`: the median of 5 peak memory footprints of `redact-8mb` is at most 16 MiB above the median of 5 of `redact-8mb-baseline` | Fails: there is no task `redact-8mb-baseline` |
| 2 `#4579.21915877` | `memory.test.ts`: a planted store whose `text()` sink holds the whole input and scrubs it at `close()` reads more than 16 MiB above the baseline on the same check | Fails: same reason |
| 3 `#4579.bd24f0d1` | `window.test.ts`: the store's `text()` sink stores the same bytes and SHA-256 as `scrubText` of the whole input for every cut into writes | Passes, see below |
| 3 `#4579.bd24f0d1` | `window.test.ts`: a planted sink that scrubs each 256 KiB window alone, with no carry, fails the same property | Passes: the property catches the wrong sink |
| 4 `#4579.e133b830` | `soak.test.ts`: `--sessions 30 --events 100000` prints a JSON line whose end `rssBytes` is less than 5% above the reading at 20,000 events, `verdict` `PASS` | Fails: base ignores `--events` and runs its 8-hour default; no verdict within the bound |
| 4 `#4579.e133b830` | `soak.test.ts`: with `DEEP_HUB_PLANT=keeps-every-hook` the same run's `verdict` is `FAIL` | Fails: the hub refuses the plant name, verdict `BLOCKED` |
| 5 `#4579.37d2f9df` | `model.test.ts`: TLC on `HostMemoryAndSoakBounds.tla` with `HostMemoryAndSoakBounds.cfg` finds 0 violations of the three invariants | Fails: the `.tla` does not exist |
| 5 `#4579.37d2f9df` | `model.test.ts`: each planted `.cfg` violates its invariant | Fails: the `.cfg` files do not exist |

## Surfaces these tests depend on beyond the issue's words

- **Criterion 1.** `route-store.mjs` is loaded through `NODE_OPTIONS=--import=...`. It sends the benchmark's import
  of `packages/evidence/dist/index.js` (as `benchmarks/evidence.mjs` imports it today, by that path or by
  `@deepbuild/evidence`) to `observed-store.mjs`. That file wraps the real store and records three things to a report
  file: the files of 8,000,000 bytes or more under `os.tmpdir()` when the store opens, each `write`'s size, and the
  stored bytes' hash next to `scrubText` of all bytes written with the same `run`. The test gives the benchmark a fresh
  `TMPDIR`, so **the benchmark must write its input file under `os.tmpdir()`**, which is where it already makes its
  store's root. "Builds its input before the store opens" is read as: a file whose bytes equal the whole sink input
  exists when `openEvidenceStore` is called. "64 KiB chunks" is read as: every write but the last is 65,536 bytes.
- **Criterion 2.** Task names `redact-8mb` and `redact-8mb-baseline`, run as `node benchmarks/evidence.mjs <task>`
  under `/usr/bin/time -l`, with the `peak memory footprint` line read. 16 MB is read as **16 MiB (16,777,216
  bytes)**. The planted store is `whole-buffer-store.mjs`, routed in the same way. Its `text()` keeps every chunk and
  puts `scrubText` of the whole input at `close()`, which is the base's program. Both sides of the planted check load
  it, and the baseline closes no sink.
- **Criterion 3.** `openEvidenceStore` and `scrubText` from `@deepbuild/evidence`, then `connect(...).text({ run })`,
  `write`, `close`, `evidence.sha256` and `store.read`. Inputs are a held value of 16 to 32 characters (with `+/=@:&?%`,
  so its base64, base64url and URL forms differ from raw) and an env `API_TOKEN`. They are placed 4 KiB before to
  512 B after each 256 KiB boundary up to the third, alongside a 26-line PEM private key, a multi-line JSON
  `password` field and an inline JSON `client_secret`, padded with build-log filler lines. Writes are cut at 0 to 6 or
  40 to 200 random points. 30 runs, seed `0x4579`.
- **Criterion 4.** `node benchmarks/hub-soak.mjs --sessions 30 --events 100000 --root <dir>`. The last stdout JSON
  line holding `verdict` is the report. **The reading at 20,000 events is read from `baseline.rssBytes` and the end
  reading from `last.rssBytes`**, the fields today's soak prints for its early and last readings. The issue names only
  `rssBytes` and `verdict`, so this mapping is this job's reading. `DEEP_HUB_PLANT=keeps-every-hook` is passed to the
  hub as the soak already passes `DEEP_HUB_PLANT`. That means `keeps-every-hook` must be a plant name `plantOf`
  accepts.
- **Criterion 5.** The issue's `whole-buffer.cfg`, `no-carry.cfg` and `unbounded-map.cfg` are read as
  `formal/tla-perf/HostMemoryAndSoakBounds.whole-buffer.cfg`, `.no-carry.cfg` and `.unbounded-map.cfg`, which is
  that folder's `<Model>.<plant>.cfg` naming. Each must name its invariant, and TLC must print
  `Invariant <name> is violated`: whole-buffer → `BoundedScrubWindow`, no-carry → `WindowedScrubEqualsWhole`,
  unbounded-map → `BoundedSoakMaps`.

## Criterion 3: passes at base

The base `text()` sink keeps the whole input and scrubs it once at `close()`. That is `scrubText` of the whole input
by construction, so the property holds for every cut. The test was not weakened. It is the guard the windowed sink
must keep passing. The second test is its planted twin, kept in the file: a sink that scrubs each 256 KiB window
alone, with no carry across windows. The property finds a counterexample there at base. A windowed implementation
whose carry is wrong fails the first test the same way.

## Planted twins

No `twins.json` is given. Each criterion's planted wrong program is reached without a file overlay:

- 2: `whole-buffer-store.mjs`, routed into the benchmark. An overlay of `packages/evidence/src/index.ts` would need
  the implementation's exact lines, which a blind job can't write.
- 3: the no-carry sink inside `window.test.ts`.
- 4: `DEEP_HUB_PLANT=keeps-every-hook`. The implementer writes this plant in the hub.
- 5: the three planted `.cfg` files. The implementer writes these.

The implementer may add a source-overlay twin for criterion 3, such as a windowed sink that drops its carry. It should
fail `window.test.ts`'s first test.

## Not asserted, and limits

- Criterion 1 checks that the input file exists when the store opens. It does not check how much memory building
  that file costs. Criterion 2 measures that.
- Criterion 2 is a timing and memory budget. It counts only on a reference Mac, so under load its reading is best
  effort (AGENTS.md, Delivery).
- Criterion 4's soak is real: two hubs run 100,000 events each through `deep-hook`'s protocol. How long it takes
  depends on load, and the 90-minute bound per run is this job's choice. A run that hits it prints no verdict and
  fails. It is never a pass.

## Readings

See `BASE-FAILURE.txt`: one run at base, 1-minute load 25.
