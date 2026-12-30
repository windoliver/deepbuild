# #1059 blind acceptance tests: the state table `anim.states@1`

Written blind from issue #1059, the design sections it links and the base commit `d9bef6de06`. No implementation of #1059 existed or was read, and no other branch, worktree, pull request or session was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- Issue #1059: Scope, its seven criteria, Proof, Oracle, Depends on and its suggested first sample.
- `docs/canvas-primitives.md`: One clock, pure evaluation (its outline and the closed function list), `start_on` and `switch` (a second change inside a span freezes the mix in flight and fades it out as one; weights a pure fold summing to 1 with no normalizing; a channel that can't blend takes the newest choice's value from the change's flick), Placement: order-free mix (base + Σ wᵢ (vᵢ − base), the bind pose a bone's base, mix before replace and add).
- At the base, for surfaces only: `crates/deep-show/src/main.rs` (`read_line`, the scenario's `planted`), `crates/deep-show/src/frames.rs` (`eval`), `crates/deep-show/src/packs.rs`, `crates/deep-gpu-layer/src/main.rs` (`--planted`, `Planted::parse`), `crates/deep-gpu-layer/src/view3d_args.rs` (`evaluate` paths `items/<id>/…`), `scripts/proof-runs.mjs` (`twinsOf`, the twin overlay), `scripts/twins-lint.mjs`, `scripts/proof-change.mjs` (`criterionId`), and the suites `926/blend`, `926/phase`, `544`, `527/placements`, `526/gpu`, `467`, `2038` and `1832`'s README, whose helpers this suite imports.
- The Oracle page (`doneright/oracles/issues/1059.md` in DeepBuildAI/deepbuild) can't be reached from this machine, and the local oracle archive predates #1059. **The oracle lane is BLOCKED on access to that page**; no oracle folder is written. Unblock: give the blind job a copy of that page at its pinned commit.

## Criteria, tests and twins

| Criterion | ID | Tests | Planted twins |
| --- | --- | --- | --- |
| AC1 the expansion, the cross-fade and the one-shot's start | `#1059.c321e6a3` | `ac1-expansion-and-start.test.ts`: the listing test; the cross-fade and start test | `states_one_shot_late` |
| AC2 a second change inside the fade | `#1059.118818e5` | `ac2-second-change.test.ts` | `states_fade_dropped` |
| AC3 a replace one-shot's influence and its end | `#1059.17d9bb1f` | `ac3-replace-one-shot.test.ts` | `states_one_shot_holds` |
| AC4 an add one-shot over a state | `#1059.0966f86e` | `ac4-add-one-shot.test.ts` | `states_mix_normalized` |
| AC5 a bool channel takes the newest state | `#1059.a59d7573` | `ac5-visible-channel.test.ts` | `states_largest_weight` |
| AC6 a seek gives what play gives | `#1059.d3ba256f` | `ac6-seek-step-309.test.ts` | `states_fade_from_seek` |
| AC7 the taste call | `#1059.d4e3c62b` | `ac7-taste.test.ts` | none |

Every test title starts with `ACn #1059.<id>`.

## The planted wrong programs the implementation must provide

Each twin is `twins/<name>/lines.json`, two line edits against files at the base, so the tests themselves never name a planted program:

- `crates/deep-gpu-layer/src/main.rs`: `let (mut backend, mut planted, mut planted_name) = (Backend::Gpu, None, None);` becomes `(Backend::Gpu, Planted::parse("<name>"), Some("<name>".to_string()))`, as if `deep-gpu run --planted <name>` were given.
- `crates/deep-show/src/main.rs` (`read_line`): the parsed input is made `mut` and gets `planted: "<name>"`, as if the scenario named it.

So the implementation must make `Planted::parse` in deep-gpu and deep-show run's `planted` both accept each name below (deep-show may accept it and do nothing beyond what the listing shows), and do exactly this wrong:

- `states_one_shot_late`: each one-shot placement starts one frame (one 60 Hz step) after its occurrence's flick.
- `states_fade_dropped`: at a second change inside a switch span, the mix in flight is dropped, not frozen: the old states go to 0 at once and the new state fades in from the previous newest state alone.
- `states_one_shot_holds`: a one-shot's influence doesn't fall over the last `fade` of its clip; it holds its clip's last pose at influence 1 after its end.
- `states_mix_normalized`: the mixer divides each bone's mixed and added sum by the total weight of what it combined.
- `states_largest_weight`: a channel that can't blend takes the value of the state with the largest weight, not the newest state's.
- `states_fade_from_seek`: a seek rebuilds a fade in flight as if its change were at the seek point, so a seek to step 309 shows state 0 at weight 0.

## The fixture

- `rig.ts` builds a skinned rig in code: `hips` (root, 1 m up), `spine` (0.3 m above it) and five gauge bones on the hips at zero offset: `g_idle`, `g_moving`, `g_jump`, `g_attack`, `g_clock`. Every clip keys every gauge: its own state's gauge at (1, 0, 0), the rest at 0, so under the order-free mix a gauge's local x is its state's weight (walk and run both key `g_moving`, so state 1's weight is their sum whatever the speed blend). `attack` (0.5 s) holds `g_attack` at 1 and moves `g_clock` x from 0 to 0.5 over its span, so `g_clock ÷ g_attack` is the attack clip's local time. Spine angles about x: idle 0°, walk 8–12°, run 20–26°, jump −15°, attack 40°, `lean` 20°, and `nod` 0° at its first frame and 10° from 0.1 s on.
- `programs.ts` hand-assembles the logic item `brain` with #544's assembler: writes `speed` (f64, `interpolate: linear`) and `state` (i32), and emits kind `attack` (no fields). The first fixture: state 1 until step 300, 2 from 300, 0 from 306, speed 2.1, an attack at step 400. AC1's cross-fade uses the same with one change, 1 to 2 at step 300. AC4: state 0 throughout, an attack at 400. AC7's tour: idle, walk (speed 1.4) from 120, run (2.8) from 240, jump from 360, idle from 480, an attack at 540.
- The references in `helpers.ts`, in f64: the weights are the fold `w(k)` = the weights at the last change's step from the changes before it, times 1 − f, plus f on the new state, f = min(1, (k − s) ÷ 12); the one-shot's influence is clamp(min((k − s) ÷ 12, (s + 30 − k) ÷ 12), 0, 1) from its start s.

