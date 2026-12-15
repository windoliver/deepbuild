# Blind redraft of #923's criterion 2 twin: the world-axes driver misses gate 1

Written blind, by a job that saw issue #923's body, the six design sections it links
(`node scripts/design-section.mjs --issue 923 --all`), AGENTS.md, GLOSSARY.md and commit `40f14b5fd9` (main at
`5e6b5d89b8` plus the first blind draft in `tests/acceptance/923/`) and nothing else: no implementation, branch, pull
request, comment or other checkout. It redrafts one test of the first draft; the rest of `tests/acceptance/923/`,
including the own-frame test of `ac2-own-frame.test.ts`, stands unchanged, and so does its README's surface: the *mine*
names, the plant names and the fixtures. This folder imports `../923/fixtures.ts` and `../923/helpers.ts` and adds only
one gate box (`fixtures.ts`).

## The dispute

Criterion 2 (`#923.113ec427`): with the unit starting at a heading of −90° and the line ahead along +Z, the driver's
first steer entry is a positive (left) angle; a planted driver that writes steer in world axes steers right, misses
gate 1 and fails with `playtest.goal_missed`, naming the goal.

The first draft's twin plays `driver-world-steer` (α is the look-ahead point's bearing in world axes, measured from +Z
toward +X) from the turned start, (2, 0, 0) at rest heading −90°, against the oval's `g1` (x −4 to 4, z 10 to 14) over
6 s. Against a build whose plant does what the first README says, the first steer x is −31, a right steer, but the run
reaches `g1`: once the unit's x passes below 0 the world bearing to the look-ahead point on x = 0 turns positive, so the
plant steers left, loops round through +Z and, heading +Z, a world-axes bearing is the own-frame angle, so it tracks
the line from there. Its run 0, every 0.25 s, (x, z): (2.0, 0.0) … (−0.2, −0.3) (−1.0, −0.4) (−1.9, −0.3) (−2.9, −0.2)
(−4.0, 0.3) (−5.0, 1.0) (−5.8, 2.1) (−6.3, 3.5) (−6.4, 5.0) (−6.0, 6.7) (−5.1, 8.2) (−3.8, 9.5) (−2.1, 10.5)
(−0.1, 11.3) (1.9, 12.3): through `g1` at 4.75 s.

## The setup this redraft chooses, and why

The start stays the turned start: heading −90°, the line ahead along +Z, as the criterion words it. The span stays 6 s.
What moves is gate 1: still 8 m across the line (x −4 to 4), but at z 3 to 7, where a driver that turns left toward the
line is by then and the world-axes driver's right-then-left loop is not. The other seven gates are the oval's.

- **The world-axes driver misses it.** The disputed trace is that very plant on this very start and line; the gates
  don't steer it (the driver reads the line, never the regions). Interpolating it linearly, the unit is at
  x ≈ −6.12 when z = 3 and x ≈ −5.82 when z = 7, and every sample between has x ≤ −5.8: 1.8 m outside the box at its
  nearest. The arc bulges away from its centre of turn (on the +X side) between samples, so the true path lies further
  out than the chords. Until 2.75 s the unit is at or below z = 1; after it leaves z = 7 at about 3.8 s it climbs
  (z 8.2, 9.5, 10.5, 11.3, 12.3 up to 5.0 s) at 6 to 9 m/s, heading +X and then, steering right on the +X side, +Z; to
  come back below z = 7 it would need a half turn, at least π × v² ÷ (grip × g) ≈ 23 m at 8.5 m/s, which the last
  second can't hold.
- **A driver that steers in its own frame reaches it.** From (2, 0, 0) facing −X its α is +71.6°, so its steer is
  atan(2 × 2.5 × sin α ÷ 6) = 38.3°, kept to the stick's full 64 (30°): a left quarter turn on the kinematic radius
  2.5 ÷ tan 30° = 4.33 m about (2, 0, 4.33), coming out at about (−2.3, 0, 4.3) heading +Z, then easing back toward
  x = 0. A kinematic model (bicycle, wheelbase 2.5 m, the speed profile of the disputed trace, the driver's rule each
  60 Hz step on this oval's line) puts it at x −2.3 at z 3.7, x −2.4 at z 4.9 and x −2.3 at z 6.3: inside the box with
  1.6 m to spare. The same model reproduces the disputed trace to 0.1 m over its first 2.25 s and 0.3 m at 2.5 s, below
  5 m/s, where this quarter turn happens (under 5 m/s, at most about 5 m/s² of side load against grip 1's 9.81). This test doesn't assert it;
  it says why this gate is gate 1 for the right driver, not a gate no driver reaches.
- **First steer.** Unchanged from the first draft: at (2, 0, 0) the look-ahead point is (0, 0, 6), its world bearing
  −18.4°, so the plant's first steer is atan(5 × sin(−18.4°) ÷ 6) = −14.7°, stick x −31 (the disputed build's −31).

Other setups were weighed and set aside. A shorter span would separate the two drivers only by time. A start further
out on +X makes the plant's right turn saturate at 30° but grows its speed toward the bend's target, near 12.5 m/s, on a
4.33 m radius the tyres can't hold, so where it goes rests on slip this job can't see. The infield boxes would put a
wall in the plant's loop (x −35 to −5 at z 0 to 13), but a car scraping a wall decides nothing.

## The test

`ac2-world-steer.test.ts`, one test: the `driver-world-steer` replica plays 2 seeded runs of a `grip_use` 0.8 driver on
the turned start with gate 1 at z 3 to 7, goal `{gates: [g1], laps: 1}` named `gate_1`, span 6 s. The playtest fails
with a `playtest.goal_missed` naming `gate_1`; each run's first steer entry has stick x below 0; no run's unit is ever
inside gate 1.

## Run it

```sh
npm ci && npm run build --workspaces                                   # once, in a fresh worktree, under scripts/lease
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=target \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/923-redraft --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/923-redraft/tsconfig.json
```

Off macOS it fails `INCONCLUSIVE:` first, never a pass; cargo that can't run is `BLOCKED:` (the first draft's
helpers). `lane.json` sets the folder alone. `twins.json` names the plant for the criterion. `BASE-FAILURE.txt` holds
the run at `40f14b5fd9`.
