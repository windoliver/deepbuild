# #149 criterion 5, blind redraft c: seeking equals playing, and no field reseeds

Criterion `#149.75d75ba2`: "Seeking to any time equals playing to it by pixel hash for every field, and no field reseeds with playback".

## What I read

- Issue #149, live (`gh issue view 149`): its scope and its Fields section name six field families: light, paper, line profiles, drawn fills, collection targets and the noise fill on paint.
- The design sections it links (`docs/canvas-primitives.md`: Look `look@1`: light, paper, line profiles, drawn fills; Effect and GPU operator: collection targets; Paint: noise fill; Units and axes; `docs/technical-design.md`: Look, and the seek, scrub and seeded-randomness sentences of Films and figures on the canvas). `design-section.mjs --issue 149` prints nothing for a closed issue, so each section was printed by its anchor.
- `AGENTS.md`.
- At the base, only to find the surfaces: `deep-gpu run`'s `film2d` (`crates/deep-gpu-layer/src/film.rs`: `from`, `frames`, `fps`, `hash`) and `view3d` (`view3d_args.rs`: `doc` as a path, `look`, `size`, `from`, `frames`, `fps`; each row's `pixel_hash`), and the field shapes as the product reads them (`crates/deep-canvas-drawn/src/spec.rs`; how 2D and 3D items name a look's fill or line and a noise fill, a collection and a pass's target input). Conventions for building and driving `deep-gpu` came from `tests/acceptance/430` and `166`.

## Surfaces driven

- `deep-gpu run`, built by the suite with `cargo build --locked --bin deep-gpu` and copied out of `target/`.
- `film2d` for the 2D drawing look, `view3d` for the 3D drawing look. Play is a call from frame 0; a seek is a call whose `from` is a later frame, opened with nothing drawn before it.
- Each test runs two processes: one plays every family's film, the other opens every seek, the still films and the films without the family's fields. A seek is never in the process that played.

## Fixtures (`fixtures.ts`)

- The looks start from the shipped `clean` look, read from `crates/deep-canvas-marks/looks/clean.json` as the product reads it (`basis: drawing`, its roles and palette), with a line `nib` and fills `body`, `ink_f`, `wash_f`, `spat_f`, `hatch_f` declared plain. Each family's look adds that family's fields:
  - light: `dir`, `elevation`, two rims (one on the `puppets` collection with its own `dir`), `cast`, `weight`, `relief` from the tooth over a toothed paper, and a backlit screen (`back`: lamp `lamp`, `puppets` at transmission 0.5);
  - paper: a laid tooth, every age mark (folds, creases, stains, foxing, plate mark, craquelure, tarnish, tape, seeded by the document), `anchor: world`, `zoom: crossfade_octaves`, and `pressure` on a line and two fills;
  - line profiles: every profile field (tapers, swell, flick, overshoot, breaks, double, dry tail, seed), `dry` and `pressure` on the line, and `strokes` with `dry` on the `puppets` collection;
  - drawn fills: ink (coverage, starve, pinholes, streaks, spread, ragged edge, an offset), wash (pool, granulation, blooms, bleed, wet in wet, oversize, resist by `puppets`), spatter, and hatch (follow outline, passes by tone, stipple, minimum width);
  - collection targets: the plain look, and a composed `gpu.pass@1` that reads the `puppets` collection's `pressure` target (in 2D a group's pass around the puppet; in 3D a pass in the effects chain);
  - noise fill: the plain look, and the cloud's paint a fractal noise fill with a cycle of 4 turns, a ramp of three look roles, anchored to the world.
- 2D document, 192 × 108 under an orthographic camera: a noise or flat cloud, a washed rect, the puppet (in group `medium`) with fill `body` and line `nib`, a hatched disc, an inked rect, a spattered rect, a curve in `nib`, and a lamp. 3D document, 192 × 108 under a perspective orbit camera: the same parts as solids (boxes, a sphere) on a floor, and a `mark.line@1` in `nib`.
- Moving films: over 0.5 s the camera pans and zooms (2D) or orbits (3D), the puppet walks, the lamp moves, and in the noise family the noise's `evolution` turns 180°. Still films: the same documents with no channels.
- No fixture is a status role; no field names a status color.

## What each test asserts

`seek-equals-play.test.ts`, one test per look, each over all six families at 24 fps:

1. The played film (frames 0–9) moves: frames 0 and 9 differ.
2. Seeks opened at frames 4 and 7 and played on to frame 9 give each frame the played frame's pixel hash.
3. The still film plays the same pixel hash at frames 0–3: no field reseeds with playback.
4. The still frame differs from the same frame without the family's fields, so they are drawn and the comparison is about them. The frame without them keeps what the family leans on: for light, line profiles and drawn fills the same toothed paper (`supportLook`), so a family whose own fields drew nothing can't pass on the paper's difference; for paper the plain look; for the noise and collection-target families the same look and the document without the noise fill or the pass.

Each failure names the family and the look.

## Wrong programs it fails

- A field seeded by a frame counter since the film opened, by the wall clock or by the process: a seek's first frame draws another pattern than the played frame (2), and a still film changes between frames (3).
- A field that keeps state from an earlier frame (an accumulating wash, a spread carried forward, a noise phase integrated frame by frame): the seek has no earlier frame to carry, so its frames differ (2).
- A field that reseeds as playback runs, with nothing moving: (3).
- A family whose fields aren't drawn in a look, which would make the comparison vacuous: (4).
- A frozen clock that draws every frame at time 0: (1).

## Planted twins

The issue names no planted program for this criterion, and the base reads none for it (its #149 plants, `ink_fill_flat` and `rim_keeps_first`, are criteria 1 and 11's), so there is no `twins.json`.

## Running

```
scripts/lease npm ci
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/149-redraft-ac5c
```

On anything but macOS the tests are INCONCLUSIVE, never PASS: the GPU layer draws on the Metal device.
