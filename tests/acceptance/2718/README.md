# Acceptance tests for #2718: each step resets a body's user torque with its forces

Written first, blind, from issue #2718 as saved for the job on November 29, 2026 (its opening paragraph, Scope, one
acceptance criterion, epic #310 and "Found in #251"), the design's physics sections and base commit `4743e9592`
("Merge pull request #3851 …"), by a job that never saw an implementation, a diff of one, or any other worktree,
branch, stash or pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding). Lean: one test, the criterion's one run.

## Files

| File | Criterion | Tests |
|---|---|---|
| `ac1-grab-torque.test.ts` | `#2718.0bbaa7fa`: a 1 kg box grabbed 0.4 m off its centre and pulled toward a fixed point turns at the rate the grab's spring gives over 2 s, and a planted wrapper that resets only forces turns it faster every step, failing and naming the body | 1 |
| `helpers.ts` | the world, its track, the reference turn rate and the judge, over `../191/helpers.ts` and `../2098/helpers.ts` (imported read only) | |
| `tsconfig.json` | the type-check, as #2098's | |
| `BASE-FAILURE.txt` | the file run once at the base | |

No `twins.json` and no `lane.json`. The planted wrapper the criterion names, one that resets only forces each step,
is the base itself (the issue: `Rapier::push` resets forces, never torques), and the test fails there at its
assertion, naming the body and each step it misses (`BASE-FAILURE.txt`); so the before lane needs no twin to see it
fail. A twin laid over the change that resets only forces runs the same test unchanged and fails it the same way. The
suite reads one release build and times nothing, as #2098's, which runs in the shared lane with no `lane.json`.

## What was read

- The issue as saved for the job, and its criterion's line for the ID, worked as `scripts/proof-change.mjs`'s
  `criterionId` works it (the first 8 hex digits of the SHA-256 of its text, trimmed, white space collapsed) and found
  equal to the tag the test carries.
- `docs/technical-design.md`: The physics module (World; Joint and force; Input, occurrence, output); Physics in the
  canvas core. `docs/canvas-primitives.md`: Units and axes ("Every spring … a grab … is a frequency in hertz with a
  damping ratio"); Input track entries (`grab {point: local m, pick_radius, hz = 2, damping_ratio = 0.6, max_accel:
  m/s² = 140}`, `move {to}`, "A grab is a spring force the wrapper adds each step, not a joint", entries ordered by
  kind and target on a step). AGENTS.md.
- At the base, for surfaces only: the suites `2098/` (README, `helpers.ts`, ac3, `BASE-FAILURE.txt`, `twins.json`),
  `2371/` (README, `helpers.ts`, ac3), `251/` (`twins.json`), `522/` (`helpers.ts`'s track entries and declared
  inputs) and `191/` (`helpers.ts`); `crates/deep-physics-rapier` (`inputs.rs`'s grab, move and `pull`, `lib.rs`'s
  `step`, `spring` and body masses, `runner.rs`'s `read` and track); `crates/deep-canvas-physics/src/doc/inputs.rs`
  (the grab's fields and defaults); `scripts/proof-change.mjs`, `scripts/proof-runs.mjs` (twins), `scripts/twins-lint.mjs`.
  None gave an expected value.

## Run it

```sh
npm ci                          # once, if node_modules is missing
CARGO_INCREMENTAL=0 sh scripts/lease cargo build --locked --release -p deep-physics-rapier --bin deep-physics
NO_COLOR=1 CARGO_INCREMENTAL=0 node node_modules/vitest/vitest.mjs run --root tests/acceptance/2718 \
  --no-file-parallelism --testTimeout=3600000 --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/2718/tsconfig.json     # type-check
