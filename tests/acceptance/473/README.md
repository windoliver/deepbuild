# Acceptance tests for #473: G-code toolpaths, the gcode import kind, as a toolpath table and the lines it extrudes

Written first, blind, from issue #473 (its opening, Scope, Fields, two acceptance criteria, Proof and Depends on), the
design it links (`node scripts/design-section.mjs --issue 473`: Asset job and Asset job: imports in
`docs/canvas-primitives.md`, whose Semantics hold the G-code sentences) and base commit `850a2d2bf1`
(`850a2d2bf1267211780180b489cc7612e5368b2b`, Merge pull request #5343), by a job that never saw an implementation of #473, any other worktree, branch,
stash or pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding).

## What was read

- At the base: `packages/jobs/import/README.md`, `index.ts`, `deepbuild.json`, `nrrd/nrrd.mjs` (a tool's entry and its
  one-line answer), `tilemap/tilemap.mjs` (its `fragment`, a whole document of format 1) and `table/probe.mjs`;
  `tests/acceptance/479/` (`runImportTool`, `DEEP_479_PLANT`, `deep-gpu run`, `view3d`, the taste call),
  `tests/acceptance/515/README.md` and `2388` (planted readers reached by an environment variable);
  `crates/deep-canvas-scene3d/src/spec.rs` and `points.rs` (`mark.line@1`, `mode: segments`, a segment a pair of
  points), `scene/rest.rs` (a line's paint role must be one of the look's) and `tests/acceptance/378/fixtures/wires.json`.
- `scripts/proof-change.mjs` (`readIssue`, `criterionId`) for the criterion IDs.

## Run them

```sh
npm ci --ignore-scripts
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_TARGET_DIR=<a target folder of this tree's own>
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/473 --no-file-parallelism --testTimeout=1800000 --hookTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/473/tsconfig.json
```

`ac1-toolpath.test.ts` needs only Node: it runs the tool's entry. `ac2-taste.test.ts` runs the tool, then builds
`deep-gpu` through `scripts/lease cargo build --locked --bin deep-gpu` and draws on macOS's Metal device; off macOS it
fails with a message starting `INCONCLUSIVE:`. The lane is in `lane.json`.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s (`readIssue`): the first 8 hex digits of SHA-256 of the criterion's text, trimmed,
white space collapsed. Each test's name starts `AC<n> #473.<id>`.

| ID | File | Test | What it asserts |
|---|---|---|---|
| AC1 `#473.edecca81` | `ac1-toolpath.test.ts` | the two-square millimetre G-code imports to 8 extrude rows, … and the readers that ignore G92 and G20 fail naming their lines | The two-square file (below) imports to 11 rows in its moves' order: a rapid, 4 extrude rows on the square at height 0.0002 m, a rapid up, 4 extrude rows on the square at 0.0004 m, and a rapid of 0.0127 m along x, each row's end within 1e-9 m of its point; 8 extrude rows in all. `gcode_ignores_g92` fails naming `line 11` and `7 extrude rows`; `gcode_ignores_g20` fails naming `line 17` and its move of `0.0005` m |
| AC1 `#473.edecca81` | `ac1-toolpath.test.ts` | a quarter arc G2 of radius 10 mm flattens to 90 chords …, and the same arc after G18 is refused naming its line | The arc file's G2 imports to 90 feed rows after its rapid, each ending on the circle (radius 0.01 m about (0, 0.001, 0), at height 0.001 m) within 1e-9 m and turning at most 1°, the last at the arc's end; the same file with `G18` before it is refused, the refusal naming `line 5` |
| AC2 `#473.1e7080f5` | `ac2-taste.test.ts` | the run draws the two-square toolpath's and the quarter arc's mark.line fragments … | Each fixture's `fragment` holds one `mark.line@1` in segments mode, 8 segments for the two squares and 90 for the arc; both are drawn by `view3d` and written as the screenshots (The taste call); `TASTE.json` absent or on other SHA-256s is INCONCLUSIVE, `looks_wrong` fails, `looks_right` on exactly these passes |

## The fixtures

Made in `helpers.ts` at run time, a line each, `\n` after each:

```
 1 G21                      the two-square file
 2 G90
 3 M82
 4 G0 X0 Y0 Z0.2 F6000      rapid       (0, 0.0002, 0)
 5 G1 X20 Y0 E0.8 F1200     extrude     (0.02, 0.0002, 0)
 6 G1 X20 Y20 E1.6          extrude     (0.02, 0.0002, -0.02)
 7 G1 X0 Y20 E2.4           extrude     (0, 0.0002, -0.02)
 8 G1 X0 Y0 E3.2            extrude     (0, 0.0002, 0)
 9 G92 E0
10 G0 Z0.4                  rapid       (0, 0.0004, 0)
11 G1 X20 Y0 E0.8           extrude     (0.02, 0.0004, 0)        the second square's first side
12 G1 X20 Y20 E1.6          extrude     (0.02, 0.0004, -0.02)
13 G1 X0 Y20 E2.4           extrude     (0, 0.0004, -0.02)
14 G1 X0 Y0 E3.2            extrude     (0, 0.0004, 0)
15 G20
16 G91
17 G0 X0.5                  rapid       (0.0127, 0.0004, 0)

 1 G21                      the quarter arc, which never extrudes, as a mill's file
 2 G90
 3 G0 X10 Y0 Z1 F3000       rapid       (0.01, 0.001, 0)
 4 G2 X0 Y-10 I-10 J0 F600  90 feed rows, clockwise about (0, 0) seen from +Z, the last at (0, 0.001, 0.01)
```

The G18 file is the arc file with `G18` as its line 3, so the arc is its line 5.

## Assumed surfaces