## How each test reads its criterion

- Frames are read by `deep-gpu run`'s `view3d` at 60 fps, frame k at step k's flick, with `evaluate` listing each bone's `items/walker#<bone>/world` and `items/walker/visible`; a gauge's reading is its world translation x minus the hips'.
- AC1 listing: `deep-show run` with one `deep_show` of the document. Its `expansions` row for `moves` must name kind `anim.states`, list only `placements`, `drivers` and `switch` (seeds, broken-out, derived items and channels empty if listed), one placement each of idle, walk, run, jump and attack, the attack alone carrying `start_on` on `brain.occurrences` of kind `attack`, and non-empty `switch` cases and drivers.
- AC1 play: weights at steps 298 to 313 within 1e-6 of the fold; at steps 400 to 411 the attack's influence within 1e-6 of the reference and, past step 400, its local time (k − 400) ÷ 60 s within 1e-6. Failures name "the attack occurrence at step 400".
- AC2: steps 296 to 331: sums within 1e-9, no step change over 1/12 + 1e-6, every weight within 1e-6 of the fold, and step 309 at 0.375, 0.375, 0.25.
- AC3: `g_attack` at 406, 412–418, 424 and 430–460; at step 460 every bone's world matrix equals, by `Object.is`, the same document's with no one-shot.
- AC4: the spine's angle about x relative to the hips at step 415, 30° within 1e-4°.
- AC5: `items/walker/visible` false at 298 and 299, true at 300 to 305, false at 306 to 311.
- AC6: one `deep-gpu run` with two calls: play 0 to 309, and a session drawing frame 0 then seeking to 309; weights and visible at 309 compared bit for bit.

## Surfaces invented here

- The recipe on a placement as a one-key object, as #926's `blend2`: `placements.moves = {recipe: {"anim.states": {item: "walker", state: "brain.state", from: 0, fade: 0.2, states: {idle: {value: 0, clip: "idle", set: {visible: false}}, moving: {value: 1, blend: {by: "brain.speed", points: [{clip: "walk", at: 1.4}, {clip: "run", at: 2.8}]}, set: {visible: false}}, jump: {value: 2, clip: "jump", loop: false, set: {visible: true}}}, one_shots: {attack: {clip: "attack", on: {list: "brain.occurrences", kinds: ["attack"]}, blend: "replace"}}}}}`. `fade` is a number of seconds. `on` is written as Spawn's and start_on's `{list, kinds}`.
- A state's `set: {<item param>: value}`: the non-blending channel the state's switch case writes; the bool here is the item's `visible`.
- "Step k" is the frame at k ÷ 60 s, and a state the program writes at step k shows from that flick (an i32 is never interpolated).
- Weights read through gauge bones on the order-free mix; no `evaluate` path for a weight is assumed.
- The issue runs on the Spark with no pixels: AC1 to AC6 ask no `capture`, and **view3d's `evaluate` must answer without a Metal device** for them to run there; a reply of `unsupported_platform` reads INCONCLUSIVE, never PASS.
- The issue's suggested first sample (a one-step held pose at 400) is not asserted; AC1's local time at 401 to 411 covers the start.

## The taste call

`TASTE.json` is written by whoever makes the call, never by this job: `{"issue": 1059, "criterion": "#1059.d4e3c62b", "verdict": "looks_right" | "looks_wrong", "who", "when", "maker", "screenshots": {"idle.png", "walk.png", "run.png", "jump.png", "attack.png", "states.apng": <SHA-256>}, "note"}`. AC7 draws them with `view3d` into `target/acceptance/1059/` (frames 60, 200, 300, 420, 552 and every fourth frame to 596 at 15 fps). With no file it fails INCONCLUSIVE; a call on other hashes fails INCONCLUSIVE; `looks_wrong` fails; `looks_right` on this run's hashes passes. No other test reads a picture.

## How to run

```sh
npm ci
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1059 --testTimeout=7200000 --hookTimeout=7200000 --no-file-parallelism
npx tsc -p tests/acceptance/1059/tsconfig.json
```

`lane.json` runs the suite alone, every file slow, none timed. `BASE-FAILURE.txt` says it was not run at the base and what it should print.
