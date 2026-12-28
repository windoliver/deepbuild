# Blind redraft of #213's criterion 3 (`#213.b4f8dc3a`)

A fresh draft of one criterion of issue #213, written by a job that never saw the implementation, from the issue, the
design and base commit `658b44f04` ("Merge pull request #2499 …", where #213 isn't implemented) with #213's first blind
suite (`tests/acceptance/213/`) put on top of it. The disputed first draft of this criterion
(`tests/acceptance/213/ac3-trap-fuel.test.ts`) and any other redraft were not read. The implementing agent doesn't edit
these files (AGENTS.md, Proof; design: Dogfooding).

The criterion: "A step that writes 257 ray requests with max_per_step 256 traps services, naming physics.cast@1 and 257,
and the item's arrays keep the last good step's; and each answered request adds 4,000 fuel to the next step in the bake".

## What was read

- The issue, live: `gh issue view 213 --repo windoliver/deepbuild` (Scope, Fields, this criterion, its Proof line).
- At the base: `docs/technical-design.md` (The logic module: Logic; Sandbox and budgets; Logic bake and checks;
  Between-step services; Dogfooding) and `docs/canvas-primitives.md` (Logic `logic@1`; Logic: sandbox; Logic:
  checkpoints and bake; Logic: between-step services; Check input: logic kinds), and AGENTS.md.
- The first suite, for the surfaces it defines: `tests/acceptance/213/README.md`, `helpers.ts`, `fixtures.ts`,
  `programs.ts`. #548's suite for deep_query's logic read: `tests/acceptance/548/README.md` and
  `ac4-query-arrays.test.ts`. At the base, read only for those surfaces: `crates/deep-show/src/main.rs` (how a call's
  `at` is parsed), `query.rs` and `logic.rs` (deep_query's logic read), `picks.rs` (the `logic` replay),
  `crates/deep-logic/src/world.rs` (a trap record's fields and the fuel record).
- The design's current text, given with the task and not yet in the base's docs, in Check input: logic kinds: a trap in
  any run reports the item, the step and time, the trap's kind, the function and offset and the input entries that step
  read, so deep_show can replay to that step; deep_show's logic replay runs steps 0 through the first trap's step and
  none after, so the step that trapped is its last record; the bake goes on past the trap, the trapped item's arrays
  held at its last good step's values, and the arrays at a step after a trap are read from the bake through deep_query's
  logic read (#548's `{call: "deep_query", what: "logic", items, steps}`), never from the replay.

## Run it

```sh
npm ci                          # once, if node_modules is missing
CARGO_TARGET_DIR=$PWD/target PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs build --wait 120 -- sh scripts/lease cargo build --locked -p deep-show --bin deep-show
CARGO_TARGET_DIR=$PWD/target PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 120 -- sh scripts/lease \
  npx vitest run --root tests/acceptance/213-redraft-ac3b --testTimeout=600000 --no-file-parallelism
npx tsc -p tests/acceptance/213-redraft-ac3b/tsconfig.json
```

The file builds `deep-show` once in `beforeAll` through the first suite's `useBuilds(['show'])` (`cargo build --locked
-p deep-show --bin deep-show`, honoring `CARGO_TARGET_DIR`), and assembles its programs with #544's assembler through
the first suite's `assemble`. `lane.json` runs it alone.

## The surfaces used

- `deep-show run`, one scenario per run, through the first suite's `scenario`, `runShow`, `showCall` and `presented`.
- The first suite's static range (`rangeScene`: world `range`, a static wall whose face is at x = 10 m and a post off the
  ray), its `castParams` (`services: {"physics.cast@1": {max_per_step}}`), its handle probe (`probeHandles`: the
  `logic` reply's `handles`, the u32 a request's `world` takes), and its programs `flood` (k into `n` every step, a
  request count of 257 at step 20) and `meter` (the same work every step, k mod 4 ray requests at step k, from the origin
  along +x in the range's world).
- #548's deep_query logic read, sent with this suite's session and no `at` (the first suite's scenarios run with no
  clock, where the base reads a number `at` as an arrival on one): `{"call": "deep_query", "session", "doc", "what":
  "logic", "items": [<logic ID>], "steps": [k]}`, read as `logic.<ID>.steps[i].{step, arrays, fuel}` and
  `logic.<ID>.trap`, the item's `logic.trap` in the bake.
- The trap's fields: `item`, `step`, `kind`, and the services trap kind's `service` and `count` (Fields: `services
  {service, count}`).

## Tests

| Test | What it asserts | Fails on |
|---|---|---|
| `#213.b4f8dc3a a step writing 257 ray requests with max_per_step 256 traps services naming physics.cast@1 and 257, and the bake holds the last good step's arrays at and after it` | `flood` with max_per_step 256 in the static range is presented; deep_query's logic read of its bake gives the trap `{item: flood, step: 20, kind: services, service: physics.cast@1, count: 257}` and `flood.n` `[19]` at steps 19, 20, 21 and 60 | no trap or a clamp, another kind, service or count, the trapping step's writes kept (20), an item that runs on (21, 60) or arrays reset |
| `#213.b4f8dc3a each answered physics.cast@1 request adds 4,000 fuel to the next step in the bake` | `meter` with max_per_step 4, its world handle from the probe: deep_query's logic read of steps 0 to 40 gives each step's bake fuel, and step k's less step 0's is 4,000 × ((k − 1) mod 4) for k = 1 … 40 | no charge, a charge to the asking step, another amount per request |

## Readings where the criterion leaves a choice

- **Where the arrays and the trap are read.** Under the design's current text the replay stops at the trapping step, so
  the arrays at steps after the trap, and the fuel "in the bake", are read through deep_query's logic read, which reads
  the bake; the trap is read there too, the bake's `logic.trap`, so both clauses need one surface.
- **"The last good step's" arrays** are step 19's: the trapping step's writes are dropped, as a trap freezes the item
  with its arrays at their last values; step 19 itself is asked so the held value is shown to be the item's own.
- **"Each answered request adds 4,000 fuel to the next step"**: step k's own work is the same at every step, so the
  difference from step 0, which follows no step, is the service's charge alone; step k − 1 asked (k − 1) mod 4 rays,
  each answered (a miss is answered with no hits).

`BASE-FAILURE.txt` records the base run: both tests fail at an assertion, the flood's at `presented` (the base refuses `services`) and the meter's at the handle probe (no `handles`), none BLOCKED or INCONCLUSIVE.
