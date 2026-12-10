# Acceptance tests for #5206: a flat view with a drawn look or a composited group draws the camera your input moved

Written blind from issue #5206 (its summary, Scope, two acceptance criteria and Proof line), the design section it
links and base commit `14e7fcca3c` ("Merge pull request #5211 …"), by a job that saw no implementation. No other
worktree, branch or pull request was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

One file per criterion, one test each and the planted twin each criterion names. The expected values are the issue's:
100 ± 0.5 device px for a 100 px drag, 0.5 px for the point under the pointer after a 2× zoom, for a known mark, the
paper's grain under it and a blended group's pixels. The issue gives no number for "its blur keeps its radius in u";
the suite reads it as the blurred edge's 10%-to-90% width in u after the 2× zoom within 1 u of its width before, the
bound #161's AC11 set for a blur radius kept across scales (within 1 px at design size). The planted blur of that kind,
one that keeps its radius in device px, halves the width in u: about 3.4 u apart here. No golden and no reference
picture.

## What was read

- The issue's text, and `node scripts/design-section.mjs --issue 5206`: `docs/canvas-primitives.md` Draw path: GPUI
  or the GPU layer ("A flat view draws at the camera pose the input router latched"). `docs/canvas-primitives.md`
  for the fixtures' fields only: Look `look@1`: paper (`ground.paper`'s tooth and `anchor: page | sheet | world | frame
  = world`: "Paper is a field anchored to the world … so it stays on the page as the camera moves"), Frame and group:
  blend modes, and passes ("The shipped blur is `blur@1 {radius: px ≤ 64}`, which reaches its radius when `grow` is
  unset"). AGENTS.md.
- At the base, for surfaces only: `crates/deep-gpu-layer/src/flat.rs` (`Flat::draw`, its composed branch and
  `composed`, which hands the compositor `options.zoom` and no origin; the Vello branch's `place` and `cut_afresh`;
  `PLANTED`), `live/camera.rs` (the flat `camera` events `{session, pan}` and `{session, zoom, at}` and the pose they
  latch), `live.rs` (the view row's `camera`, `margin`, `encoded`, `drawn`, `final`, `pixel_hash`), `main.rs`
  (`Planted`, `parse`, `composed`, how an unknown name is refused); `crates/deep-groups-render/src/frame2.rs`
  (`on_paper`, `layer`), `groups.rs` (`wants`, `composited`), `groups/passes.rs` (the line where
  `blur_radius_in_device_px` is planted), `lib.rs` (the compositor's `Planted`);
  `crates/deep-effects-render/src/drawn.rs` (`Page::of`: a look's paper is a `sheet` whenever it has one) and
  `drawn.wgsl` (`paper`, `sheet_at`, `tooth_at`: the tooth darkens the paper's role color, which is the grain read
  here); `crates/deep-canvas-drawn/src/spec.rs` (`paper`: what makes a look's ground a paper);
  `crates/deep-canvas-scene3d/src/look.rs` (a look's drawn fields are read only on `basis: drawing`).
- The suites `1548/` (README, `helpers.ts`, `drag-zoom.test.ts`, `lane.json`, fixtures), whose approach this suite
  copies: the same binary, call, events, read-back and coverage-weighted centroid; `161/` (`ac11-internal-scale.test.ts`
  and its helpers: a blurred group's document and the 10%-to-90% edge width); `1561/` (its drawn look fixture);
  `scripts/proof-change.mjs` (`criterionId`) and `scripts/lanes-lists.mjs` (lane files).

## What the base already does, which these tests don't credit

Since #1548 `deep-gpu run`'s `live` call takes the flat `camera` events, latches the pose and reports it on the view
row, and a frame Vello draws alone draws at that pose. A frame that takes the composed branch of `Flat::draw` doesn't:
`composed` hands `frame2::layer` the internal scale as `options.zoom` and no origin, and the paper is laid at page
px, so the read-back frame after a drag or a zoom is the frame before it. `--planted` with either name below is
refused as an unknown name (`{"ok": false, "code": "bad_input"}`).

## Each fixture takes the composed branch at the base

A fixture Vello draws alone would pass at the base and prove nothing, so each one is made to composite, and the base
run shows it does:

- **The paper** (`fixtures/paper-look.json` over `fixtures/mark.json`). The look is #1548's acceptance look on
  `basis: drawing` with `ground: {kind: paper, params: {role: paper, tooth: {kind: cold_press, scale: 8, depth: 1,
  seed: 3}, anchor: world}}`, its paper role a mid grey (`#808080`). A drawing basis is what makes a look's drawn fields
  read at all (`Look3`), a `ground` of kind `paper` with a tooth makes `Page.sheet` some, and `frame2::on_paper` is
  true for any page with a sheet, so `Flat::draw` takes `if paged && (on_paper || self.composited)`. The tooth at full
  depth is the grain the test follows; with no age and no light nothing else marks the paper. The document is
  #1548's known mark, a 20 × 20 u accent square at (120, 120) on a 480 × 270 page.
- **The blended group** (`fixtures/blurred-group.json` on `fixtures/look.json`, #1548's look with no paper, black
  ground). Group `soft` (`group@1 {isolate: true, blend: screen, passes: [blur@1 {radius: 8}]}`) holds one child,
  `block`, a 60 × 40 u accent rect at (100, 100). A pass makes its scope an `Opacity` scope with an effect, which
  `groups::wants`, so `groups::composited` is true for the frame's marks and `Flat::draw` takes the same branch.
  Screen over the layer's empty backdrop and the black ground leaves the group's own colors, so its pixels read as
  they are drawn.
- **At the base**, a probe outside the suite (run once under a test grant on this Mac: each document in a `live` call
  of 4 frames with the 100 px drag at frame 3) read the view rows. The composed branch sets `margin` to 0 and encodes
  every mark; the Vello branch culls to a margin of half the view's long side and, on the drag, shifts its kept strip:

  | Document, look | frame 3 `camera` | `margin`, frames 2 → 3 | `encoded` | Branch |
  |---|---|---|---|---|
  | `mark.json`, `look.json` (no paper; a control) | `{pan: [100, 0], zoom: 1}` | 240 → 340 | 2 | Vello alone |
  | `mark.json`, `paper-look.json` | `{pan: [100, 0], zoom: 1}` | 0 → 0 | 1 (no ground mark: the paper is the ground) | composed |
  | `blurred-group.json`, `look.json` | `{pan: [100, 0], zoom: 1}` | 0 → 0 | 2 | composed |
  | `blurred-group.json` with `soft` reduced to `{isolate: true}`, `look.json` (a control) | `{pan: [100, 0], zoom: 1}` | 240 → 340 | 2 | Vello alone |

  The suite's own base run (below) then reads the pictures: on both fixtures the camera is latched and the read-back
  frame after the drag is the frame before it, the mark, the paper's grain and the group each moved (0, 0).

Each test also guards it on the picture, where the issue's surface is: the paper test is `BLOCKED` when frame 2 shows
no grain around the mark (a grey spread under 2 codes), and the group test is `BLOCKED` when frame 2's blurred edge is
under 3 u wide, 10% to 90% (an unblurred edge is about 1), since then nothing composited.

## The surface under test

One binary, `deep-gpu` (package `deep-gpu-layer`), its `run` subcommand and its `live` call, the path the issue names
(`Flat::draw`'s composed branch in the live view, through the group compositor in `crates/deep-groups-render`). One
scenario line in: `{"out": <folder>, "calls": [<live call>]}`; one answer line out, `{"ok": true, "replies": [...]}`.
Everything below exists at the base except the two planted names.

- **The call.** `{"call": "live", "look": <look@1>, "fps": 60, "frames": 8, "sessions": [{"session": "view", "writer":
  "agent:a", "doc": <payload path>, "size": [480, 270]}], "events": [...], "capture": [1, …, 8]}`, the payload being
  the fixture without `id`, `layers` and each item's `layer`. The session's size is its document's, so at zoom 1 one u
  is one device px.
- **The events**, #1548's: `{"frame": 3, "camera": {"session": "view", "pan": [100, 0]}}`, the 100 px drag, and
  `{"frame": 6, "camera": {"session": "view", "zoom": 2, "at": [200, 120]}}`, the 2× zoom with the pointer at (200,
  120). A page point `p` (u) draws at device px `z × p + [px, py]` for the latched pose `{pan: [px, py], zoom: z}`; a
  pan adds to the pan, a zoom multiplies `z` and keeps the device px under `at` on the same page point. The pose
  applies from that frame's draw on.
- **The read-back.** Each view row's `drawn` and, with `capture`, `final`: the SHA-256 naming a PNG under `out`, the
  frame as shown at the session's size. What the view shows at frame `k` is its last drawn frame at or before `k`.

### Planted programs

Each is reachable only through `deep-gpu run --planted <name>`, snake_case like the binary's other names, and plants a
wrong group compositor (`crates/deep-groups-render`), not a wrong `Flat`. Both leave the latched `camera` on the view
row as it is.

| Name | Criterion | The wrong program | What its failure must name |
|---|---|---|---|
| `composes_old_camera` | 1 | composes a composed frame, paper and marks, at the pose before the event (the pose the compositor drew last), as #1548's `draws_old_camera` does for a frame Vello draws alone | `frame 3, after the 100 px drag` |
| `offsets_marks_not_group_bounds` | 2 | maps the marks by the latched pose, zoom and origin, but each group's effect bounds (where its passes run and its result composites) by the zoom alone, so a dragged group is cut to its unmoved bounds | `group soft, frame k`: here frame 3, whose group shows none of its pixels, or its pixels moved short |

## Criteria to tests

IDs are `#5206.` and the first eight hex digits of the SHA-256 of each criterion's text, whitespace collapsed.

| Criterion | File | Tests |
|---|---|---|
| 1 `#5206.d1786b76` | `drawn-look.test.ts` | On the paper look, the known mark's coverage-weighted centroid (weight: blue minus red, which the grey paper doesn't have) moves 100 ± 0.5 device px between frames 2 and 3 after the 100 px drag at frame 3; the paper's grain in an 80 × 80 px window around the mark (the mark's pixels left out) moves the same 100 ± 0.5, read as the shift, searched from (−20, −20) to (120, 20) and refined between pixels by a parabola, that best matches frame 2's grey levels in frame 3; and after the 2× zoom at the pointer (200, 120) at frame 6 the centroid lands where a zoom about the pointer puts it, `2c − pointer`, within 0.5 px, so the point under the pointer moved at most 0.5 px. Planted `composes_old_camera` fails naming frame 3. |
| 2 `#5206.5ce92973` | `blurred-group.test.ts` | The blended, blurred group's pixels (the same centroid on the black ground) move 100 ± 0.5 device px after the drag and land at `2c − pointer` within 0.5 px after the zoom; its blurred left edge, read on rows 110 to 130 u from x = 80 u (ground) to x = 130 u (the rect's middle) where the latched pose puts them, is as wide in u after the 2× zoom as before it, within 1 u, 10% to 90% in each row's median. Every failure names `group soft` and the frame. Planted `offsets_marks_not_group_bounds` fails naming the group. |

## Run them

```sh
npm ci                                    # once, if node_modules is missing
CARGO_TARGET_DIR="$PWD/target" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-gpu
CARGO_TARGET_DIR="$PWD/target" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 30 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/5206 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5206/tsconfig.json
```

- **Build.** Each file runs `cargo build --locked --bin deep-gpu` once (a no-op after the leased build above),
  honoring `CARGO_TARGET_DIR`, with `CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0` unless set, and copies the
  binary out. A failed build fails each test with cargo's error.
- **Platform.** Every test draws and reads back on macOS's Metal device; anywhere else it fails `INCONCLUSIVE:`.
- **Lane.** `lane.json`: alone (it builds a binary and drives the GPU), nothing timed, nothing slow. This job edits
  nothing outside this folder.
- **Isolation.** Each test writes into its own temporary folder and deletes it.

## The base run

`BASE-FAILURE.txt` (home folders as `~`): 2 files, 4 tests, 4 failed, about 6 s after the leased build and the wait
for a test grant. Every failure is the expected one:

- **Criterion 1.** The guards pass (frame 2 shows the mark and the paper's grain, a grey spread of 6.08 codes around
  the mark), then three failures: `frame 3, after the 100 px drag: the mark moved (0.00, 0.00) device px …`, the
  paper's grain under it moved (0, 0) (printed `-0.00`, a parabola vertex of zero), and `frame 6, after the 2× zoom
  at the pointer (200, 120): the point under the pointer moved (70.00, -10.00) …`, since nothing moved.
- **Criterion 2.** The guards pass (the blurred edge is 9.65 u wide at zoom 1, so the blur ran), then: `group soft,
  frame 3, after the 100 px drag: its pixels moved (0.00, 0.00) …`, `group soft, frame 6, after the 2× zoom …: the
  point under the pointer moved (70.00, 0.00) …`, and no blurred edge where the latched pose puts it after the zoom.
- **The planted twins** fail earlier: the base refuses the unknown names `composes_old_camera` and
  `offsets_marks_not_group_bounds` (`{"ok": false, "code": "bad_input"}`), so neither twin has run on a wrong
  compositor yet; each must fail as the table under Planted programs says once the implementation plants it.
