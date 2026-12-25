# Acceptance tests for #2757: stereographic and equidistant mappings on the camera's lens

Written blind, before any implementation, from issue #2757 (its Scope, Fields, eleven acceptance criteria and Proof line),
the seven design sections it links (`node scripts/design-section.mjs --issue 2757`) and the base commit `82944da9d0`. No
other branch, worktree or pull request was read. The implementer never edits these files; a dispute goes to this job's
blind redraft (AGENTS.md, Proof). `TASTE.json` is the one file anyone adds here, and only to record the taste call.

Read for patterns: `tests/acceptance/{178,457,468,1801,2758,2888,4010,4631}/`.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2757 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/2757/tsconfig.json
```

Each file builds what it drives through `scripts/lease`: `deep-gpu` with the test seam, `deep-show` with the full
features, and for criterion 8 the merge base's `deep-gpu`, from `git archive` of `git merge-base HEAD origin/main` into
`target/acceptance-2757-base/<sha>/`. A test that draws reads INCONCLUSIVE off macOS, and a final reads BLOCKED where the
adapter grants no ray queries. Nothing here passes unrun.

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each criterion's text.

| AC | ID | File | What it reads, and the wrong programs it fails on |
|---|---|---|---|
| 1 | `#2757.c78726ae` | `ac1-grid.test.ts` | Each point's centroid in the `linear` target, real time and final, within 1 px of its place. The same document with `mapping` left out is the camera that draws the flat view: every 30° point must read 78.7 ± 1 px nearer the center, in both |
| 2 | `#2757.53327f32` | `ac2-ball.test.ts` | The ball's axes from its light's second moments, at most 2% apart. The flat document reads 56 ± 1.5% apart; `mapping: "equidistant"` and twin `lens_maps_equidistant` read 14 ± 1.5% |
| 3 | `#2757.2c8609a6` | `ac3-bloom.test.ts` | The 5,000 brightest pixels that the bloom adds around the lamp: axes at most 2% apart. Twin `lens_blooms_flat_view` reads 1.41 ± 0.05 times as long across the spoke as along it |
| 4 | `#2757.3f5b9fd4` | `ac4-focus.test.ts` | The blur that depth of field adds at each ball's edge, at most 1.5 px, real time and final, and `camera.framing`'s `focus_coc_max` readings. The flat document and twin `lens_dof_along_axis` (real time and final) fail naming `ball_50_off` |
| 5 | `#2757.3b75c2e0` | `ac5-pick-overlay.test.ts` | A click at `right_30`'s place picks it, and an overlay anchored to it sits within 1 px of its centroid. Twin `lens_overlay_by_flat_view` sits 78.7 ± 1 px away, naming `point_label` |
| 6 | `#2757.9855c1cb` | `ac6-match.test.ts` | `final.match` at its own limits (IoU 0.99, 0.33 EV) on a ball 40° off. Twin `final_traces_flat_view` is refused naming `kept_ball` and its IoU |
| 7 | `#2757.39b9df62` | `ac7-refusals.test.ts` | `deep_show`'s `outcome` and error issues for each refused document, each beside a twin document that must be presented |
| 8 | `#2757.3f3505e1` | `ac8-merge-base.test.ts` | `final`, `linear`, `ids` and the list of passes of four flat fixtures against the merge base; the mapped lens draws another frame through one resample pass |
| 9 | `#2757.278f18a7` | `ac9-seek.test.ts` | `final` and `linear` hashes at 20 frames of a 300-frame moving shot with depth of field, played once and sought in reverse |
| 10 | `#2757.e570cd17` | `ac10-budgets.test.ts` | The resample pass's median ms over five runs, judged by `scripts/benchmark.mjs` into PASS, FAIL or INCONCLUSIVE; the estimate's pixels with `scene3d.geometry` priced at 10 ns a pixel; the refusal under a tightened `frame_gpu_ms` |
| 11 | `#2757.4ff20276` | `ac11-taste.test.ts` | Six pictures of the castle at 96° into `docs/evidence/2757/`; INCONCLUSIVE without a `TASTE.json` call on exactly those |

