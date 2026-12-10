# Acceptance tests for #4812: a template slot names its decimals

Written first, blind, from issue #4812's body (its two acceptance criteria), the design and base commit `c9b2d95c4`
("A template slot names its decimals: {path:.n} (#4812)", the design change alone), by a job that never saw an
implementation or a diff of one; no other worktree, branch, pull request or issue was read. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## Files

| File | Criterion | Tests |
|---|---|---|
| `ac1-decimals.test.ts` | `#4812.90dcd404`: a readout whose template names 1 decimal for `{value}` shows `114.6 °/s` where its output writes 114.59436798095703 | 1 |
| `ac2-no-format.test.ts` | `#4812.c51ea6b3`: a readout that names no format shows what it shows today, and its scene's frames keep their hashes | 2 |
| `helpers.ts` | the scene, its play through `deep-show run`, its bake through `deep-physics`, its frame hashes; over `../2248/`, `../4356/`, `../1918/` and `../191/` helpers, imported read only | |
| `base-frame-hashes.json` | the raster hashes of criterion 2's scene at 0, 0.5 and 1 s: this suite's base run b4812a's own output, written by its test step from ac2's log, not a value from the issue | |
| `BASE-FAILURE.txt` | each file run at the base | |
| `lane.json` | how the suite runs: alone, for its cargo builds | |

## What was read

- Issue #4812's body.
- `docs/canvas-primitives.md`: Text `text@1` (`template`: `{path:.n}` shows a number at that path to n decimals,
  rounded, never as −0, so `{value:.1}` shows 114.59436798095703 as 114.6); the overlay's slots (`{value}`,
  `{value/i}`, `{value:.n}`, `{value/i:.n}`); Physics output (`joint_velocity`, `angular_velocity`, an output to a
  readout). `docs/technical-design.md`: Criteria to tests, Wrong programs, Dogfooding, Tests written first. AGENTS.md.
- At the base, for surfaces only: `tests/acceptance/2248/` (README, helpers, `ac3`), `4356/` (helpers, `ac1`,
  `lane.json`), `191/` and `1918/` helpers, `docs/evidence/4356/` (README and `shoot.mjs`: the readout of
  114.59436798095703 °/s), `crates/deep-show/src/determinism.rs` and `time.rs` (`determinism` with
  `compare: cross_machine` and its record's `raster_2d.raw`).

## The scene

One scene, 1 s at 60 frames a second, listing the world `rig` (zero gravity, 120 Hz, 4 substeps): a wheel of inertia
0.5 kg·m² on the hinge `axle`, whose velocity motor, capped at 1 N·m with a target it never reaches, turns it at a
constant 1 N·m, as #4356's spin-up does: τt ÷ I = 114.59°/s at 1 s. Each readout named is an `overlay.text@1` of role
`readout` that an output `{from: axle, read: joint_velocity}` writes to. `{value:.1} °/s` is the design's own example;
`joint_velocity` is a number, so the slot `{value}` holds it whole.

## How each clause is judged

- **"Shows `114.6 °/s` where its output writes 114.59436798095703"**: one scene holds two readouts that two outputs
  of the same read write: `shown`, templated `{value:.1} °/s`, and `whole`, `{value} °/s`. At 1 s `whole` shows the
  number written, which must round to 114.6, and `shown` must read exactly `114.6 °/s`. The value written is whatever
  this backend writes there, not asserted to be 114.59436798095703 to every digit: at the base it is 114.59493313961464.
- **"Shows what it shows today"**: what a readout with no format shows today is the written number in full. At each
  of the 61 frames `whole`'s text must be the number the same world's bake writes at that frame, as JavaScript writes
  it, then ` °/s`. A program that rounds an unformatted slot, the criterion's planted twin, shows fewer digits and
  fails it.
- **"Its scene's frames keep their hashes"**: `determinism`'s cross-machine record of the scene with `whole` alone,
  scalar f32 Vello CPU raster at 0, 0.5 and 1 s, must hold the raster hashes the base records, kept in
  `base-frame-hashes.json`, which is this suite's base run's output. At the base the three hashes are equal although
  the readout's text differs between them, so this record's raster doesn't hold the readout, and this test can't tell
  the rounding twin apart; the text test above is the one that catches it (`BASE-FAILURE.txt`: Reading).

## Not asserted, because no criterion says so

`{value/i:.n}`, `{path:.n}` on paths other than `value`, a string under `:.n`, −0, n other than 1, a refusal of a
malformed format, the web player.

## What the implementer adds outside this folder

The slot's format in `deep_canvas::template::value_in` and wherever a readout's text is filled;
`tests/acceptance/4812/` runs alone by its own `lane.json`. Nothing in this folder changes.
