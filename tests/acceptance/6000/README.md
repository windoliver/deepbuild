# Acceptance tests for #6000: an item a camera holds draws in a depth and field of view of its own, lit by the scene

Written blind, before any implementation, from issue #6000 (its Scope, Fields, design line, eight acceptance criteria and
Proof line), the eight design sections it links (`node scripts/design-section.mjs --issue 6000`) and the base commit
`708434bda8`. No other branch, worktree or pull request was read. The implementer never edits these files; a dispute goes
to this job's blind redraft (AGENTS.md, Proof). `TASTE.json` is the one file anyone adds here, and only to record the
taste call. `helpers.ts` starts from `tests/acceptance/2758/helpers.ts`, copied and cut down.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/6000 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6000/tsconfig.json
```

Each file builds what it drives through `scripts/lease`: `deep-gpu` with the test seam, or `deep-show`.
`ac7-merge-base.test.ts` also exports `git merge-base HEAD origin/main` with `git archive` into
`target/acceptance-6000-base/<sha>/` and builds its `deep-gpu` into that folder's own target. A test that draws needs
macOS's Metal device and reads `INCONCLUSIVE` elsewhere. Nothing here passes unrun.

**No test of this suite has run, at the base or anywhere.** `BASE-FAILURE.txt` says what the base's source suggests each
would meet.

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each criterion's text. Each test's title starts `AC<n> #6000.<id>`.
`twins.json` maps each criterion whose text plants a wrong program to its name.

| AC | ID | File | Tests, and the wrong programs they fail on |
|---|---|---|---|
| 1 | `#6000.bd9dafae` | `ac1-wall.test.ts` | Camera at 90°, a wall 0.25 m ahead, the 0.1 × 0.1 × 0.6 m box reaching 0.55 m: its pixels in the `ids` target are the ones it has with the wall taken away, none lost and none gained. Twin `held_tests_scene_depth` fails naming `held_box`, the pixels lost and how many it had |
| 2 | `#6000.969cad19` | `ac2-zoom.test.ts` | At 90° and at 30° the box has one set of `ids` pixels while the ground's count changes. Twin `held_draws_through_camera_fov` fails naming `held_box`, and its far end grows 3.73 ± 0.25 times across |
| 3 | `#6000.0d37a937` | `ac3-shading.test.ts` | Camera and `held.fov` both 60°, the sun and the sky's ambient light on and only the sky behind the box: its `ids` pixels, and the bytes of `final` and `linear` under them, are those of the same box as a plain item at the same world pose. Sun the only light, a roof overhead: the box's pixels are those with the sun left out, and with the roof taken away they aren't. Twin `held_skips_shadow_maps` fails naming `noon_sun` |
| 4 | `#6000.a7eade61` | `ac4-nowhere-else.test.ts` | Camera turned 45° down: outside the box's silhouette grown by 2 px, `final`, `linear` and `ids` are those of the frame without it; over a mirror floor and a calm pond the whole `reflection` target is too; through `cam_b` the frame is the one without it and holds no pixel of it. Each has its control: the same box as a plain item casts the shadow, shows in both mirrors and shows through `cam_b`, so the fixture can show the fault. Twin `held_casts_shadows` fails naming `noon_sun` |
| 5 | `#6000.71f0bd05` | `ac5-recoil.test.ts` | 20 frames of a 144 Hz display, most of them between steps, seeked backwards and played: equal `at.pos` and equal pictures, each `at.pos` within 1e-6 m of the linear write's value. At t = j ÷ 6 s, j = 0 … 19, a 30 Hz and a 144 Hz display draw one `at.pos` and one picture. Twin `held_eases_logic_per_frame` fails naming `held_box` |
| 6 | `#6000.3543067c` | `ac6-framing.test.ts` | `camera.framing`: a kept crate wholly behind the box reads share 0 with no occluder; the camera 0.25 m from a wall passes `clearance: 0.2` with the box reaching past the wall and 0.05 m from the eye. Twin `framing_counts_held_items` fails both, naming `held_box` |
| 7 | `#6000.810c1255` | `ac7-refusals.test.ts` | `deep_show` presents a yard whose box `cam_a` holds; `held.camera` naming `ghost_cam` or `ground` is refused with `ref_unresolved`, naming it; `held` on a `film` document's item is refused by an error naming `held`, where the same document without it is presented |
| 7 | `#6000.810c1255` | `ac7-merge-base.test.ts` | Seven fixtures with no held item draw the merge base's `final`, `linear` and `ids`, and the wall with a held box doesn't. With `counts` and `cascades`, a held box adds one `held_clear` row and rows of its own 12 triangles to `cam_a`'s frame, changes no shadow map's key, texel or clip, and leaves `cam_b`'s rows as they were |
| 8 | `#6000.584f61ef` | `ac8-taste.test.ts` | Draws the four stills of `docs/evidence/6000/scene.json`, holds that each has items its drawn camera holds and that they have pixels, writes `docs/evidence/6000/held-{wall,roof,open,scope}.png`, prints each SHA-256 and reads `TASTE.json` (`issue`, `criterion`, `verdict: "looks_right" \| "looks_wrong"`, `who`, `when`, `screenshots: {<file>: <sha256>}`). No stills, or no call on exactly those pictures, reads INCONCLUSIVE; `looks_wrong` fails |

