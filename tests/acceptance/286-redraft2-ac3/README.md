# Acceptance tests for #286, redraft 2: the disc that stays on the forearm (AC3) and the taste call (AC9)

Written blind, before any implementation was seen, from issue #286, its oracle page, the design sections it links, the owner's
surface brief for this job and the base commit `31ee05376b` (main at `688ae8c4f2` with #528's morph targets). No other
`tests/acceptance/286*` folder, branch or pull request was read. The implementer never edits these files; a dispute goes to this
job's blind redraft (AGENTS.md, Proof).

## Why there is a redraft

The first draft keyed the elbow in the file's own clip at 0, 1 and 2 s and read it at 90° at 2 s. A placement is active on
[start, start + span), it plays once and extends by nothing unless told to, and a glTF clip's span is its last key's time. So at
2 s no clip played and the arm stood at rest, elbow 0°, for any implementation. Both clips here are keyed to 3 s and nothing is
read past 2 s. In each file a test with no operator reads the evaluated bones at the times the other test judges. Those two
prove the fixture and not the change, so they are meant to pass at the base, and they do (`BASE-FAILURE.txt`).

## The correction to both graphs

The first commit of this folder held two operators that the base's own check refuses. Its values stage
(`crates/deep-canvas-effects/src/values.rs`) bounds each step by intervals and answers `operator.value` where a step can divide
by zero, normalize a zero vector or leave the f32 range, unless only `vertex_offset` reads that step. An input with no `range` is
taken as any finite f32. So, for any program that keeps that check:

| Graph | Step | Why it was refused | Now |
|---|---|---|---|
| lid | `unit_n`, `normalize@1` of the turned normal | `zero_normalize`: every lane's interval holds 0. No range, `max`, `clamp` or `select` on the lanes proves a turned vector is not zero without bending it | the step is gone. `vertex_normal` takes the turned normal, 0.91 to 1.10 long, and the core normalizes it, as the design says it does |
| lid | `turned_n4`, `ball_n` and `n` | `overflow`, and `divide_by_zero` on `ball_n`: the bind normal, `_lid` and the bone's matrix declared no range | `range` is [-1, 1] on the bind normal, [0, 1] on `_lid` and [-2, 2] on the matrix |
| disc | `away`, the distance to the disc's centre | `overflow`: the bind position declared no range | `range` is [-1, 1] m on it |

The lid's bind position still declares none: only `vertex_offset` reads it, and the check lets those steps be, since the core
clamps the offset. Each range holds what the fixture holds: the arm lies within 0.66 m of its origin, a unit normal's lanes within
1, and a turn's lanes within 1 with an offset of a centimetre, doubled so that rounding stays inside. The criteria, poses,
tolerances, picture names and twin are as they were.

## What was read

- Issue #286 and its oracle page (`doneright/oracles/issues/286.md`): no upstream test checks criterion 3 or 9.
- `node scripts/design-section.mjs --issue 286`: GPU operator; Operator output; Operator output: vertex steps before skinning;
  Asset: skinned playback; Asset: meshes.
- At the base, for call shapes only: `crates/deep-canvas/src/steps.rs`, `crates/deep-canvas-effects/src/check.rs` and `graph.rs`
  (the steps and an operator's fields), `crates/deep-canvas-scene3d/src/geom.rs` (`materials` by named part).
- At the base, for what a composed graph must prove: `crates/deep-canvas-effects/src/values.rs`, and `check/inner.rs`, which
  calls it.
- Suites, read only: `526/gpu/`, `526-redraft-b/`, `527/placements/`, `528/bounds/`, `487/`, `482/strands/`, `419/`, `428/`,
  `1988/glb.ts`.

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each checkbox's text, trimmed, whitespace collapsed (`criterionId` in
`scripts/proof-change.mjs`).

| AC | ID | Tests |
|---|---|---|
| 3 | `#286.30c8f7b6` | `ac3-bind-disc.test.ts` (2). With no operator, the elbow stands at 0°, 45° and 90° at 0, 1 and 2 s, from the evaluated bones. With the disc's operator, every judged forearm vertex shows at each of the three angles what its bind position says: the disc within 2 cm of the point, plain skin outside. Twin `disc_posed_position` fails that, naming the vertex at the disc's centre at 45° and at 90° |
| 9 | `#286.eac24c4e` | `ac9-taste.test.ts` (2). With no operator, the head stands turned 40° and tilted 20° and the closure bone goes from 0 through 0.5 to 1 at the frames the pictures show. The run checks the same poses, then writes six pictures and a recording to `docs/evidence/286/redraft2-ac3/`, prints their SHA-256 and reads the owner's call |

## Fixtures

All built in code, none committed.

- **The arm** (`forearm.ts`): one skin of 9,295 vertices on two bones, `upper_arm` and its child `forearm`, 28 cm below it. The
  elbow turns about z, the axis the flat view looks along, so the disc faces the camera at every angle. Clip `bend`: 0° at 0 s,
  45° at 1 s, 90° at 2 s and at 3 s.
- **The judge.** The disc is centred on the skin 12 cm below the elbow. The forearm vertices judged lie 6 to 22 cm from the
  elbow, face the camera within 60° and lie more than 2 mm from the disc's edge: 689 vertices, 55 of them inside. Each is
  projected from `items/arm/skinned` at that frame, and the linear pixel it lands on (1 mm wide) is read. The disc is red and
  the skin green, unlit, so a pixel is one, the other or neither. Nearest to the disc's centre first, at most 8 failures an angle.
- **The eye** (`eye.ts`): the issue's ball, radii 12, 10 and 11 mm, as three parts (sclera, iris, pupil), and a lid patch on the
  ball scaled by 1.1, all skinned to `head`. The bone `closure`, a child of `head` that no vertex is weighted to, turns 90°
  about x from 0 to 2 s and holds to 3 s, so its `rest_relative` matrix is the lid's turn. The operator takes each lid vertex
  to the space where the ball is a unit sphere, multiplies by that matrix and takes it back, and turns the normal with it. It
  leaves the normal's length to the core.

## The taste call

`TASTE.json` in this folder, written when the owner answers:
`{issue: 286, criterion: "#286.eac24c4e", verdict: "looks_right" | "looks_wrong", who, when, screenshots: {<name>: <sha256>}}`,
naming `eyelid-closure-0.png`, `eyelid-closure-0.5.png`, `eyelid-closure-1.png`, `forearm-elbow-0.png`,
`forearm-elbow-45.png`, `forearm-elbow-90.png` and `eyelid-closing.apng`. Without it, or made on other pictures, the test reads
INCONCLUSIVE.

## Surfaces invented here

- `disc_posed_position`, the planted program `deep-gpu run --planted` takes: the operator's pixel steps read the posed position
  where they ask for the bind position. The name is the first draft's.
- An operator with `vertex_space: 'bind'` and only pixel outputs is admitted, and its pixel steps read `{from: {bind:
  'position'}}`.
- An input from `{bind: …}`, `{attribute: …}` or `{bone: …}` takes `range`, as every input does at the base.
- `_lid` is a SCALAR float accessor. The ball's parts carry it too, as 0, so it is there whether a check reads the item's
  attributes by part or as a whole.
- A bind-space operator applies to the one part of a mesh asset whose material names it, through `materials: {lid: …}`.

## How to run

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run tests/acceptance/286-redraft2-ac3 \
  --testTimeout=3600000 --hookTimeout=3600000
```

Each file builds `deep-gpu` through `scripts/lease` and draws on macOS's Metal device; elsewhere it reads INCONCLUSIVE.
