# #1059 blind redraft 6525: AC7, the taste call

This was written blind from issue #1059 (its body only, not its comments), the design section it links (`node scripts/design-section.mjs --issue 1059`: One clock, pure evaluation, with Placement, Placement: order-free mix and `start_on` and `switch`), Logic: occurrences and `logic@1`'s Exports in `docs/canvas-primitives.md`, and the base commit `d9bef6de06`. No implementation of #1059 existed at the base, and none was read. No other branch, worktree, pull request or session was read. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job.

It holds one criterion only, the seventh. A taste criterion has no planted wrong program.

## The criterion

| Criterion | ID | Test |
| --- | --- | --- |
| AC7 Shown to you: screenshots of idle, walk, run, jump and attack of one skinned character, with a recording of the state changes and the blends, and one taste call on them | `#1059.d4e3c62b` | `ac7-taste.test.ts`: `AC7 #1059.d4e3c62b the check run writes the idle, walk, run, jump and attack states of one skinned person and a recording of the state changes and the blends from the renderer's own output, and the recorded call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS` |

## Surface, expected value and pictures, stated before writing

- **Surface.** The check run's own frames. `deep-show run` presents the document with `deep_show`, and its `issues` must hold no error. Then one `deep-gpu run` makes one `view3d` call. It draws 480 frames at 60 fps and 960 × 540 under `tests/acceptance/428`'s `SHOW_LOOK`, with `capture` set to the stills and every second frame, and `targets: ["final"]`. It also evaluates `items/hero#hips/world`, `items/hero#chest/world` and `items/hero#hand_r/world`. Every picture is a `final` PNG that the renderer wrote and named by its SHA-256. The test checks each name against the file's hash before keeping it.
- **Expected value.** `TASTE.json`, beside the test, holds `{issue: 1059, criterion: "#1059.d4e3c62b", verdict: "looks_right", who, when, maker, screenshots: {name: sha256}, note}`, and its `screenshots` name exactly this run's six files with this run's hashes.
  - With no `TASTE.json`, the test fails INCONCLUSIVE.
  - With a call on other hashes, it fails INCONCLUSIVE.
  - With `looks_wrong`, it fails.
  - With `looks_right` on this run's hashes, it passes.
  - Anywhere but macOS's Metal device, it fails INCONCLUSIVE before anything is built or drawn. If `view3d` reports `unsupported_platform` or `gpu_unavailable`, the test reads INCONCLUSIVE too.
  - The test never judges a picture. Its three readings of bone worlds only make sure that each still shows the state it is named for, so a call on it can be made at all.
- **What each picture must show for the call to be possible.** The pictures are written to `target/acceptance/1059-redraft-6525/`.
  - `idle.png` (frame 90, state 0 since step 0): the person stands with both feet planted, arms hanging, breathing. Its right hand must lie less than 0.2 m ahead of its chest.
  - `walk.png` (frame 170, state 1 since step 120, speed 1.25 m/s, the walk point of the blend): a walking stride.
  - `run.png` (frame 290, state 1, speed 3.5 m/s since step 240, the run point): a running stride, with the trunk leaning and the elbows bent.
  - `jump.png` (frame 327, state 2 since step 300, 0.45 s into the jump, past the 0.2 s fade): the person in the air at the apex, knees tucked. Its hips must stand more than 0.25 m above the idle still's.
  - `attack.png` (frame 415, 0.25 s after the `attack` occurrence at step 400, where the one-shot's influence is 1): a right-hand punch at full reach. The right hand must lie more than 0.4 m ahead of the chest.
  - The five stills must be five different pictures.
  - `states.apng` (every second frame of the 8 s, at 30 fps) shows the whole run:
    - idle until 2 s;
    - the cross-fade into walking (steps 120 to 132);
    - the walk blending into the run as speed climbs (steps 180 to 240);
    - the fade into the jump at 5 s;
    - the fade back to idle at 6 s;
    - the attack fading in from 6.67 s and out by 7.17 s, back to idle.

## The fixture

- `character.ts` builds the person: the mesh and skeleton of `tests/acceptance/526-redraft-ac15` (`body.ts`, whose walk the owner's delegated call found right).
  - It has five clips, keyed 60 times a second:
    - `idle`, a 2 s breathing loop;
    - `walk`, that suite's measured gait over one 1.07 s cycle, held in place (the hips' forward travel subtracted);
    - `run`, a 0.72 s in-place running cycle;
    - `jump`, a 1 s crouch, take-off, 0.45 m apex at 0.45 s, landing and recovery;
    - `attack`, a 0.5 s right punch, full reach at 0.25 s, that starts and ends at the idle's arms.
  - Legs with planted feet are solved with that suite's `reached`.
- `brain.ts` hand-assembles the logic program `brain` as WebAssembly bytes, as `tests/acceptance/926/phase/programs.ts` does. At 60 Hz it writes:
  - `brain.speed` (f64, interpolated linearly): 1.25 m/s until step 180, rising linearly to 3.5 m/s at step 240, held after.
  - `brain.state` (i32): 0 until step 120, 1 until 300, 2 until 360, 0 after.
  - One `attack` occurrence (no fields, `a` 1, `b` 0) at step 400, into the emit region at `emits_at`, as Logic: occurrences lays it out.
- `scene.ts` writes the document: a camera at the person's right front, a sky, a sun with shadows, a floor, the logic item, the `mesh.asset@1` item `hero` and the state table, with an 8 s span at 60 fps.

## Surfaces invented here

The issue names the recipe's fields. This suite picks the spellings it leaves open:

- `anim.states@1` is written as an item, `{kind: "anim.states@1", params: {item, state, states, fade, one_shots}}`, as `anim.layer@1` is an item at the base. It is not a placement's `recipe`.
- `state: "brain.state"` names a one-element i32 array. **Open question:** the issue says "element `from` for this item" and gives no field for it. The test names no element, and so reads element 0.
- `fade: 0.2` is a number in seconds, and `blend.points[].at` is a number in m/s.
- A state's `blend` is `{by: "brain.speed", points: [{clip: "walk", at: 1.25}, {clip: "run", at: 3.5}]}`. `jump` has `loop: false`.
- A one-shot's `on` is written as `start_on`'s occurrence filter in #544's suite, `{list: "brain.occurrences", kinds: ["attack"]}`, with `blend: "replace"`.
- The logic item declares `writes: {speed: {type: "f64", interpolate: "linear"}, state: {type: "i32"}}`, laid out in that order at `writes_at` (speed at +0, state at +8), and `emits: {attack: {fields: {}}}`.
- Bone worlds are read as `items/hero#<bone>/world`, as #926's suites read them.

## The taste call

`TASTE.json` is written by whoever makes the call, never by this job. AGENTS.md delegates a taste call: the session judges the run's pictures, records the call as the owner's delegation and attaches the pictures to the PR, and the owner overrules by reopening.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1059-redraft-6525 --testTimeout=7200000 --hookTimeout=7200000 --no-file-parallelism
npx tsc -p tests/acceptance/1059-redraft-6525/tsconfig.json
```

The file builds `deep-gpu` and `deep-show` through `scripts/lease` and draws on the Metal device. So `lane.json` runs the suite alone, with the file slow.

This job was not allowed to build or run anything. The suite has not been type-checked, and it has not been run, at the base or anywhere else.