```

The file reads #191's `release` build, `cargo build --locked --release -p deep-physics-rapier --bin deep-physics`,
made once and copied out of the target folder; the suite's own cargo call finds it made. Node built-ins and vitest
only, no network. No process is started but `cargo` and `deep-physics`, each waited for. A process that can't be run
fails with `BLOCKED:`, one that doesn't finish with `INCONCLUSIVE:`; nothing unrun passes. No function in
`helpers.ts` asserts: what the program answers and what the judge finds wrong with it both come back as text, so the
test's failing assertion is in its own file. Nothing there stands in for the backend or the grab: every body state it
reads is the program's own.

## The surface under test

`deep-physics`, as #191, #522 and #2098 left it: one JSON object per stdin line, one reply each. The test sends one
`bake` call, `{call: "bake", world, steps: 240, read: ["box"], track}`, and reads `bodies.box`, the box's state as
built and after each step, its `angular` in deg/s (the base's, as #2098 reads it). Nothing here is new surface: the
world document, the declared inputs, the track entries and the reply are the base's.

### The world

A 3D world on #191's defaults (120 Hz, 4 substeps, rapier3d `=0.36.1`), `gravity: [0, 0, 0]`:

- `box`: a dynamic body, one `box {half: [0.5, 0.5, 0.5]}` (a 1 m cube), `mass: 1`, at the origin, unturned, at
  rest, `sleep: false`. Its inertia is its shape's at that mass: m × (b² + c²) ÷ 3 = 1/6 kg·m² about each axis
  through its centre, as #2098's suite reads a cube's.
- Its inputs: `hold`, a `grab` of `box` with `point: [0.4, 0, 0]` (0.4 m off its centre, in its own frame) and the
  design's spring defaults written out, `hz: 2`, `damping_ratio: 0.6`, `max_accel: 140`; `pull`, a `move` of `box`.
- The track: `grab` of `box` with `point: [0.4, 0, 0]` and `move` of `box` with `to: [0.4, 0.5, 0]`, both stamped
  step 0, so both apply at the start of the first step, grab before move by kind. The grab takes hold where the
  point is, (0.4, 0, 0) in the world, and the move gives it the fixed point 0.5 m along +y from there. The pull is
  across the 0.4 m lever, so the box turns about +z, and it stays held for the 2 s (240 steps).

## The expected rate

"The rate the grab's spring gives" is worked here, step by step, from the design's grab: a spring force the wrapper
adds each step toward its point, its spring a frequency in hertz with a damping ratio, its acceleration capped at
`max_accel`. At the start of each step, with the held point p = centre + R(θ) · (0.4, 0, 0), its velocity
v(p) = v + ω × (p − centre), and ω₀ = 2π × 2 Hz:

- the spring's acceleration a = ω₀² (to − p) − 2 ζ ω₀ v(p), ζ = 0.6, scaled down to 140 m/s² when it is longer;
- its force F = m a, with m = 1 kg, acts at p for that step alone, so its torque about the centre is
  τ = (p − centre) × F, and nothing else acts on the box;
- the step is integrated as the world steps it, through its 4 substeps of 1/480 s each, the force and torque held
  over them: v += F/m · h, ω += τ/I · h, then x += v · h, θ += ω · h (semi-implicit Euler), I = 1/6 kg·m².

The box moves in the plane z = 0 and turns about +z alone. The reference is the turn rate ω about +z after each
step, in deg/s. "For that step alone" is the criterion: a wrapper that resets only forces keeps every earlier step's
torque, so the torque on step n is the sum of all n steps', and its box turns faster than the reference from its
second step on (on the first step the two agree).

**The judge.** After every one of the 240 steps, the box's `angular[2]` is the reference's within 2% of the fastest
turn the reference reaches over the 2 s (a single absolute tolerance in deg/s, so a step near a zero of the rate is
judged as strictly as the peak), and its `angular[0]` and `angular[1]` are within that tolerance of zero. Each step
that misses is one failure line naming `box`, the step, the rate read, the rate the spring gives, and whether it turns
faster or slower; the assertion shows the count and the first twelve. 2% is *(ours)*: the issue gives no tolerance,
and the reference differs from Rapier only by its single-precision arithmetic and the order inside a substep, which
`BASE-FAILURE.txt`'s check of the reference puts well under it (0.048 deg/s against 5.313); the kept torque misses it
by 90 deg/s at step 2 already.

## Proven on the base

`BASE-FAILURE.txt`: the test fails at its last assertion, the per-step comparison, naming `box` and each step it
misses, 237 of the 240 (all but step 1 and two crossings): from step 2 on it turns faster than the spring gives as the
kept torques pile up (944 deg/s at step 7 against 266), then, as the spring swings back and the summed torque with it,
at times the other way, and at 2 s it still turns at 104.6 deg/s where the spring gives 26.3. In this world the summed
torque swings with the spring, so the base's box doesn't spin up without bound; it never takes the spring's rate. It also records
a check outside the suite: the same reference with the torque summed over the steps (the base's behaviour) matches
the base's reading at every step, so the reference integrates the grab as the backend does and only the torque reset
separates the base from the expected rate.
