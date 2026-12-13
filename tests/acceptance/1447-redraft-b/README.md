# #1447 AC1, drafted blind (redraft b)

Blind acceptance tests for one criterion of windoliver/deepbuild#1447 ("Ask for a picture while a game plays"), written
from the issue, its design sections, the owner's surface brief and the base commit
`850a2d2bf1267211780180b489cc7612e5368b2b` only. No implementation of #1447 existed anywhere this job could read.

## What was read

- `gh issue view 1447 --repo windoliver/deepbuild`: scope, fields, nine criteria, proof.
- `node scripts/design-section.mjs --issue 1447`: Pictures a game asks a model for while it plays; Logic: between-step
  services; Logic: readings; Input track entries; Generation job.
- AGENTS.md (Proof); the owner's surface brief for #1447's redrafts.
- For surfaces and harness only, at the base: `tests/acceptance/1446/jobs/` (README, helpers: the real hub in a temp
  home, meshgen, an images@1 model through `deep.registerModel`, the loopback fixture, `control`),
  `tests/acceptance/533/` and `210/` (README, helpers, programs: deep-logic's pieces, `kind: logic@1` with `params`,
  sources and `reading:<source>`), `tests/acceptance/213/` (`services`, `services_at`, the services region),
  `tests/acceptance/125-redraft-ac17a/` (a timed test judged by `judgeLimit`), `scripts/benchmark.mjs` (`judgeLimit`,
  `fingerprint`, `idleMark`, `idleSince`), `scripts/proof-change.mjs` (`criterionId`), `scripts/lanes-lists.mjs`
  (what `lane.json` holds), `crates/deep-logic/src/services.rs` and `piece.rs` (how `services` and sources are
  declared), `packages/extension-host/src/models.ts` (`concurrent`, the gate, the shared GPU lease).
- Imported read only: `../1446/jobs/helpers.ts` (`openWorld`, `openFixture`, `answerTo`, `pictureFor`, `imageModel`,
  `modelPackage`, `install`, `promptOf`, `none`, `failsNaming`) and `../325/helpers.ts` (`control`).

## The criterion

AC1 `#1447.7ab57628`: "With a fixture that answers after 2 s, a piece at 60 Hz makes every step on time: its p99 step
time stays within 5% of the same piece with no requests. A planted service that waits for the answer fails, naming the
step". The ID is `#1447.` and the first 8 hex of SHA-256 of that text, trimmed and whitespace collapsed, recomputed here.

| File | Test | Kind |
| --- | --- | --- |
| `ac1-steps.test.ts` | `AC1 #1447.7ab57628 every step of the asking piece is on time: each play's slowest step time stays within one step length (1/60 s), so no step waits on an answer` | timed |
| `ac1-steps.test.ts` | `AC1 #1447.7ab57628 the asking piece's p99 step time stays within 5% of the same piece with no requests: each run's p99 over the quiet play's p99` | timed |
| `ac1-planted.test.ts` | `AC1 #1447.7ab57628 the planted live-ask-waits, whose between-step work waits for each ask's answer, fails, naming a step that asked as not on time` | planted twin |

`twins.json` maps `#1447.7ab57628` to `live-ask-waits` (`DEEP_HUB_PLANT`).

## How it runs

One world per file: a real hub (`deep hub run`) in a temp home with `deepbuild/meshgen` installed, as
`1446/jobs/helpers.ts`'s `openWorld` makes it, and the package `test/lantern-painter` registering the images@1 model
`lantern-painter` at a loopback fixture (`openFixture`) that holds every answer 2 s. Each play is one hub control
`live.play {piece, model: "lantern-painter", steps: 600}`, 10 s at 60 Hz.

`ac1-steps.test.ts` plays a warm-up pair, then five pairs, each the piece with no requests and then the asking piece,
with `idleMark()` before and `idleSince()` after each pair and the one-minute load at its start and end. Both tests read
the same plays. Each judges five readings with `judgeLimit` and this machine's `fingerprint()`: FAIL fails; anything
but PASS (off the reference Macs, on battery, a run that left under one core idle, mixed readings) throws
`INCONCLUSIVE:`, which fails the test and is never a pass.

