# #149 AC5, blind redraft b: seeking to any time equals playing to it, for every field family, in 2D and in 3D

Criterion `#149.75d75ba2`: "Seeking to any time equals playing to it by pixel hash for every field, and no field reseeds
with playback". Written blind from the issue, the design sections it links and base commit `fe2f7046` (main), by a job
that saw no plan, diff, pull request or notes on this work, and no earlier draft of this suite.

## What was read

- Issue #149, live (`gh issue view 149 --repo windoliver/deepbuild`): its scope and its Fields section, which names the
  field families: light, paper, line profiles, drawn fills, collection targets and the noise fill.
- The sections it links, by `node scripts/design-section.mjs <doc>#<anchor>` (the issue is closed, so `--issue 149`
  reads BLOCKED): `docs/canvas-primitives.md` Look `look@1`: light, paper, line profiles, drawn fills; Effect and GPU
  operator: collection targets; Paint: noise fill; Units and axes. `docs/technical-design.md` Look; Films and figures
  on the canvas.
- `AGENTS.md`.
- At the base, for surfaces only: `crates/deep-gpu-layer/src/{calls,film,view3d,view3d_args}.rs` (`film2d`: `doc`,
  `look`, `fps`, `from`, `frames`, `hash` and each frame's `pixel_hash`; `view3d`: a document path, `look`, `size`,
  `fps`, `from`, `frames` and each frame's `pixel_hash`), `crates/deep-canvas-drawn/src/spec.rs` (how each family's
  fields are written in a look and in a paint), `crates/deep-canvas-marks/src/drawn.rs` (a paint names a look's fill by
  `paint.fill.fill` and its line by `paint.stroke.line`; a lamp is any item), `crates/deep-canvas-scene3d/src/look.rs`
  and `scene/rest.rs` (a 3D drawing look reads the same fields; `mark.line@1` names a line),
  `crates/deep-effects-render/src/drawn.rs` and `crates/deep-groups-render/src/groups/passes.rs` (a pass reads a
  collection's target through an input `texture: target {collection, output}`; in 2D through a group's `passes`),
  `crates/deep-gpu-layer/tests/drawn_live.rs` (a 2D document's shape), and, for conventions, `tests/acceptance/{166,
  430,462,464,1719,5244-redraft-c3}` (building deep-gpu, its JSON-lines protocol, camera and channel shapes, a
  composed `gpu.pass@1`).

## The surface driven

`deep-gpu run` (one JSON line in, one out), built by the test file with `cargo build --locked --bin deep-gpu`
(`CARGO_INCREMENTAL=0`, `CARGO_PROFILE_DEV_DEBUG=0`, the pinned toolchain added to PATH) and copied out of `target/`.

- 2D: `{"call": "film2d", doc, look, fps: 12, from, frames, hash: true}`; each frame row's `pixel_hash`.
- 3D: `{"call": "view3d", doc: <path>, look, size: [320, 180], fps: 12, from, frames}`; each frame row's `pixel_hash`.
- Play is a run from frame 0 for 24 frames (2 s at 12 fps). A seek is a run that opens at a later frame (`from: n`,
  one frame). For each family, one process runs the play first and then the seeks to frames 23, 13 and 6, latest
  first, so each seek follows a later time drawn in the same process, and last one frame of the same film without the
  family's fields.

## Fixtures

The look is the shipped drawing look `notebook_pencil`, read at test time from
`crates/deep-canvas-marks/looks/notebook_pencil.json` as the product reads it (its roles `ground`, `ink`, `muted`,
`accent`, `rule`, `margin`, its palette names, its line `line` and fill `fill`, its paper ground), with each family's
fields added as the issue writes them. Each family has an original subject, 320 × 180, and something that moves over
the 2 s: a channel on an item's `at/pos/0`, the 2D camera's `view_width` and target, or, in 3D, the camera's orbit
azimuth (10° to 70°).

| Family | Fields set | 2D subject | 3D subject |
| --- | --- | --- | --- |
| light | `light: {dir, elevation, rim: [two, each with its dir], cast, weight, relief, back: {lamps, transmission}}` | a lantern moving behind a paper boat; the sail in a collection at transmission 0.5 | a lantern beside a crate and a drum |
| paper | `ground.paper`'s `tooth`, `age` (every mark), `anchor: world`, `zoom`; `pressure` on the line and the fill | a tide chart under a camera push and pan | a tide marker on a plinth |
| line profiles | a line with `profile` (taper, swell, flick, overshoot, breaks, double, dry tail, seed), `dry`, `pressure`; `strokes` with `dry` | a heron's neck in one line, wading | the neck as a `mark.line@1` |
| drawn fills | `ink` (every field, with an `offset`), `wash` (every field, resist by a collection), `spatter`, `hatch` (follow, by tone, stipple, min width) | three plums in a hatched bowl, two rolling | three plums in a bowl |
| collection targets | a `gpu.pass@1` whose input is `texture: target {collection: rays, output: pressure}`, adding warmth where the rays press | a sun and two rays in a group whose pass is that operator, rising | a sun and a post, the pass in the effects chain |
| noise fill | `paint.fill.noise` (turbulent, every field, `cycle: 4`, a three-role ramp, world anchor), its `evolution` keyed 0° to 720° | smoke over a chimney, drifting | smoke over a chimney |

The film without the family's fields is the same document under the look without them; for the collection targets the
document without the pass, and for the noise fill the smoke with its plain role.

## What each test asserts

`seek-equals-play.test.ts`, one test per look, each collecting every family's failures and naming the family:

- `AC5 #149.75d75ba2 in a 2D drawing look, …` (`film2d`) and `AC5 #149.75d75ba2 in a 3D drawing look, …` (`view3d`):
  for each of the six families, frames 23, 13 and 6 opened by a seek have the played frames' pixel hashes; frames 6
  and 23 played differ (the film moves); and frame 13 without the family's fields has another hash (the fields draw).
  A refusal of any call fails, naming the family and the reply.

## Wrong programs it fails

- A field seeded from the count of frames played, from a counter kept across calls in one process, or from wall time:
  the seek, opened after a later frame was drawn, draws another picture.
- A field whose motion (a noise phase, a lamp's light, a wash's bloom) is integrated frame by frame rather than read
  from t: the seek skips the frames that integrate it.
- A field kept from an earlier frame (paper, a target, a fill cached without the frame's time in its key): the seek has
  no earlier frame, or has a later one.
- A fixture that proves nothing: a still film, or a family whose fields never reach the picture, fails rather than
  passing on equal hashes.

No planted fault is named for this criterion, and the base reads none for it (its #149 plants are a rim and an ink fill
for other criteria), so there is no `twins.json`.

## Run it

```sh
scripts/lease npm ci   # once in a fresh worktree
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/149-redraft-ac5b
```

It runs alone (`lane.json`): it builds deep-gpu into the shared target folder and draws on the Metal GPU. Off macOS
each test fails with `INCONCLUSIVE:`, never passing. `BASE-RUN.txt` holds one run at the base.
