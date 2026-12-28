# #547, criterion `#547.636c1d36` (AC4), redrafted blind for #5376

The criterion: "A recorded 72,000-step, 300-unit match at 30 Hz lands each of 20 seeded seeks within 2 s on the
reference Mac with keyframes under a 512 MiB cache budget; and a planted ring held to 64 MiB misses 2 s, naming the
seek."

ADR 0095 (#5335) charges a scalar float instruction 6, 7, 11 or 15 fuel units and ADR 0096 (#5367) an integer multiply
2, a divide 7, a remainder 12 and a conversion 7. The first draft's match was sized for one unit an instruction, traps
fuel on these units and was retired (#5376). This draft keeps the match's named size as written, 72,000 steps, 300
units, 30 Hz and 20 seeded seeks, and chooses a step whose fuel fits these units with room under its `budget.fuel`.

## What I read

- Issue #5376's body and issue #547's body, nothing else of #547.
- `docs/canvas-primitives.md`: Logic `logic@1`, Logic: sandbox, Logic: checkpoints and bake. `docs/technical-design.md`:
  Logic bake and checks, How we know version 0 works (the reference Macs, the five-run timing rule), Dogfooding.
  `docs/adr/0094`, `0095` and `0096`. `AGENTS.md`, `GLOSSARY.md`.
- Sources, to learn the surface: `crates/deep-logic` (`src/main.rs`, `src/lib.rs` `open`, `step` and `seek`,
  `src/keyframes.rs`, `src/planted.rs`, `src/world.rs` and `src/world/world_impl.rs` for the ring, its thinning and
  `seek_keyframe`, `src/piece.rs` and `src/piece/checks.rs` for `budget`, `checkpoint`, `step_rate` and `assets`,
  `src/track.rs` for track entries, `src/bake.rs` for step records), `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`,
  `idleSince`, `fingerprint`, `references`), `scripts/proof-runs.mjs` (`twinOverlay`), `scripts/twins-lint.mjs`,
  `scripts/alone-lint.mjs`, `scripts/wait-ratchet.mjs`, `scripts/proof-binaries.mjs`, `scripts/throttle.mjs`.
- For conventions only: `tests/acceptance/534-redraft-4688`, `980-redraft-4688`, `205-redraft-4688`, `2888`, `532`,
  `545` and `3530`'s twin. Nothing here is imported from another suite. Nothing under `tests/acceptance/547/` or
  `tests/acceptance/547-*/` was opened.

## How to run

From the checkout root, with Node 24 or later and rustup's cargo:

```sh
scripts/lease cargo build --locked --release -p deep-logic --bin deep-logic
NODE_OPTIONS=--conditions=development node scripts/throttle.mjs test --wait 120 -- \
  npx vitest run tests/acceptance/547-redraft-5376/ac4-keyframes.test.ts --configLoader runner --testTimeout=600000 --silent=false
NODE_OPTIONS=--conditions=development node scripts/throttle.mjs timed --wait 120 -- \
  npx vitest run tests/acceptance/547-redraft-5376/ac4-seek-time.test.ts --configLoader runner --testTimeout=600000 --silent=false
```

`--configLoader runner` and the `development` condition let vitest load its config in a checkout whose workspace
packages have no `dist`. `--silent=false` prints the readings a passing run takes: the step fuel, the cache's bytes,
and each seek's restored step, re-run steps and time.

Each file runs `cargo build --locked --release -p deep-logic --bin deep-logic` itself (honouring `CARGO_TARGET_DIR`),
which the first line makes a no-op, then plays the whole match once in one long-lived `deep-logic` process. Each file
writes about 480 MiB of keyframes to a temporary cache folder it deletes. `lane.json` keeps the folder alone, the
timed file under a timed grant.

## The surface

`deep-logic`, the release binary, over its JSON lines, one call a line and one reply a line:

- `check` of the piece gives the item's layout, where the program's read and write entries sit.
- `open` with the piece, the recorded track and `cache: {dir, budget: 536870912}` starts the session whose replay
  keeps a keyframe every 10 s of play in that folder.
- `step` with `to` plays the match straight, in chunks of at most 6,000 steps and stopping at each seek's step to read
  the full-state hash (`deep_hash`) a straight run has there. Each reply's step records give each step's `fuel` and
  whether the item failed.
- `seek` with `to` restores the nearest checkpoint or keyframe at or before the state after step `to` and steps on to
  it. Its reply names the step it restored (`from`) and the full-state hash where it landed. A seek re-runs
  `to + 1 − from` steps. Its time is the call's wall time, from the line written to the reply read.

## The match

One `logic@1` item, `match`, at `step_rate: 30`, run for 72,000 steps (40 minutes of play). The program is
WebAssembly this suite encodes itself (`match.ts`):

- 300 units, two sides of 150 in ten squads of 15, kept in memory: position in quarter cells, hit points, side, squad
  and a cooldown. A step runs two ticks. Each tick every unit scans the 150 units of the other side for the nearest
  living enemy and the 150 of its own side for allies too close beside it; a unit within reach of an enemy hits it
  when its cooldown allows, a hit drawn from a seeded xorshift; any other unit moves toward an enemy in sight or its
  squad's rally point, at a speed the terrain under it sets, pushed apart from close allies. A unit at 0 hit points
  waits 3 s of play and comes back at its side's base, so all 300 units stay in play to the end.
- The map is a data asset, a 4,096 × 3,824 grid of terrain costs 1 to 4, copied into memory from `assets_at`. With the
  page that holds the regions and the units, memory is 15 MiB (`budget.memory: 15`). Only that first page is written
  after the start, so a keyframe between whole ones holds one 64 KiB page.
- The recorded track holds both players' orders on the slider control `orders`: every 2 to 8 s each player sends one
  squad to a cell, `value = squad + 10 × (row × 4,096 + column)`, entries from players 1 and 2.
- It writes `hp` (i32 × 300) and `standing` (i32 × 2), each side's units standing.
- `budget: {fuel: 9,000,000, memory: 15}` and `checkpoint: {every: 60, budget: 67108864}`, the ring held to 64 MiB.

The step fuel, read from the step records of the base run on 2f4303fcdd (`RUNS.txt`), at ADR 0095's and ADR 0096's
units: least 7,018,327, mean 7,056,940, most 7,298,722 fuel units a step over all 72,000 steps, against
`budget.fuel: 9,000,000`, about 23% above the most step and under the 10,000,000 cap. No step trapped. After the match
the cache held 501,350,400 bytes (about 478 MiB) of keyframes, and the 20 seeks re-ran between 7 and 297 steps each,
every one from a keyframe on a 300-step mark.

Why this much work a step. The criterion has two sides: the seeks from kept keyframes land within 2 s, and the
planted ring misses 2 s. A keyframe seek re-runs at most 300 steps; a seek from the ring held to 64 MiB re-runs up to
about 14,500 here. A first fixture with one tick and squad-wide separation, about 2,000,000 fuel a step, re-ran steps
at about 0.1 ms each, so the twin's slowest seek landed in 1.74 s and did not miss 2 s (`RUNS.txt`). Two ticks and
side-wide separation make a re-run step about 0.27 ms, the twin's slowest seek about 3.9 s, and a keyframe seek still
under 0.1 s.

## What the tests assert

`ac4-keyframes.test.ts`, untimed: the match runs all 72,000 steps without a trap; after it the cache folder holds no
more than 536,870,912 bytes; each of the 20 seeks, at steps drawn by a seeded generator (seed 547,636) over the
match, is answered, restores a step at most 300 steps (10 s of play) before the state it seeks, and lands on the
full-state hash the straight run had at that step. A failure names each seek with the step it restored, the steps it
re-ran and its time.

`ac4-seek-time.test.ts`, timed: after a warm-up pass, five passes of the same 20 seeks. A pass's reading is its
slowest seek. `judgeLimit` gets the five readings against 2,000 ms, the machine's `fingerprint()`, each pass's idle
cores (`idleMark()` before, `idleSince()` after) and its one-minute load, which decides nothing. PASS passes; FAIL
fails, naming each seek past 2 s with the step it restored and the steps it re-ran; INCONCLUSIVE, off the reference
Macs or with under one core idle over a pass, skips with the judge's reason and is not a pass.

## The planted twin

`twins/keyframes-held-in-ring/lines.json` turns on the product's own planted switch, `keyframes_held_in_ring`, in
`crates/deep-logic/src/main.rs`: `open` then keeps no cache, and the keyframes are held in the item's checkpoint ring,
held to 64 MiB. Whole checkpoints of a 15 MiB memory leave that ring room for few: after the match it holds steps 0,
15,360, 30,720, 46,080 and 61,440, and the 20 seeks re-run 2,437 to 14,554 steps each. Both files fail on it, each
naming the seek: `ac4-keyframes.test.ts` lists all 20 seeks with the step each restored, and `ac4-seek-time.test.ts`
reads FAIL with every pass's slowest seek past 2 s (`RUNS.txt`).