`lane.json` runs the suite alone: it shares the GPU.

## Planted names

All five go to `deep-gpu run --planted <name>`; `twins.json` maps them to their criteria. `deep-show` needs none.

- `lens_maps_equidistant`: the resample maps equidistant when the lens asks for stereographic.
- `lens_blooms_flat_view`: the bloom runs on the flat view, before the resample.
- `lens_dof_along_axis`: depth of field takes a pixel's depth along the lens's axis, in real time and in a final.
- `lens_overlay_by_flat_view`: an overlay's anchor is projected by the flat view.
- `final_traces_flat_view`: a final's camera paths leave through the flat view.

Criterion 1's planted camera has no name: the flat view is what the base draws when `mapping` is left out.

## Surfaces expected beyond the issue's text

1. `lens: {mapping}` stands beside `fov` with no `focal_length`, in a `camera@1`'s `params`.
2. The resample pass's name holds `resample`, in `view3d`'s `passes[].name` and in a frame's `passes_ms`.
3. Refusals come from `deep_show` with `outcome: "refused"` and an error issue whose `path`, `ids`, `what` or `actual` names:
   the shot's ID for a shot's `frame`; `fit` for the camera's; `mapping` or `projection` on an orthographic camera;
   `mapping` or `shift` beside a shift; `lens` in a 2D document; `fov` and `68.8` for the 120° lens. No code is asserted.
4. `over_budget`'s `ids`, the top three costs, hold an entry with `lens` in it.
5. `camera.framing` lists a passing item's `focus_coc_max` reading in `results[].paths[]`, as the base does.

## The issue's numbers

Each was worked out again from its formula and none is off: 283.9, 577.8 and 893.1 px; 78.7 px; 14% (θ ÷ sin θ at 50°) and
56% (1 ÷ cos θ); 1.41 (√2 at 45°); 0.32 m; 68.8°; and 1.83, the rectangle that covers the mapped frame at the center's own
texel size. The 96° stereographic frame's own corner lies 54.1° off the axis, inside the 65° limit.

The ball 50° off lies 1,005 px from the center, past the frame's side, so it stands toward a corner. The lamp stands 25°
below the horizontal, which leaves its bloom 150 px to the nearest edge.

## At the base

`BASE-FAILURE.txt` says what ran. The measuring functions in `lens.ts` ran in plain Node on made-up 1920 × 1080 frames:

| Frame | Reads |
|---|---|
| The grid, stereographic | 19 points, the worst 0.02 px off |
| The grid, flat | 18 points misplaced, the 30° ones 78.7 px nearer the center |
| The ball: stereographic, equidistant, flat | axes 0.0%, 13.9% and 55.5% apart |
| A halo: round, planted, 3% off | axes 0.1%, 41.6% and 3.1% apart |
| A sharp ball blurred by a disc of 0.5, 1.5, 3 and 11.5 px | 0.0, 1.6, 3.0 and 11.5 px added |

What the base's source says each test would meet, read and not observed:

- Every document with `mapping` is refused: `lens` without `focal_length` is `out_of_range`
  (`crates/deep-canvas-scene3d/src/lens.rs`). So the right-program tests of criteria 1 to 6, 8, 9 and 11 fail there.
- Criterion 1's flat test and criterion 4's flat checks draw only what the base has, and should pass.
- Criterion 7: the refusals happen for the wrong field, and the mapped perspective cameras that must be presented aren't.
- Criterion 10: the mapped grid is refused before it is estimated, and no pass is named a resample.
- Every twin: `deep-gpu` doesn't know the name.

Not seen by anyone yet, so a first run settles them, and the fixture is to blame where one is wrong: that each flat fixture
is presented and drawn; that a bloom of a lamp 2 cm across at radiance 100 lights 5,000 pixels, evenly enough on the glow's
coarse levels for 2%; that the castle's final traces at 512 samples; and that a final's `passes` list is filled.