## Assumed surfaces

The tests read nothing else that the base lacks.

1. **The field**: `held: {camera, fov, depth}` on an item, beside `at` and `material` and not in `params`, as `hidden_view`
   stands. Most fixtures give `camera` alone, so the drafted defaults (70° and [0.01, 2] m) are the ones drawn.
2. **The camera's frame**: right-handed, +X right in the picture, +Y up in it, and −Z ahead, as Units and axes has 3D and
   as a light's own −Z points. A box centered at z = −0.25 and 0.6 m long so reaches 0.55 m ahead.
3. **`held.fov`** is across the wider side of the frame, as a camera's `fov` is.
4. **The `ids` target and `picks`** name a held item by its ID where it draws.
5. **`evaluate: ["items/held_box/at/pos"]`** reads the item's own `at`, in the camera's frame, as its driver moved it.
6. **Draw counts**: with `counts: true`, a held item adds to the frame's `draws` one
   `{"pass": "held_clear", "of": "held_box"}`, the depth cleared for it, and one or more rows
   `{"pass": "held…", "of": "held_box", "triangles": 12, …}`, one for each time its triangles are drawn. Any pass name that
   starts with `held` will do, and further keys are free. Every other row stays as it is without the item.
7. **The unresolved ID**: an error in the `deep_show` reply's `issues` with `code: "ref_unresolved"` whose `path`, `ids`,
   `what` or `actual` holds the ID, and an `outcome` other than `presented`. On a 2D document any error code will do, if
   one of those holds `held`.
8. **`scene.json`**: `{"stills": {"wall": call, "roof": call, "open": call, "scope": call}}`, each a whole `view3d` call
   without `out`, its `doc` a path from the repository's root. The test sets each call's `targets` to `final` and `ids`.

## Planted names

`deep-gpu run --planted <name>`:

- `held_tests_scene_depth` (AC1): a held item is tested against the scene's depth, so what stands nearer covers it.
- `held_draws_through_camera_fov` (AC2): a held item is drawn through its camera's own projection, not its own `fov`.
- `held_skips_shadow_maps` (AC3): a held item is lit as if no light had a shadow map.
- `held_casts_shadows` (AC4): a held item is drawn into the shadow maps at its world pose.
- `held_eases_logic_per_frame` (AC5): each frame a held item moves a fixed share of the way from where the last frame drew
  it to where the logic array puts it.

`deep-show run`, the scenario's `planted` field:

- `framing_counts_held_items` (AC6): `camera.framing` counts held items, at their world pose, as occluders and as solids its
  clearance measures to.

## Choices where the issue leaves room

- **The look** has `ao: none` and `bloom: none`, and no camera has `dof`; also no tone map, finish, deband or motion blur,
  one sample a pixel.
