# Blind redraft for #3978 criterion 2 (`#3978.6dbf5b22`)

The owner edited criterion 2 of issue #3978. Its text now, word for word:

> On a reference Mac, the 4,000-active-body fixture steps at p95 under 5.0 ms on 4 threads and at most 0.45x its
> 1-thread wall time (under load recorded as a reading).

Its id, `#3978.6dbf5b22`, is the first 8 hex of the SHA-256 of that text, trimmed and whitespace-collapsed, as
`scripts/proof-change.mjs`'s `criterionId` computes it (checked by hand). This folder replaces the first draft's
criterion 2 test (`tests/acceptance/3978/ac2-step-time.test.ts`, written for the old text's 2.0 ms) with one test at the
issue's values: p95 under 5.0 ms on 4 threads and a 4-thread to 1-thread wall time ratio of at most 0.45. Written
blind, by a job that never saw an implementation, a pull request, an issue comment or any branch but its own.

## What was read

- The issue body with `gh issue view 3978 --repo windoliver/deepbuild --json body -q .body` (no comments); AGENTS.md;
  the issue's design sections (`node scripts/design-section.mjs --issue 3978` answers BLOCKED because the issue is
  not open, so each was printed by anchor: `docs/canvas-primitives.md#physics-behavior-kit` and
  `docs/technical-design.md#the-physics-module`). Neither names a timing surface.
- The first draft at the base `bbf5a2052` (base `e6669b4ff` plus that suite): `tests/acceptance/3978/` README,
  `helpers.ts`, `ac2-step-time.test.ts`, `lane.json`, `tsconfig.json`.
- At the base, only for what the copied helpers use: `tests/acceptance/1918/helpers.ts`'s and `2009/helpers.ts`'s
  exports (`REPO`, `TARGET`, `TIMEOUT`, `cargoError`, `world`, `box`, `sphere`), `scripts/benchmark.mjs`'s `references`,
  `fingerprint`, `idleMark` and `idleSince`, and `scripts/proof-change.mjs`'s `criterionId`.

## The surface under test

The same as the first draft's, so the two drafts agree; `helpers.ts` copies what this test needs from it.

- **The fixture**: the first draft's 10,000-body world (`fourThousandActive()` here, its `tenThousand()` there): 40
  brick walls of 99 bricks and a bouncing ball each, `sleep: false`, so 4,000 active bodies in 40 disjoint islands, and
  6,000 crates that fall asleep; 120 Hz, seed 3978, `parallel_islands: true`, 600 steps.
- **`time`'s call** gains `threads`: `{"call": "time", "world", "steps": 600, "threads": n}` steps that run's islands
  on n worker threads; its reply (the base's `ok`, `target`, `ms` — one a step —, `solver_ms`, `top`) gains
  `threads`, the count it stepped on.
- **The reading**: a release `deep-physics`, one warm-up `time` on 4 threads, then one on 1 thread and one on 4. p95 is
  the 4-thread run's `ms` sorted, entry ⌈0.95 × 600⌉; wall time is a run's Σ`ms`; the ratio is 4-thread wall ÷
  1-thread wall.
- **Reference and load**: off a reference Mac (`scripts/benchmark.mjs`'s `references`, on mains power, Low Power Mode
  off, thermal state nominal), or loaded — a timed run that left under one core idle, or a 1-minute load at a run's
  start above the core count less 4 — the test throws `INCONCLUSIVE` with the reading in its message, never PASS.

## What the base does that the test doesn't credit

At the base a world steps all its islands in one step on one thread. `physics.world@1` has no `parallel_islands`, so
the fixture, which writes it, is refused with `unknown_field`; `time` takes no `threads` and answers none. The base's
`time` would answer `ok: false` for this world, and even a reply with `ok: true` and no `threads` fails the test; a
1-thread `ms` series is no reading of 4 threads.

## Run it

```sh
npm ci                          # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=target \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/3978-redraft-6dbf5b22 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
npx tsc -p tests/acceptance/3978-redraft-6dbf5b22/tsconfig.json
```

`step-time.test.ts` builds `cargo build --release --locked -p deep-physics-rapier --bin deep-physics`, copies the binary
to a temporary folder deleted after the file, and has a 60-minute limit. `lane.json` runs the folder alone: it uses up to
4 worker threads and is timed.

No planted twin: a timing criterion has none. The base's failing run is in `BASE-FAILURE.txt`.
