# Second blind redraft of #923's criterion 2 twin

One test, `ac2-world-steer.test.ts`, in place of the second test of `tests/acceptance/923/ac2-own-frame.test.ts` ("a
planted driver that writes steer in world axes steers right, misses gate 1 and fails playtest.goal_missed, naming the
goal"). The first test of that file, the driver's own-frame test, stays as it is. Written by a job that saw no
implementation.

## What was read

- Issue #923's body (the driver's pure-pursuit rule and its stick scaling). The design sections it links were not
  read: the first draft's README already carries what this test uses from them.
- Commit `40f14b5fd9` (main at `5e6b5d89b8` plus the first blind draft): `tests/acceptance/923/` (README, fixtures,
  helpers, the criterion 2 file). AGENTS.md.
- The dispute as the redraft brief states it, with the trace below.

## The dispute

Criterion 2 (`#923.113ec427`): "With the unit starting at a heading of −90° and the line ahead along +Z, the driver's
first steer entry is a positive (left) angle by #251's sign; a planted driver in the plug-in's conformance kit that
writes steer in world axes steers right, misses gate 1 and fails with playtest.goal_missed, naming the goal."

The first draft played the `driver-world-steer` plant from the turned start (the car at rest at (2, 0, 0), heading
−90°) with the oval's gates, `g1` z 10 to 14, goal `{gates: [g1], laps: 1}` over 6 s. Against a build whose plant does
exactly what 923's README says, the first steer x is −31 (right), but the unit then reaches `g1`: run 0's (x, z) every
0.25 s was (2.0, 0.0) (1.9, −0.0) (1.8, −0.0) (1.5, −0.1) (1.1, −0.1) (0.5, −0.2) (−0.2, −0.3) (−1.0, −0.4) (−1.9, −0.3)
(−2.9, −0.2) (−4.0, 0.3) (−5.0, 1.0) (−5.8, 2.1) (−6.3, 3.5) (−6.4, 5.0) (−6.0, 6.7) (−5.1, 8.2) (−3.8, 9.5) (−2.1, 10.5)
(−0.1, 11.3) (1.9, 12.3), crossing `g1` near (−0.1, 11.3) at about 4.75 s, and the playtest passed.

## Reasoning

The world-axes driver's steer depends on where the unit is, never on where it faces. On the first straight its α is
the bearing atan2(−x, 6) of the point 6 m on, so its steer is atan(2 × 2.5 × sin α ÷ 6): right whenever x > 0, left
whenever x < 0, full (30°, radius 2.5 ÷ tan 30° = 4.33 m) beyond |x| ≈ 5.8. In a kinematic model that path is
independent of speed: dθ/ds = tan δ(x) ÷ 2.5 and dx/ds = sin θ keep −cos θ + √(x² + 36) ÷ 3 constant (2.11 from
(2, 0) at −90°, below the clamp). So the unit snakes about x = 0: from (2, 0) it crosses x = 0 heading slightly −Z
(θ ≈ −96°), swings out to x ≈ −7 where it faces +Z, and swings back across x = 0 heading +X about 9 to 11 m further up.
It meets the line only at those crossings, about 11 m apart along z; between them it lies more than 4 m off the line.

A gate 8 m across the track meets that path only if its 4 m of z hold a crossing. The oval's `g1` (z 10 to 14) holds the
second one, which is why the first draft's plant passed. This redraft keeps the start and the line (heading −90°, the
line ahead along +Z, the car at rest at (2, 0, 0)), the span (6 s), the goal and every *mine* surface, and places gate 1
between the crossings, centred on the swing's far point: `g1` z 2 to 6, 8 m across x = 0 (`fixtures.ts`, the oval's
other seven gates unchanged). The criterion leaves where gate 1 sits to the suite.

The numbers, two ways:

| Path | Enters z 2 | Leaves z 6 | Closest to the box while z is 2 to 6 | Back within |x| ≤ 4 at |
|---|---|---|---|---|
| The disputed build's run 0 (the trace above) | x ≈ −5.7 | x ≈ −6.2 | 1.7 m outside (x −5.7) | z ≈ 9.3, 3.3 m past the far edge |
| A kinematic probe (bicycle model, 2.5 m wheelbase, 120 Hz, 1.85 m/s², the oval's line, nearest point and 6 m on) | x ≈ −6.6 | x ≈ −6.8 | 2.6 m outside | z ≈ 8.4, 2.4 m past the far edge |

The probe matches the trace's first steer (−31) and shape, and puts the second crossing at z ≈ 8.6 where the build put
it at 11.3; either way it lies beyond z 6, and the first crossing lies at z ≈ −0.3, below z 2. By 6 s the unit is past
z 6 (z 11.3 at 4.75 s in the trace, z 15 at 6 s in the probe), so the run goes round gate 1, not short of it, and the
goal is missed. A driver that steers in its own frame (α +71.6° at the start, full left) turns up the straight inside
x −2.4 to 2 through z 2 to 6 by about 3 s in the same probe, where the first draft's own-frame test already shows it
reaching z 10 to 14 within 6 s; so on this setup only the world-axes driver misses.

The test plays the plant from that start, goal `{gates: [g1], laps: 1}`, 2 runs, 6 s, and checks: the playtest fails
with `playtest.goal_missed` naming `gate_1`; in each run the first steer entry's stick x is negative; the unit never
enters `g1`; and the unit goes on past `g1`'s far edge (z > 6), so the miss is a steer that carries it round the gate, not
a run too short to reach it.

## Run it

```sh
npm ci && npm run build --workspaces                                   # once, in a fresh worktree, under scripts/lease
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=target \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/923-redraft-2 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/923-redraft-2/tsconfig.json
```

It imports 923's fixtures and helpers, so it builds what they build (deep-logic, deep-drive with `env-plants`, #416's
assembler) and is gated as they are: `INCONCLUSIVE:` off macOS, `BLOCKED:` where cargo can't run. `lane.json` sets the
folder alone and slow. `twins.json` names the plant. The base run is in `BASE-FAILURE.txt`.