- **One near plane.** Every raster fixture's camera has `near: 0.01`, a held item's drafted near depth. The box starts
  0.05 m behind the eye, so AC3's two drawings are then clipped by the same plane, and a byte that differs is the shading's.
- **The plain box** of AC3 has `cast_shadow: false`, since a held item casts none; AC4's controls let it cast.
- **AC3's camera looks along the world's axes**, so its world pose is a sum with no rounded turn. A turned camera is AC4's,
  where the held box must share 99% of its pixels with the plain one instead of every byte.
- **AC3's plain box has only the sky behind it.** At the base a pixel has four samples and carries the ID of the first one
  an item covers, so over a ground the plain box's edge pixels depend on that ground, while AC1 and AC2 ask for a held
  box's to depend on nothing behind it. Over the sky the plain box carries every pixel one of its samples covers.
- **"The sun off"** is the document without the sun. That scene has no ground and no ambient light, so a pixel on the box's
  edge blends with a sky no light changes, and whatever differs is `noon_sun`'s.
- **"Naming no camera"** covers an ID that names nothing and one that names an item that is no camera.
- **Recoil.** A shot every 21 steps, written by `recoilProgram()` (WebAssembly bytes) as the f64 `back` with
  `interpolate: linear`; a driver adds it to `items/held_box/at/pos/2`. Back is toward the eye, +Z. 30 Hz and 144 Hz meet
  every 1/6 s, always on a step, so the seek test's times carry the blend between steps.
- **AC6's wall** is as high as the eye and the kept crate shows above it, so only clearance can decide that row. Both
  documents set `held.fov` to the camera's, so the crate is behind the box as drawn and as placed.
- **"Nothing to any other"** is read from `draws` through both cameras and from the sun's shadow maps. The base counts no
  draws of a mirror's pass, so AC4's `reflection` target stands for that.
- **Not tested**, since no criterion asks: a `held` collection, a `depth` other than the default, a channel or a clip on a
  held item, status colors and overlays over it, a probe capture. AC8 does read a held collection's members.

## What no one has seen yet

Checked in plain Node on the fixtures' own geometry, with no build: AC1's box has 30,719 pixels at 480 × 360, 3,800 of them
past 0.25 m. AC2's box drawn through the camera's projection grows 3.73 times across at its far end. In AC4 the box's lowest
corner is 0.06 m above the floor, and beside its grown silhouette its shadow's core has 22,127 pixels and its
reflection's 6,226; the roof stands between the sun and every corner of AC3's box.
At four samples a pixel, AC3's box covers part of 30,435 pixels, and drawn as a plain item over the sky it carries its ID in
all of them; over the ground of the first draft it lost 147. AC4's plain box loses 180 of 23,337 to the floor, inside the 1%
its test allows. All 75 points tried on AC6's crate are behind the box. The recoil program, run in Node, writes the
expected values for 200 steps. The judging functions find nothing wrong with made-up right frames, and name the box, the
count, `noon_sun` and each mirror on made-up wrong ones.

| Fixture or reader | What a first run settles |
|---|---|
| Every raster fixture | That it draws at the base; where one is wrong, the fixture is to blame and not the implementation |
| The roof | That the sun's cascades hold the roof's shadow at the eye, so AC3's box is fully dark under it |
| AC3, byte for byte | That an edge pixel, box and sky, resolves alike when the box is drawn after the scene |
| The pond at `ior: 1.8` | That its reflection of the plain box changes `linear` by over 0.01 on 95% of the core |
| The `reflection` target | That it has the frame's own size |
| The recoil | That a driver reads the scalar `recoil.back`; that 457 frames at 320 × 240 fit the test's time |
| Both framing documents | That the row passes once the held box is left out: the crates' fill, 0.28 and 0.34 by hand, against 0.2 to 0.9 |
| `cascades` | That a map's `key`, `texel_m` and `clip` hold still between two calls of one run |
| The flat page | That it is `presented` before the field is used |