The issue and the design name the kind, its fields and its rules; these calls, outputs and words are this job's
choices, the most natural extension of the base's import tools. The implementer provides exactly these.

1. **The tool** is a folder of `packages/jobs/import`, registered for the kind `import` with `from: gcode`, its Node
   entry **`packages/jobs/import/gcode/gcode.mjs`**, run by `node` in its folder with only `PATH` and `HOME` in its
   environment (and the planted name below), one JSON line on stdin `{"params": {"from": "gcode"}, "inputs": {"file":
   "<base64 of the .gcode file>"}}` and one line out, `{"outputs": {<name>: "<base64>"}}` or `{"refused": "<text>"}`,
   as the base's NRRD and tile map tools answer. Its params are `{from: "gcode"}` and nothing else.
2. **`table`**: the toolpath table, CSV (held to the table probe), header exactly **`x,y,z,kind,feed`**, a row a move
   in the file's order and nothing else: `G0`, `G1`, and each chord of a `G2` or `G3`. A row's `x`, `y`, `z` is the
   move's end point in m in the canvas's frame, **+Y up**: a file point (X, Y, Z) in the file's units becomes (X, Z,
   −Y) m, the turn the base's tessellate job (#469) gives +Z-up files, so a layer's height is `y`. `kind` is `rapid`,
   `feed` or `extrude`; `feed` is m/s (a number; no test reads it). A move's start is the row before it.
3. **`fragment`**: a whole document of format 1 (as the tile map tool's), whose `items` hold exactly one
   `mark.line@1` item, `params.mode: "segments"`, `params.points` the segments' ends in the same frame as the table, a
   segment for each extrude move, or for each feed move where the file never extrudes, each arc chord a segment. Its
   paint is `{fill: {role: "ink" | "muted" | "accent"}}`, roles every look holds; the taste test draws the item's
   `params` (and `at`, if it has one) as written under a look holding those three.
4. **`report`**: the receipt, JSON. The issue's unread commands are listed in it with their lines; no criterion checks
   that list, so this suite reads no field of the report and names no shape for it.
5. **The G18 refusal**: the arc after `G18` (or `G19`) is answered `{"refused": "<text>"}`, the text naming
   **`line <n>`**, n the arc's 1-based line in the file; no code or other words are read.
6. **Planted readers**: the tool's own, chosen by **`DEEP_473_PLANT=<name>`** in its environment, which only these tests
   set. At the base the tool doesn't exist, so neither name is known.

| Name | The wrong program | Criterion | Its failure names |
|---|---|---|---|
| `gcode_ignores_g92` | `G92` sets nothing, so the extruder stays at 3.2 and line 11's E0.8 reads as a retraction, written `feed` | AC1 | `line 11`, `7 extrude rows` |
| `gcode_ignores_g20` | `G20` sets nothing, so the file stays in millimetres and line 17's X0.5 moves 0.0005 m | AC1 | `line 17`, `0.0005` |

AC2 names no wrong program.

## Readings where the issue leaves a choice

- **"Heights 0.0002 m and 0.0004 m along +Y"**: the table and the fragment are in the canvas's frame, metres and +Y up,
  the design's rule for a scene import ("units and the up axis convert to meters and +Y"); the file's Z is the row's `y`,
  its Y the row's −`z`, unmirrored.
- **"8 extrude rows forming two 0.02 m squares"**: each extrude row's end is a corner of its square, in order, so the four
  sides of each are 0.02 m along x or z, at its height.
- **"Reads the second square's first side as a retraction, writing it as feed"**: a `G1` whose E doesn't advance the
  extruder is `feed` (design: "`extrude` where it advances the extruder, and `feed` otherwise"); the planted reader keeps
  the extruder at the first square's last E (3.2), so only line 11 goes backwards and the other three sides stay extrude.
- **"Fails, naming that side's line"**: the check of the table names the move's 1-based line in the file as `line <n>`;
  the test knows each row's line from the fixture, since rows keep the file's order.
- **"Moves 0.0005 m"**: the last row's move, its end less the row before it, is (0.0005, 0, 0) m, and the failure prints it.
- **"A quarter arc G2 of radius 10 mm"**: from (10, 0) to (0, −10) mm about (0, 0), at Z 1 mm, with no E, so it is a
  mill's file and its fragment draws its feed moves; 90 chords is 90° at 1° each, its ends each a row. A G2 read as
  counter-clockwise would sweep 270° and give 270 rows.
- **"The same arc after G18"**: the arc file with `G18` inserted before the rapid, unchanged otherwise.
- **"Taken by the check run from the canvas's own frames"**: `deep-gpu run`'s `view3d`, the renderer's own `final` target,
  of a scene the test writes around the fragment's line: a perspective camera (fov 40, near 0.001 m) and a light gray
  sky, 640 × 360, under the look in `helpers.ts`.
- **The screenshots' place**: written to `docs/evidence/473/` at run time, which `.gitignore` keeps out of the tree;
  `node scripts/evidence-media.mjs push 473 <file>…` puts them on `refs/evidence/473` for the PR.

## The taste call

`ac2-taste.test.ts` writes, each a byte copy of the renderer's final target at 640 × 360, tone map none:
`two-squares.png` (the two-square file's line from (0.045, 0.012, 0.03) m looking at (0.01, 0.0003, −0.01)) and
`arc-chords.png` (the quarter arc's line from (0.005, 0.03, 0.03) m looking at (0.005, 0.001, 0.005)). The owner's answer
is recorded in `tests/acceptance/473/TASTE.json`:

```json
{"issue": 473, "criterion": "#473.1e7080f5", "verdict": "looks_right" | "looks_wrong", "who": string,
 "when": "ISO 8601 time", "screenshots": {"two-squares.png": sha256, "arc-chords.png": sha256}, "note"?: string}
```
