# #1447 AC1, drafted blind (redraft a): every step on time while a picture is 2 s out

Blind tests for windoliver/deepbuild#1447's first criterion, written from the issue, its design sections, the owner's
surface brief and the base commit `850a2d2bf1267211780180b489cc7612e5368b2b` only. No implementation of #1447 existed
anywhere this job could read.

## Criterion

AC1 `#1447.7ab57628`: "With a fixture that answers after 2 s, a piece at 60 Hz makes every step on time: its p99 step
time stays within 5% of the same piece with no requests. A planted service that waits for the answer fails, naming the
step". The ID is `#1447.` and the first 8 hex of SHA-256 of the checkbox's text, trimmed and whitespace collapsed
(`scripts/proof-change.mjs`'s `criterionId`), recomputed from the issue as it reads now.

## What was read

AGENTS.md; the issue's body; `node scripts/design-section.mjs --issue 1447` (Pictures a game asks a model for while it
plays; Logic: between-step services; Logic: readings; Input track entries; Generation job); the owner's surface brief.
For surfaces and harness only: `../1446/jobs/` (README, helpers: the real hub in a temp home with `deepbuild/meshgen`
installed, an images@1 model package, the loopback fixture, `pictureFor`), `../533/` and `../210/` (README, helpers:
deep-logic's pieces, `kind: "logic@1"` with `params`), `../213/` (helpers and programs: `services`, `services_at`, the
services region, the WAT assembler), `../125-redraft-ac17a/` (a timed test judged by `judgeLimit`),
`scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`), `packages/extension-host/src/models.ts`
(the `concurrent` gate and the shared GPU lease) and `packages/hub/src/canvas.ts` (how the hub finds a binary under
`target/`). Helpers are imported read only from `../1446/jobs/helpers.ts`, `../213/helpers.ts` and `../325/helpers.ts`.

## Tests

| File | Test | Base |
| --- | --- | --- |
| `ac1-on-time.test.ts` | `AC1 #1447.7ab57628 with lantern-painter answering after 2 s, every one of 180 steps of a piece asking gen.ask@1 every 10 steps ends within one step length, every ask is listed and the asks reach the model while the piece plays` | fails |
| `ac1-p99.test.ts` | `AC1 #1447.7ab57628 over 600 steps of live.play with lantern-painter answering after 2 s, the p99 step time of the piece asking every 10 steps over the same piece's with no requests stays within 1.05 in five pairs after a warm-up` | fails |
| `ac1-on-time.test.ts` | `AC1 #1447.7ab57628 the planted live-ask-waits, whose step waits for its asks' answers, fails it naming an asking step that took the fixture's 2 s` | fails |

`twins.json` maps `#1447.7ab57628` to `live-ask-waits` (`DEEP_HUB_PLANT`). The twin's test runs the on-time judge, the
one that must find nothing wrong with the real hub, on a hub started with the plant, and passes only when a failure
names a step that asked (a multiple of 10) and took at least 2,000 ms; a hub that can't start with the plant fails it.

The timed test plays, on one hub, a warm-up pair and then five pairs: the piece with no requests, then the same piece
asking, 600 steps each. A pair's reading is the asking play's p99 step time over the quiet play's (nearest rank over the
600 `ns`), judged by `judgeLimit` with limit 1.05, this machine's `fingerprint()`, the one-minute load at each pair's
start and end, and `idleSince` over each pair. FAIL fails; INCONCLUSIVE (off the reference Macs, or a pair that left
under one core idle) throws `INCONCLUSIVE:`, never passing.

## How to run

```sh
npm ci --ignore-scripts
scripts/lease npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  scripts/lease cargo build --locked -p deep-hook
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1447-redraft-a \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Each file builds `cargo build --locked --release --bin deep-logic` into this checkout's own `target/` before its tests
(CARGO_TARGET_DIR set to it, GIT_ variables stripped), since the hub finds deep-logic only there; the hub takes the newer
of `target/release` and `target/debug`, so a newer debug build is the one timed. It runs alone (`lane.json`: timing).

## Surfaces invented beyond the brief (mine)

- **The piece**: one item `lanterns`, `{kind: "logic@1", params: {program, step_rate: 60, reads: ["reading:lantern"],
  writes: {asked: {type: "i32"}}, services: {"gen.ask@1": {max_per_step: 1}}, live: {lantern: {template, slots: {n:
  {min: 0, max: 1000000}}, size: [256, 256], per_minute: 1000, fallback}}}}`, seed 1447, the source `lantern: {shape:
  "asset"}` and its program and fallback in `assets`. The template is "a paper lantern numbered {n} drifting over a
  night canal"; the fallback is a 256 × 256 PNG from #1446's `pictureFor`.
- **The program** (WAT, 2 pages, `reads_at` 0, `writes_at` 4,096, `services_at` 65,536) copies the u32 at its first
  result (65,624) into `asked` each step, and at each step k a multiple of 10 writes a request count of 1 and one
  request, template 0 and slot n = run × 1,000 + k, else a count of 0. The piece "with no requests" is the same program
  with the ask gate's constant 0, so the two do the same work but write a count. Each play has its own run number, so
  no ask is a reuse of an earlier answer and every ask makes a call.
- **The model**: #1446's test package (`served.ts.fixture`) registering `lantern-painter` with #1446's row and
  `concurrent: 16`; the fixture is #1446's, holding every answer 2,000 ms (install's qualification calls too).
- **On time** is read as each step's `ns` under one step length, 1/60 s; "every ask listed" as the reply's `asks`
  prompts equal the prompts of the 18 asks the piece made; "reach the model while the piece plays" as at least one of
  those prompts arriving at the fixture before `live.play` answered.
- Before each quiet play the timed test waits (at most 30 s) until no call is open at the fixture, so the baseline
  isn't played while the last pair's answers come in.

## Known limits

- The on-time bound is one step length per step, read from the hub's own `ns`; a hub that ran steps back to back
  without waiting for the wall clock would pass it, and a machine stalled past 16.7 ms on one step would fail it.
- The ask rate (one every 10 steps) is this draft's choice; p99 over 600 steps lands among the asking steps and the
  steps answers are appended to, which is what makes the ratio say something about requests.
