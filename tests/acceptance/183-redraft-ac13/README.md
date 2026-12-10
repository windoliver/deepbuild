# Blind redraft of #183's criterion 13: move classes on the lake-and-ridge plate

**Criterion** `#183.467142ed` (AC13 of `tests/acceptance/183/`):

> On a 128 × 128 m plate with a lake 3 m deep at its centre and a 40° ridge with one 20° pass, the land graph reaches
> the far side only through the pass, the all-terrain graph also over the ridge, the hover graph also across the lake,
> and the ship graph keeps only lake cells at least 2 m deep; nav.reach passes for each class's goals; and a planted
> bake that uses the land mask for every class lets no hover cross the lake and fails nav.reach, naming the class and
> the segment

Written blind, from issue #183, the design sections it links and the first draft `tests/acceptance/183/` (commit
be119be4f on base 5aee25592), by a job that never saw an implementation; none was in this worktree, and no other
worktree, branch, pull request or stash was read. This file replaces `tests/acceptance/183/ac13-classes.test.ts` for
this criterion; nothing under `tests/acceptance/183/` changes. The implementing agent doesn't edit these files
(AGENTS.md, Proof).

## What was read

- Issue #183: Fields (move classes: `classes`, `water: {level}`, a cell's depth is the level less its floor, the
  default classes), criterion 13, Proof.
- `node scripts/design-section.mjs --issue 183`: it says nothing more of move classes than the issue.
- The first draft's README, `ac13-classes.test.ts`, `level.ts`, `graph.ts`, `paths.ts`, `helpers.ts`, `lane.json`
  and `BASE-FAILURE.txt`. Their surfaces stay as that draft chose them: the navigate tool run as its own files with
  stdin `{params, inputs: {from}}`, outputs `graph.<class>`, the plant `DEEP_183_PLANT=land_mask_all_classes`, and
  deep-physics `reach` with `plate`. The plate, classes and params are that draft's (`landPlate`, `CLASSES`,
  `classParams`), imported from `../183/`.

## The dispute

The first draft's `SHORES.east` is `onLand(25.5, 0.5)`. Its own `landHeight` puts the ridge's crest at x 30 with a 40°
flank, above 0 for x in (20.466, 39.534), so x 25.5 is on that flank, 4.224 m up. No class with a 27° slope (land,
hover, ship) stands there: for every right program `nodeAt(hover, SHORES.east)` is undefined, the first test's hover
fault always fires, and the planted test's search from `SHORES.west` to `SHORES.east` finds no route. No program
could pass either test. Nor is there a shore to move it to on that line: at z 0.5 the lake's waterline is at x 19.994
and the flank starts 0.472 m further east, less than a cell.

## What changed

The hover crosses the lake north to south along x 0.5, between `CROSSING.north = onLand(0.5, −21.5)` and
`CROSSING.south = onLand(0.5, 21.5)` (`crossing.ts`; north is −z, as the first draft's faces plate has it):

- "The hover graph also across the lake" is read as a route between the two shores that keeps to the cells on that
  line (`onCrossingLine`: a node whose centre is within half a cell of x 0.5), so it can't go round the lake; plus the
  first draft's route from `WEST` to `LAKE_CENTRE`.
- nav.reach's goals for the hover add north shore → south shore to the first draft's `WEST` → `LAKE_CENTRE`.
- The planted twin's stored path is this suite's own search over the clean hover graph along that line, from the
  north shore to the south shore, every step one cell in z, so each segment touches only its two cells. Its expected
  segment is the first whose end has no node in the planted hover graph, as in the first draft; nav.reach is called
  with the planted hover graph and the north shore as start and goal.

Everything else is the first draft's: the land, all-terrain and ship faults, the asks for those classes, the judge
that must name `hover` and the lake on the planted bake, and the check that nav.reach's first crossing names that
segment.

## The points, shown with the first draft's helpers

`target/probe-183-ac13.ts` (not committed; it imports `../183/level.ts` and `./crossing.ts`, no implementation),
run with `node`:

```
the ridge's 40° flank is above 0 for x in (20.466, 39.534)
the first draft's SHORES.east [25.5,4.224,0.5]: height 4.224 m, steepest ground within 1.5 m 40.0°
the lake's waterline at z 0.5 on the east: x 19.994; dry flat ground before the flank: 0.472 m wide
north [0.5,0,-21.5]: height 0.000 m, 1.506 m outside the waterline (r 21.506), heights of its 3 × 3 cells 0.000..0.000 m, steepest ground within 1.5 m 0.0°, 29.500 m west of the ridge's crest and 12.500 m short of the pass
south [0.5,0,21.5]: height 0.000 m, 1.506 m outside the waterline (r 21.506), heights of its 3 × 3 cells 0.000..0.000 m, steepest ground within 1.5 m 0.0°, 29.500 m west of the ridge's crest and 12.500 m short of the pass
class slopes: land 27°, all_terrain 54°, hover 27°, ship 27°
along x 0.5 from z -21.5 to 21.5: deepest 2.996 m, steepest 16.6°, largest rise between neighbouring cells 0.285 m, 36 cells deeper than the land mask's 0.5 m (first z -17.5, depth 0.701)
LAKE_CENTRE [0.5,-2.996,0.5] lies on that line: x 0.5
```

So both points are dry (depth 0 at water level 0), flat within 1.5 m (every class's slope allows them, and the
land, all-terrain and hover depth masks do), 1.5 m outside the waterline, and far from the ridge and the pass. The line
between them is never steeper than 16.6° and never rises more than 0.285 m a cell, within the hover's 27° and 0.6 m
climb, so a right program's hover graph holds every cell on it; it passes the lake's 3 m centre, and 36 of its cells
are deeper than 0.5 m, so the land mask leaves a gap a right planted bake can't close.

## Run it

```sh
npm ci && npm run build --workspaces --if-present
PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  NO_COLOR=1 DEEP_LEASE_WAIT=90 scripts/lease node node_modules/vitest/vitest.mjs run \
  --root tests/acceptance/183-redraft-ac13 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/183-redraft-ac13/tsconfig.json
```

It builds deep-physics and deep-logic into this checkout's `target/` through the first draft's helpers (#2009's and
#532's), runs the navigate tool by Node, and runs alone (`lane.json`). Every process is the helpers' own, stopped by
PID; nothing leaves 127.0.0.1; no model is called. `BASE-FAILURE.txt` holds its one run at the base.
