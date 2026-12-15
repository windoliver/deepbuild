# Acceptance tests for #940: controls.agree

Written first, blind, from issue #940 ("controls.agree: each control the brief locks moves the game the way the brief
says, measured against a no-input baseline": its opening paragraph, Scope, "Runs on" line, seven acceptance criteria
and Proof line), the six design sections it links and the base commit `5e6b5d89b8`, by a job that never saw an
implementation; none existed, and no other checkout, branch, pull request or session was read. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). One
test file per criterion.

## What was read

- The issue and `node scripts/design-section.mjs --issue 940`: Checks for work beyond code; Play interface
  `game.play@1`; Check input: playtest; Check input: `rules.legal`; Control: actions, key repeat and gamepads; Body
  `body@1`: character.
- At the base, for call shapes only: `tests/acceptance/939`, `273`, `556`, `541`, `184`, `190`, `271` (helpers,
  programs, fixtures, READMEs); `packages/checks/playtest` (index, kit, feel, manifest);
  `crates/deep-canvas-input/src/pads.rs` (the stick shaper's `outer`).

## Run them

```sh
npm ci && npm run build --workspaces                                   # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/940 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/940/tsconfig.json
```

The builds, each once a file and honoring `CARGO_TARGET_DIR`: `deep-logic` (#190's helper), `deep-drive` with
`env-plants` (#184's helper), #416's assembler (built by `../939/wat.ts`) and #271's nav graph tool (`../273`'s
`graphed`). Every file plays in replicas, so off macOS each test fails `INCONCLUSIVE:` first thing, never a pass.
`lane.json` sets the folder alone.

## The courses

- **The space course** (`fixtures.ts`, `programs.ts`): a 12 × 12 m floor and its nav graph; the unit `hero` starts
  at (6, 0, 6), its feet at y 0, heading 90° (yaw about +Y, 0 facing +Z, as #273's pieces). Its controls: one actions
  control `pad` with a `jump` action, the left stick (dead zone 0.2) as `move` and the right stick as `turn` (args
  `stick`, the space form's `rate` 120 deg/s at full tilt). Each step the piece moves the unit at 4 m/s × the left
  stick in its own frame (+y along the heading, +x to its right, the right vector (−cos yaw, sin yaw) in x and z),
  adds 120 × the right stick's x ÷ 60 degrees to its yaw, and on a jump press sets its vertical speed to √(2 g × 1 m)
  and moves y by its speed before gravity takes g ÷ 60 off it, which peaks at 1.037 m at 60 Hz. It lists move, turn
  and jump as rows each step. Its brief: `move {speed 4, tol 0.1, cone 20}`, `turn {rate 120, tol 0.05}`, `jump
  {height 1, min 0.8}`, `hold` 60.
- Planted space pieces (this folder's own wrong programs): the stick's x and y read swapped (criterion 2); the jump
  press read as nothing (3); the turn's sign inverted (3); a conveyor adding 1 m/s along the unit's right (4, a correct
  piece); the left stick declaring `outer` 0.9 (7, a correct piece).
- **The side course**: a `side.level@1` level (a floor and a ladder region x 10 to 10.6, y 0 to 3, also the side
  form's region `ladder`), the unit's box 0.5 m starting on the ladder at x 10.3; run 6 m/s with the default feel
  (40 m/s² to run, 60 to stop), climb 2 m/s while the stick's y is held on the ladder, jump 1 m. Its brief: `move
  {speed 6, tol 0.1, cone 20}`, `jump {height 1, min 0.8}`, `climb {climb 2, tol 0.1}`. Planted: the run driven from
  the stick's y.

## The surface

The issue names the kind `controls.agree` of the playtest plug-in, its fields `{playtest, hold = 60, expect: {action
→ {speed, tol, cone} | {rate, tol} | {height, min} | {climb, tol}}}`, the codes `controls.inert | controls.axis |
controls.sign | controls.rate`, BLOCKED and INVALID, and planted checks in the plug-in's conformance kit. **Every name
below that the issue or the design doesn't give is this job's invention, marked *mine***:

- The manifest lists `controls.agree` in `checks` and its four codes in `codes`.
- The spec through the hub's `runCheck`: `{kind: "controls.agree", …the playtest spec's fields, agree: <the
  definition's controls.agree fields>, brief: {agree: <the locked brief's controls.agree fields>}, play: <the named
  playtest's input>}` (*mine*: `agree` and `brief.agree`, after rules.legal's `legal` and side.feel's `feel`).
  Numbers: `tol` a fraction (0.1 is 10%), `cone` degrees, `min` the least height in metres.
- Its runs are read from the replica's log, not from the result: a baseline play of `hold` steps with no bot entry,
  and one play of `hold` steps for each direction (left stick ±x, ±y at 64; right stick ±x at 64; a jump press), each
  entry written by `bot`, and for each run a play from its track with no bot reaching the same `final` and
  `checkpoints` (#273's replay reading). A run's direction is read from its first bot entry.
- A failure's message starts with its code and names the action, the direction (`+y`, `+x`), the measured value and
  the expected one, metres as `4.00 m` / `0.000 m`, degrees as `90°`, `+120°`, `−120°` (or `-120°`).
- BLOCKED: outcome `missing`, a message holding `BLOCKED` and the action. INVALID: no run counted, no step played, a
  message holding `INVALID` and naming the field (`move`, `speed`). The grid form: refused before any run, naming
  `grid`.
- The kit: `kit.ts` exports `agreeKit(replica)` and `agreePieces()` (*mine*, after `reachKit` and `reachPieces`), a
  check.kind@1 kit whose planted fills are named `world-axes` (criterion 1), `skips-baseline` (4) and
  `passes-unexpected` (6) (*mine*). `runKit` on each reads FAIL with a failed case whose message names its fixture's
  id (1, 4) or an action (6).
- The planted shaper (criterion 7): a replica started with `DEEP_DRIVE_PLANT=shaper-ignores-outer` (*mine*, #541's
  twin name) shapes a held stick ignoring `outer`, so raw 0.9 writes 56. With no plant, raw 0.9 at `outer` 0.9 writes
  64.

`twins.json` names the planted programs the implementation provides: the three kit fills and the shaper plant.

## Criteria to tests

| Criterion | File |
|---|---|
| 1 space course passes; world-axes kit check | `ac1-space.test.ts` |
| 2 swapped stick fails controls.axis | `ac2-swapped.test.ts` |
| 3 unbound jump inert; inverted turn sign | `ac3-inert-sign.test.ts` |
| 4 conveyor net of baseline; skips-baseline kit check | `ac4-conveyor.test.ts` |
| 5 side course; run from y inert | `ac5-side.test.ts` |
| 6 BLOCKED, INVALID, grid refused; passes-unexpected kit check | `ac6-refusals.test.ts` |
| 7 outer full tilt; planted shaper | `ac7-outer.test.ts` |
