# Acceptance tests for #2758: an item its camera leaves out still casts its shadow and shows in water, mirrors and traced light

Written blind, before any implementation, from issue #2758 (its Scope, Fields, ten acceptance criteria and Proof line),
the eight design sections it links (`node scripts/design-section.mjs --issue 2758`), the two issues it depends on (#475,
#178) and the base commit `658b8cd641`. No other branch or worktree was read. The implementer never edits these files; a
dispute goes to this job's blind redraft (AGENTS.md, Proof). `TASTE.json` is the one file anyone adds here, and only to
record the taste call.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2758 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/2758/tsconfig.json
```

Each file builds what it drives through `scripts/lease`: `deep-gpu` with the test seam (`cargo build --locked -p
deep-gpu-layer --bin deep-gpu --features test-seam`) or `deep-show` (`cargo build --locked --bin deep-show
--no-default-features --features full`). `ac9-merge-base.test.ts` also exports `git merge-base HEAD origin/main` with
`git archive` into `target/acceptance-2758-base/<sha>/` and builds its `deep-gpu` into that folder's own target. A test
that draws needs macOS's Metal device and reads `INCONCLUSIVE` elsewhere; a run whose adapter grants no ray queries reads
`BLOCKED`, naming what it granted. Nothing here passes unrun.

## At the base

**No test of this suite has run, at the base or anywhere.** Neither binary was built: `scripts/lease` got no build grant
for `deep-gpu` in 60 minutes, nor for `deep-show` in 60 minutes, so neither build started. The suite's own run under the
throttle was never requested, since its fixtures had not been drawn once. `BASE-FAILURE.txt` holds the commands and what
they printed; it holds no failing test.

What did run at `658b8cd641`: `npm ci`; the type check, exit 0; and, in plain Node on made-up frames, the functions that
judge AC1, AC3 and AC5. They find nothing wrong with equal frames, and name `noon_sun`, `mirror_floor`, `pond` and the
ball when the shadow, the reflection or the ball's own pixels are the ones that differ.

What the base's source says each test would meet, read and not observed:

- AC1–AC5 and AC9: `camera@1` has no `leaves_out` (`crates/deep-canvas/src/kinds.rs`), and nothing found in the scene
  reader refuses an unknown camera field, so a frame through camera A should still draw the ball. AC9's byte comparison is
  the base against itself; there only its control fails, that leaving the ball out draws another frame.
- AC6, AC7: clearance and the occluded share read every solid (`crates/deep-canvas-loop/src/paths.rs`, `occluded.rs`), so
  camera A should read as camera B does.
- AC8: `deep_show` should refuse the field on any camera as `unknown_field`. A 2D camera is therefore refused already, and
  that test fails at the base only through its control, the 3D yard that must be presented.
- AC10: INCONCLUSIVE, with no `TASTE.json`.
- Every twin: neither program knows the name, `deep-gpu` answering `bad_input` and `deep-show` reading no such scenario.

### Not checked at the base

Each of these is an assumption about the base that a first run settles. Where one is wrong, the fixture is to blame, not the
implementation.

| Fixture or reader | What nobody has seen yet |
|---|---|
| The yard through A and B | That it draws; that the shadow's core is darker than 0.8 of the frame with the ball removed; the picks at the frame's center |
| Mirror floor and pond | That the `reflection` target has the frame's own size, and the ball's mirrored image differs from the background by more than 0.02 in a channel over 95% of its core |
| Traced yard, rays | `receipt.light: "rays"` for `render_back` with this light policy |
| Traced yard, final | That it passes a final's own match to the raster frame (each item's overlap at least 0.99, exposure within 0.33 EV) at 240 × 180, without which it is refused as `failed`; its time at 1,024 samples |
| `draws` rows (AC9) | That `mesh` and `material` hold the same values for the ground and the card with and without the ball, which the row-by-row comparison needs |
| `insideBall`, `crateBehindBall` | That `camera.framing` takes them; that the row passes once the ball is out of the way; that B's share is exactly 1 |
| Yard and flat page in `deep_show` | That both are `presented` with no error before the field is used |
| Merge base export | That its `deep-gpu` builds inside `target/acceptance-2758-base/` |
| The walker by the pond | How the renderer draws it. Only a throwaway ray marcher showed the framing |

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each criterion's text. Each test's title starts `AC<n> #2758.<id>`.
`twins.json` maps each criterion whose text plants a wrong program to its name.

| AC | ID | File | Tests, and the wrong programs they fail on |
|---|---|---|---|
| 1 | `#2758.81dab0bf` | `ac1-picture.test.ts` | The yard through camera A, 1 m from the ball: no pixel of the ball in the `ids` target; outside the ball's silhouette grown by 2 px (from the frame with `leaves_out: []`) the `final` and `linear` targets are that frame's bytes; and the ground the ball hides from the sun is darker than with the ball removed. Twin `leaves_out_drops_shadow_casters` fails naming the light `noon_sun` |
| 2 | `#2758.7d4434fb` | `ac2-card.test.ts` | The red card's pixel count in the `ids` target through camera A equals its count with the ball removed, and `leaves_out: []` hides part of it |
| 3 | `#2758.21879980` | `ac3-mirrors.test.ts` | On a mirror floor at strength 1 and on a calm pond: AC1's comparison with the `reflection` target added, and the ball's mirrored image is there, against the frame with the ball removed. Twin `leaves_out_reaches_mirrors` fails naming the mirror, `mirror_floor` and `pond` |
| 4 | `#2758.999efbd8` | `ac4-other-camera.test.ts` | Camera B's `final`, `linear` and `ids` hashes with camera A's `leaves_out` as `[]`, `["ball"]`, `["walker"]` (a collection holding the ball) and `["ball", "card"]` are those of the yard without the field; a click at the ball's center picks the ball through B each time, and through A the ball with `[]` and the card with the ball or its collection left out |
| 5 | `#2758.b360cc19` | `ac5-rays-and-final.test.ts` | Ground beside a metal mirror floor, with rays on (`render_back`, `receipt.light: "rays"`) and in a final (`receipt.final.samples: 1024`, `denoise: "none"`): AC1's comparison, the shadow on the ground and the ball in the mirror floor, each against the frame with the ball removed. Twin `leaves_out_masks_every_path` fails on the final naming the light `noon_sun` |
| 6 | `#2758.8c86fe91` | `ac6-clearance.test.ts` | Cameras A and B both at the center of the ball, a kept crate 4 m ahead, `camera.framing` with `clearance: 0.2`: A's row passes with a clearance reading, none of them the ball's or under 0.2 m, and A's frame holds the crate's pixels as with the ball removed; B's row fails `clearance`, naming the ball. Twin `leaves_out_by_any_camera` must itself read PASS for camera B, and the check then fails on it naming the ball |
| 7 | `#2758.15babd71` | `ac7-occluded-share.test.ts` | A kept crate wholly behind the ball: `results[].occluded[]` reads share 0 with no occluder through camera A, and share 1 with the occluder `ball` through camera B |
| 8 | `#2758.c5728425` | `ac8-refusals.test.ts` | `deep_show` presents a yard whose `leaves_out` names the ball and a collection; one naming `ghost_ball` is refused with `ref_unresolved`, naming it; and a `film` document's camera with the field is refused by an error naming `leaves_out`, where the same document without it, and the 3D yard with it, are presented |
| 9 | `#2758.b3e8cc12` | `ac9-merge-base.test.ts` | The yard through A and B, the mirror floor, the pond, the frame with rays and the final draw the merge base's `final`, `linear` and `ids` hashes both without the field and with `leaves_out: []`, and the yard with the ball left out doesn't; and with `counts: true` a frame whose camera leaves out the ball, given a `hidden_view`, lists no `draws` row of the ball, its rows being those of the yard with the ball removed |
| 10 | `#2758.268cc622` | `ac10-taste.test.ts` | Writes `docs/evidence/2758/walker-own-eyes.png` and `walker-onlooker.png` from the renderer's own output and prints each SHA-256; reads `TASTE.json` (`issue`, `criterion`, `verdict: "looks_right" \| "looks_wrong"`, `who`, `when`, `screenshots: {<file>: <sha256>}`). Without a call on exactly those pictures it reads INCONCLUSIVE; `looks_wrong` fails |

## Assumed surfaces

The tests read nothing else that the base lacks.

1. **The field**: `leaves_out` in a `camera@1` item's `params`, a list of item IDs and collection names, `[]` by default.
   `deep-gpu run`'s `view3d`, `deep_show` and `camera.framing` all read it from the document.
2. **Which camera a frame draws through**: the document's own `camera`. One document holds `cam_a`, which has the field,
   and `cam_b`, which doesn't; the tests switch `camera` between them.
3. **The unresolved ID**: an error-severity issue in the `deep_show` reply's `issues` with `code: "ref_unresolved"` whose
   `path`, `ids`, `what` or `actual` holds the ID, and an `outcome` other than `presented`.
4. **The 2D camera**: an error-severity issue whose `path`, `ids`, `what` or `actual` holds `leaves_out`, with any code,
   and an `outcome` other than `presented`.
5. **Draw counts**: a left-out item has no row in a frame's `draws` (`color`, `hidden_depth` and `hidden_view` passes),
   the only per-item count the base's `counts: true` gives. The base counts no depth prepass and no triangles there.
6. **A final's `ids` target** is the rasterized object-ID pass, as at the base, and a left-out item is missing from it.

## Planted names

`deep-gpu run --planted <name>`:

- `leaves_out_drops_shadow_casters` (AC1): an item the drawn camera leaves out is dropped from the shadow maps too.
- `leaves_out_reaches_mirrors` (AC3): a mirror's pass and a water part's reflection leave out what their camera leaves out.
- `leaves_out_masks_every_path` (AC5): a final masks the item out of every segment of a path, not out of the first alone.

`deep-show run`, the scenario's `planted` field:

- `leaves_out_by_any_camera` (AC6): the framing check skips every item that any camera of the document leaves out.

## How a pixel is named

Which pixels are the ball's shadow or its reflection comes from the fixture's own geometry, in f64: a ray through the
pixel's center meets the floor at y = 0, and its way on to the sun, or mirrored in the floor, passes within the ball's
0.15 m radius plus 2 cm. A pixel that differs is reported under that name (`the shadow the light noon_sun casts from the
ball on ground`, `the ball's reflection in the mirror pond`), else under the ID the frame holds there. The core is the
pixels within 0.8 of the radius, at least 300 of them. A shadow counts as drawn when 95% of its core is darker than 0.8 of
the frame with the ball removed in every channel, and a reflection when 95% of its core differs from that frame by more
than 0.02 in some channel.
