# 0088: controls.agree's probes, its frame and its kit

Status: accepted (#940). The issue states the check, its fields and its codes; the design states the play interface's space and side forms and a stick's `outer` (`docs/canvas-primitives.md`, Play interface `game.play@1`; Control: actions, key repeat and gamepads). The decisions below are the ones written nowhere else.

## The runs

- **Every run, the baseline too, is a policy bot's play of `hold` steps.** `packages/checks/playtest/agree.ts`, `runAgree`. The entry is stamped at step 0, so a move held for 60 steps moves for 60 steps, and each run's track is played again without its bot and compared by `firstDiffering`.
- **A run is measured net of the baseline's last state, not of the start.** `runAgree`. A play's values begin after its first step, so the start is never read: both plays leave the same start, and their difference is what the input did.
- **The frame is the unit's heading at the baseline's first step.** On the space form y lies along the heading and x to the unit's right, (−cos yaw, sin yaw) in x and z, as the walker reads it. On the side form x is the world's.
- **Which code a move gets.** Under 10% of the expected distance is `controls.inert`; more than 180° minus the cone off the expected direction is `controls.sign`; more than the cone off is `controls.axis`; then the distance along it outside `tol` is `controls.rate`. A turn's sign is its own; a jump below `min` is `controls.rate`.
- **A climb is held as the stick's +y alone.** The side course starts its unit on the ladder, and −y from the ladder's foot would read inert on a correct piece.

## A stick at full tilt

- **The check holds a stick at the control's own full tilt.** `crates/deep-replica/src/drive/play.rs`, `shaped_sticks`. A policy value `{stick, full: [x, y]}` is shaped by the control's declared stick from a raw reading of `full × outer` (1 with no `outer`), through `deep_canvas_input::pads::Stick::shaped`, before the play. So the extension never reads the document, and a shaper that ignores `outer` (the replica's plant `shaper-ignores-outer`) writes 56 and fails the speed.
- **The host takes these probes as it takes side.feel's.** `packages/extension-host/src/plays.ts`, `feelProbe`. A controls.agree probe is a one-control policy on a control the interface's actions name.

## The brief

- **The definition's fields are compared with the locked brief's `brief.agree` by hash, field by field.** `unlike`. A spec with no brief differs from it and is INVALID too.

## The kit

- **Its pieces are the acceptance suite's own.** `packages/checks/playtest/fixtures/agree.json` and its programs: the space course and its conveyor twin from `tests/acceptance/940`, dumped once. Its planted checks change one part of how the reference measures (`Measuring`): world axes, no baseline (measured from the run's first step less one step's move), or a declared action with no expectation left out.
