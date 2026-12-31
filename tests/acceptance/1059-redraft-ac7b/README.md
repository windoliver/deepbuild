# #1059 blind redraft ac7b: AC7, the taste call

Written blind by a job that saw only issue #1059, the design sections it links (`node scripts/design-section.mjs
--issue 1059`: One clock, pure evaluation, with Placement, Placement: order-free mix and the `anim.states@1` paragraph,
and `start_on` and `switch`) and base commit `8beaf7d192`. It covers one criterion, `#1059.d4e3c62b`. The implementer
never edits these files (AGENTS.md, Proof).

## The criterion

| AC | ID | Test | Twin |
|---|---|---|---|
| 7 | `#1059.d4e3c62b` | `shown.test.ts`: "the check run draws the idle, walk, run, jump and attack states of one skinned figure from an anim.states@1 table and records the state changes and blends from the renderer's own output, and the recorded call on exactly those pictures says they look right; with none the run is INCONCLUSIVE, never PASS" | none: a taste call |

- **Surface**: `deep-gpu run` with one `view3d` call, the renderer's own `final` targets captured as PNG, and
  `TASTE.json` in this folder.
- **Expected value**: five stills (`idle.png`, `walk.png`, `run.png`, `jump.png`, `attack.png`) and a recording
  (`states.apng`) written to `target/acceptance/1059-redraft-ac7b/` with their SHA-256 printed; with no `TASTE.json`, or
  one on other hashes, the test fails INCONCLUSIVE; `looks_wrong` fails; `looks_right` on exactly this run's six
  hashes passes.
- **Wrong program**: a run that passes with no recorded call, or on a call made on other pictures; pictures that are not
  the renderer's frames of the table's expansion.

## The fixture

- `figure.ts`: a box-built skinned figure (hips, spine, head with a nose, two arms of upper arm, forearm and hand, two
  legs of thigh, shin and foot; each box weighted rigidly to its bone) facing +z, 1.84 m tall, with five clips:
  `idle` (2 s, a slight sway), `walk` (1 s) and `run` (0.75 s) keyed at the same fractions of their cycle so one
  phase blends them, `jump` (1 s: crouch, apex with the arms up at 0.5 s, landing) and `attack` (0.5 s: the right arm
  winds back and punches forward at 0.25 s, the trunk twisting). The repo held no skinned human asset a test could use
  at the base, so the figure is generated, as `527/mirror` and `926/phase` generate theirs.
- `brain.ts`: a `logic@1` item `brain` at 60 Hz writing `brain.speed` (f64) and `brain.state` (i32, element 0), and
  emitting one `attack` occurrence at step 500. State 0 (idle) to step 119, 1 (walk and run blended by speed) from 120
  to 359, 2 (jump) from 360 to 479, 0 again from 480. Speed is 1.4 to step 239, rises linearly to 2.8 at step 270 and
  holds.
- `scene.ts`: the document places the figure by one `anim.states@1` recipe, `moves`: idle (0), moving (1, a blend by
  `brain.speed` with walk at 1.4 and run at 2.8), jump (2, `loop: false`), `fade: 0.2`, and the one-shot `attack` on
  `brain.occurrences` kind `attack` with `blend: replace`. A perspective camera at (2.2, 1.35, 2.5) m looks at
  (0, 1.05, 0) m with a 55° field of view on a 480 × 480 frame.
- **The stills**: idle at frame 60, walk at 200, run at 330, jump at 390 (0.5 s into the jump clip, its apex) and
  attack at 515 (0.25 s into the one-shot, at full influence). Each is away from every fade. Before writing them the
  test reads the world positions of the hips, head, hands and feet at each still and requires each inside 85% of the
  frame's half widths, so no picture handed over is empty or cut off.
- **The recording**: every third frame of the 10 s run at 20 frames a second, showing idle to walk, the walk to run
  blend, run to jump, jump to idle and the attack.

## The taste call

`TASTE.json` is written by whoever makes the call, never by this job:

```json
{
  "issue": 1059,
  "criterion": "#1059.d4e3c62b",
  "verdict": "looks_right",
  "who": "…",
  "when": "2026-12-30T00:00:00Z",
  "screenshots": { "idle.png": "<sha256>", "walk.png": "<sha256>", "run.png": "<sha256>", "jump.png": "<sha256>", "attack.png": "<sha256>", "states.apng": "<sha256>" },
  "note": "what the pictures show"
}
```

`verdict` is `looks_right` or `looks_wrong`; `when` is ISO 8601; `screenshots` names exactly the six files with the
SHA-256 the run printed.

## Surfaces chosen here

1. `fade` is written as a number of seconds, `0.2`, as the design's `fade: s = 0.2` reads.
2. The recipe is the placement's `recipe: {"anim.states": {…}}` with no `slots`, as the design writes it.
3. A one-shot's `on` is `{list: "brain.occurrences", kinds: ["attack"]}`, the design's form.
4. The logic item's writes region holds `speed` at 4096 and `state` at 4104, in declaration order; its emit region
   holds the `attack` count at 8192 and its row at 8196 (`544`'s layout).

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run \
  --root tests/acceptance/1059-redraft-ac7b --testTimeout=7200000 --no-file-parallelism
```

`shown.test.ts` builds `deep-gpu` through `scripts/lease` and draws on macOS's Metal device; elsewhere it reads
INCONCLUSIVE. `lane.json` runs the folder alone.