- **Every step on time.** Step k + 1 is due one step length after step k is, so a step is on time when the one before
  it ended its between-step work within one step length. A run's reading is its asking play's largest step `ns` over
  one step length (1/60 s), against 1. On a FAIL the message names every late step.
- **p99 within 5%.** A run's reading is its asking play's p99 step time over its quiet play's, against 1.05. p99 is
  the nearest-rank 99th percentile of the 600 steps' `ns`.
- **Untimed, every play.** `status: "done"`, `steps` 0 to 599 each with `ns` above 0; the quiet play answers no asks;
  the asking play answers asks for requests 1, 61, …, 541 (`1 + i + max_per_step × k` with `max_per_step` 1), each
  `ready` answer's `sha256` the picture the fixture answered for its `prompt`, and request 1 (step 0's) settled
  `ready` within the play, so the fixture's 2 s answers were really in play. A failure here fails the test on any
  machine.

`ac1-planted.test.ts` starts a hub with `DEEP_HUB_PLANT=live-ask-waits`, plays the asking piece once and passes only
when the on-time judge (`lateSteps`, the one whose findings the timed test's FAIL lists) names a step that asked
(0, 60, …, 540) as taking past one step length. A hub that doesn't start with the plant, or a play that isn't done,
fails it. It needs no reference Mac: a step that waits for a 2 s answer is 120 step lengths late on any machine.

```sh
npm ci --ignore-scripts
scripts/lease npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  scripts/lease cargo build --locked -p deep-hook
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 \
  scripts/lease cargo build --locked --release --bin deep-logic
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1447-redraft-b \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1447-redraft-b/tsconfig.json
```

Both cargo builds go to the checkout's own `target/` (the hub finds `deep-logic` and `deep-hook` only there; it runs
the newer of `target/release` and `target/debug`'s `deep-logic`). `lane.json` runs the folder alone: timing.

## Surfaces invented beyond the brief (mine)

- **The piece.** One item `lamp`, `{kind: "logic@1", params: {program, step_rate: 60, reads: ["reading:lantern"],
  writes: {n: {type: "i32"}}, services: {"gen.ask@1": {max_per_step: 1}}, live: {lantern: {...}}}}`, seed 1447, the
  source `lantern: {shape: "asset"}`, and the program and fallback in `assets`.
- **The template.** `lantern`: `a paper lantern glowing over tile {tile}, play <label>`, one slot `tile: {min: 0, max:
  100000}`, size `[256, 256]` (the model row's size), `per_minute` 600, its fallback a 256 × 256 PNG made by 1446's
  `pictureFor`. Each play's label is in the template text, so no play reuses another's stored answers and every ask is
  a call.
- **The program.** WebAssembly bytes written by a small encoder in `helpers.ts` (checked by `WebAssembly.validate`):
  memory of 2 pages (maximum the minimum), `reads_at` 0, `writes_at` 4096, `services_at` 65536, no imports. Each step k
  writes k into `n`; when k mod 60 is 0 it asks one `gen.ask@1` request (count 1; template index 0, 4 zero bytes, slot
  0 the f64 k), else it writes a request count of 0. **The same piece with no requests** is the same piece with the
  program's ask switched off by one constant, so it does the same work, declares the same `live`, `services` and
  source, and asks nothing.
- **The model.** images@1 row from 1446's `imageModel` with `concurrent: 8`, so answers held 2 s don't queue behind
  each other; the fixture holds each answer 2 s from when the call arrives (only after the install, so qualification
  runs at the fixture's normal speed).
- **Readings.** "On time" read as each step's `ns` (the brief's step time) within one step length; p99 as the nearest
  rank; one reading per run as above; INCONCLUSIVE as an Error starting `INCONCLUSIVE:` (as 125-redraft-ac17a does).
- The asks list is read as holding every request the play made, pending ones included (the brief's "null when
  pending").

## Known limits

- Off the reference Macs, on battery or under load, both timed tests read INCONCLUSIVE and fail as such; only the
  untimed checks and the planted twin give a verdict there.
- The step times are the hub's own `ns`, as the brief's contract gives them; the test takes no step time of its own,
  so a hub that reported a wrong `ns` would mislead both timed tests.
