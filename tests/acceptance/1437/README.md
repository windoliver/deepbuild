# Acceptance tests for #1437: lit chrome, real materials on the app's surfaces, shadows from real shapes, the pointer as a lamp, and highlights past paper white

Written first, blind, from issue #1437 (Scope, Fields, its eight acceptance criteria, Proof, Depends on), the design
and the base commit `86b30fc9c` ("Merge pull request #4091 …"), by a job that never saw an implementation; none
existed, and no other worktree, branch, PR or stash was read. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- `AGENTS.md`; the issue, live (`gh issue view 1437`). Each test's name starts `AC<n> #1437.<id>`, the first 8 hex of
  the SHA-256 of the checkbox's text, trimmed, white space collapsed (`scripts/proof-change.mjs`, `criterionId`).
- `node scripts/design-section.mjs --issue 1437`: Look (technical design); Look `look@1` (its `lit` row, the chrome
  roles, the contrast guard, and "the status colors and glyphs, the attention treatment, the question card and the
  access and key prompts always draw from the shipped look, and a look that sets one is refused, naming it"); GPU
  surface (layer, backdrop, effect slots, nothing drawn once settled); States people see.
- `docs/canvas-primitives.md`: GPU surface: HDR output; Meter and degrade ladder (`refuse → effects off → …`, down
  after 30 frames); Material (`metallic`, `roughness`, `emission`); Draw path. `docs/technical-design.md`: How we know
  version 0 works ("a scene's headless snapshot matches its settled live frame, the GPU layer bit for bit"), Every
  task carries its own budgets, The reference window (1512 × 982 pt at 2×), the reference Macs, taste calls.
- At the base, for surfaces only: `crates/deep-replica/src/chrome.rs`, `crates/deep-app/src/{chrome_fixture,
  chrome_fx}.rs` and `probes/{chrome,color_check,hdr}.rs`, `crates/deep-canvas-marks/src/look.rs` (`Refusal`,
  `to_json`) and `looks/clean.json`, `crates/deep-marks-render/src/lib.rs` (the `look` command),
  `crates/deep-gpu-layer/src/parity.rs`, `scripts/benchmark.mjs` (`judgeLimit`), `scripts/lanes-lists.mjs` (lane
  files), `scripts/comment-ratchet.mjs` (a blind suite's files carry no comments).
- The suites `tests/acceptance/1434`, `1436` (the `chrome@1` fixture, `deep-replica --chrome`, `deep-app --chrome`,
  plants through `DEEP_CHROME_PLANT`, the contrast check), `177` and `177-redraft-ac3` (HDR, the f16 read-back, the
  taste call), `418` and `424` (looks, scene documents, `deep-gpu run`'s `view3d`), `1458` (`deep-canvas-render look`).
  Reused by import: #391's PNG reader; #1434's `at`, `coverage`, `within`, `judge`, `load`; #1436's `role`, `FLOOR`,
  `lowest`, `device`, `region`; #424's `sessionDoc`, `ball`, `camera`, `material`, `sun`, `PLAIN_LOOK`, `encode`,
  `decode8`, `runGpu`, `only`, `readPng`; #177's `half`.

## Run them

```sh
npm ci                                                    # once
node node_modules/typescript/bin/tsc -p tests/acceptance/1437/tsconfig.json
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/1437 --no-file-parallelism --testTimeout=600000
# by hand on the reference Mac with its XDR display (never in CI), the window on this Mac's screen:
DEEP_1437_LIVE=1 npx vitest run --root tests/acceptance/1437 --no-file-parallelism live
rm -rf tests/acceptance/1437/node_modules/.vite
```

macOS with Metal and cargo on `PATH`; anywhere else each test fails `INCONCLUSIVE:` and never passes. Each file builds
what it uses once before its tests (`CARGO_TARGET_DIR` honoured) and copies the binary out of `target/`:

- `cargo build --locked -p deep-replica --bin deep-replica --features chrome-fixture` (ac1, ac2-lamp, ac3, ac5; and
  ac4's live file, only with `DEEP_1437_LIVE=1`);
- `cargo build --locked --bin deep-gpu` (ac3);
- `cargo build --locked -p deep-marks-render --bin deep-canvas-render` (ac6);
- `cargo build --locked --release -p deep-app --bin deep-app --features chrome-fixture` (the `*.live.test.ts` files,
  only with `DEEP_1437_LIVE=1`; without it each of their tests fails `INCONCLUSIVE`).

Lanes: `lane.json` puts the folder in `alone` (shared: the GPU), `ac7-budgets.live.test.ts` in `timed` and the two
long headless files in `slow`. The four `*.live.test.ts` files are run by hand; `lane.json` can't say so (its keys are
`alone`, `why`, `timed` and `slow`), so the implementer adds them to `byHand` as #1434's and #1436's lines in
`scripts/lanes-lists.mjs` are. `BASE-FAILURE.txt` is the run at the base.

## The surface under test

The issue names `lit: {lamps[], shadow, materials: {role → material}}` and a surface's `height` and `material`, but
no binary, flag or report. The tests extend #1434's and #1436's surface: the `chrome@1` fixture, `deep-replica
--chrome` and `deep-app --chrome` behind the `chrome-fixture` feature; the 3D slot is compared with `deep-gpu run`'s
`view3d` (#378); the refusal is the look check, `deep-canvas-render look`. Every name below not in the issue is chosen
here, and the implementation must match it.

### The lit look

`lit` is a field of a `look@1` definition. The tests' look is the shipped clean look picked again
(`crates/deep-canvas-marks/looks/clean.json`, every field as shipped, `id` changed) with `lit` added (`litLook`):

```jsonc
"lit": {
  "lamps": [
    {"id": "key", "kind": "distant", "direction": [x, y, z], "spread": deg, "intensity": n},
      // direction: toward the lamp, x and y in the window's axes (y down), z up off the ground; spread: its angular radius
    {"id": "pointer", "kind": "pointer", "height": pt, "radius": pt, "intensity": n}
      // the pointer as a lamp: a disk of `radius` at `height` over the ground at the pointer, while the pointer is in the window
  ],
  "shadow": {"ambient": 0..1},                 // the share of the ground's light that comes from all around, not the lamps
  "materials": {"<chrome role>": "metal" | "plastic" | "glass" | "paper"}   // a role's material where a node names none
}
```

A lamp's `intensity` is its light in multiples of paper white: a white paper surface facing a lamp of intensity 1
reads paper white. Without `lit` (the shipped clean look) nothing is lit: no lamp, shadow or material.

### The fixture, `chrome@1`, with what #1437 adds

Everything in `../1434/README.md` and `../1436/README.md` holds; these tests add:

```jsonc
{
  "look"?: <look@1>,             // the look you picked, the window's chrome drawing from it; none: the shipped clean look
  "nodes": [Node]
}
Node += {
  "height"?: pt,                 // a lit surface's height over the ground (the window's background, at height 0)
  "material"?: "metal" | "plastic" | "glass" | "paper",
  "scene"?: {"doc": <path to a scene document>, "look": <look@1>}
                                 // a 3D control in the node's chrome slot, drawn by the scene renderer at the node's rect
                                 //   in device px, with that look (the canvas's) and its tone map, clipped to the node's radius
}
```

A lit surface is a rounded rect of `rect` and `radius` at `height`: its face is drawn at its rect, shaded by its
material under the look's lamps, and it casts its shadow on the ground (README: The shadow's reference). A glass
surface with a `backdrop` refracts what is under it.

### `deep-replica --chrome <fixture> --out <dir> [--appearance a] [--pointer <x>,<y> | --pointer out]… [--omit-text <id>]…`

#1436's replica, with `--pointer`: the pointer moves to the point (window points), or leaves the window with `out`, as
a mouse move delivered to the window; with one or more, frame i is drawn after the i-th move and written as
`screens/chrome-<i>.png` (from 0). With no `--pointer` the pointer is out of the window. `chrome.json` gains:

- `rebuilds`: the number of times a view of the window built its element tree (its `render`) after the first frame
  drawn. Moving the lamp must not rebuild a view.
- `planted`: the plant `DEEP_CHROME_PLANT` names that this run applied, `null` with none. A name the build doesn't
  have exits 2, naming it.

### `deep-app --chrome <fixture> <mode>` (live; the window on this Mac's screen)

#1434's and #1436's live window, printing one report line `{"chrome": 1437, "mode", "scale", "planted", …}` (`planted`
as in `chrome.json`). Pointer moves are delivered to the window as AppKit delivers mouse moves; the system cursor is
never moved, and it is ignored for the run: the pointer is out of the window unless the mode moves it.

- `--pointer-leaves <s>`: once the window has presented its first frame, 60 pointer moves, one each 1/60 s, along the
  window's middle from 10% to 90% of its width, then the pointer leaves. Then 2 s on the real clock, then it counts the
  frames the window presents in the next `s` seconds. `mode: "pointer_leaves"`, `moves`, `frames_moving` (frames
  presented from the first move to the leave), `rebuilds` (as `chrome.json`'s, after the first frame), `seconds`,
  `frames`.
- `--color-check <dir> --display xdr|sdr`: the window on the first display that is XDR (potential EDR headroom above 1)
  or SDR (1), or on the main display when there is none; once it has drawn and settled, #140's color check of the
  lit fixture. `mode: "color_check"`, `display: {"potential_headroom", "headroom"}`, `hdr: "on" | "off"` (whether the
  lit chrome presents past paper white), `frame: {"format": "rgba16float" | "bgra8unorm", "file"}` (the window's
  presented frame as the compositor composites its layers, window size in device px, rows top-down:
  `rgba16float` little-endian f16 RGBA in extended linear sRGB, 1 being paper white; `bgra8unorm` its sRGB bytes in B,
  G, R, A order), `snapshot` (a PNG: the frame as the app's snapshot takes it, what checks and evidence read) and
  `export` (a PNG: the frame as the app exports a picture of the window).
- `--frames <n> --pointer-sweep`: #1434's frames mode with the pointer moving one step a frame along the window's
  diagonal. Each frame gains `pointer_light` (whether the pointer's lamp drew in it), and the report gains `ladder:
  [{"frame", "rung", "reason"}]`, every step the window's degrade ladder took, in order; the pointer's lamp is the
  rung `pointer_light`.
- `--record <dir>`: once the window has drawn, the pointer sweeps across the window's middle in 4 s, then leaves. Writes
  the presented frames as an H.264 MP4 and three stills, the presented frame with the pointer at 1/4, 1/2 and 3/4 of
  its sweep, as 8-bit PNGs of the window in device px. `mode: "record"`, `recording` (path), `stills` (three paths),
  `frames` (frames in the recording).

### The look check, `deep-canvas-render look`

As #1458's suite drives it: one line `{"look": <look@1>}` in, one answer out. A look whose `lit.materials` names a
fixed role, `status_mark` or `card` (or `prompt`), is refused: `{"ok": false, "code": "lit_fixed_role", "role"}`.

### The headless scene, `deep-gpu run`'s `view3d`

As #378 and #424 call it: `{"call": "view3d", "doc", "look", "size", "frames": 1, "capture": [0]}`, its frame's
`final` the PNG the slot is compared with.

## The shadow's reference

`helpers.ts`'s `groundReference`, in f64, in points, each pixel judged at its centre. For a surface of `rect`,
`radius` and height H, and a ground point p:

- `sdf(p)`: the rounded rect's signed distance (GPUI's quad distance, #1434's `coverage`).
- A lamp's visibility V. The point q where the ray from p to the lamp's centre crosses the plane at height H, and the
  radius ρ there of the cone from p to the lamp's disk: a distant lamp with unit direction ℓ gives q = p + ℓxy · H ÷ ℓz
  and ρ = H · tan(spread); the pointer's lamp at P, `height` Z and `radius` R gives q = p + (P − p) · H ÷ Z and
  ρ = R · H ÷ Z. V = 1 − C(sdf(q) ÷ ρ), with C(t) the share of a disk covered by a half-plane whose edge is t radii
  from its centre: 1 for t ≤ −1, 0 for t ≥ 1, else (acos t − t √(1 − t²)) ÷ π.
- The lamp term T: the lamps' visibilities weighted by intensity, over the lamps present (the pointer's only while the
  pointer is in the window); 1 with none.
- The contact term F = ½ (1 − s ÷ √(s² + H²)), s = sdf(p): the share of the sky the surface hides from p (the view
  factor of a half-plane at height H whose edge is s away).
- The ground: its linear color times (1 − a) · T + a · (1 − F), a = `shadow.ambient`, encoded to sRGB, × 255.

So the ground keeps its color where nothing shades it, and its shadow comes from the surface's real rounded shape and
height: no bitmap and no blur. Judged: every device pixel within 48 pt of the surface and at least 2 device px outside
its edge, within one code value (the unrounded reference against the 8-bit pixel).

## Planted programs (`DEEP_CHROME_PLANT=<name>`, read only in a `chrome-fixture` build)

| Name | The wrong program | Where it fails | Criterion |
|---|---|---|---|
| `blurred_bitmap_shadow` | The shadow is the surface's rounded rect drawn into a bitmap, offset by the key lamp's projection, blurred by a Gaussian of σ the penumbra's half-width, and composited, as a box shadow; no contact term | ac1: the shadow check, its first finding `pixel (x, y): got […], want […] ± 1` | AC1 (issue-named) |
| `rebuilds_on_move` | The lit view notifies on each pointer move, so its element tree is rebuilt each frame | ac2-lamp: `rebuilds` ≥ 1 | AC2 |
| `glaring_metal` | The metal material's face draws paper white under every lamp, and nothing that holds text to its floor corrects it | ac5: the contrast check in dark, its first finding `lamp position k (x, y), metal: ratio r.rr under …` | AC5 (issue-named) |
| `gpu_load` | Each frame adds a GPU pass of planted work outside the chrome, enough to put every frame over its budget | ac7 (live): the ladder's first rung is `pointer_light` | AC7 (issue-named) |

Planted input, not a program: AC6's looks whose `lit.materials` light `status_mark` and `card`.

## The fixtures (`helpers.ts`)

- `shadowFixture(pointer)`: 480 × 320 pt at scale 2 on a ground of grey 200; one card [160, 100, 160, 100], radius
  24, fill grey 240, height 12, plastic. The key lamp (`KEY`: direction (−0.35, −0.55, 0.76), spread 12°, intensity
  1), and with `pointer` the pointer's lamp (`POINTER`: height 160, radius 40, intensity 1); ambient 0.35.
- `litFixture()`: 640 × 400 pt at scale 2 on `ground`; a metal, a plastic, a glass (with a backdrop) and a paper
  surface, each 260 × 140 pt, radius 16, `raised`, height 8, under a 13 pt line of `ink_secondary`, "Sixty lamp
  positions", in an 18 pt rect 36 pt above its foot; an `accent` dot behind the glass, 30 pt above its text. Lit by
  `KEY` and `POINTER`. `LAMP_POSITIONS`: a 10 × 6 grid over it, x = 32 + 64i, y = 40 + 64j.
- `referenceFixture()`: the reference window, 1512 × 982 pt at 2×, 18 lit surfaces (6 × 3, the four materials in
  turn, each with its line of secondary ink), `KEY` and `POINTER`. `withoutLit` is the same with no `look`, `height`
  or `material`: the shipped clean look's window.
- `slotFixture(doc)`: 320 × 240 pt at scale 2 on `ground`; the slot [100, 60, 120, 120], radius 16, its `scene` the
  knob in the canvas's look. The knob (`knobDoc`, 240 × 240 px): a metal ball (metallic 1, roughness 0.28) with an
  emissive pip (strength 6), a sun of π lx, a sky with a gradient and ambient for its reflections. The canvas's look
  (`CANVAS_LOOK`): #424's plain physical look with #177's agx (white 8, contrast 1.25).

## Criteria to tests

| Criterion | Test | How it is judged |
|---|---|---|
| AC1 `#1437.d14f2599` A rounded shape's shadow is within one code value of its analytic reference in the interior. A planted blurred-bitmap shadow fails, naming the pixel | `ac1-shadow.test.ts` (1 + 1 plant) | `shadowFixture(false)` in the replica: every judged ground pixel within one code value of the reference (which darkens the ground by at least 24 codes and has at least 16 distinct values, so the fixture can fail). The report line prints how many were judged. `blurred_bitmap_shadow`: the run names the plant, darkens the ground by at least 16 codes, and fails the same check naming a pixel |
| AC2 `#1437.d936fcab` Moving the lamp over a lit fixture changes its shading and shadow with no view rebuild, and 2 s after the pointer leaves the window has 0 frames | `ac2-lamp.test.ts` (1 + 1 plant), `ac2-leave.live.test.ts` (1) | Headless: `shadowFixture(true)` with the pointer at (100, 60) then (400, 280): `rebuilds` 0; each frame's shadow within one code value of its reference at that pointer (the two references differ by 8 codes somewhere); the card's face differs by at least 2 codes between them. `rebuilds_on_move` reports `rebuilds` ≥ 1. Live: `--pointer-leaves 5` on `litFixture`: 60 moves, frames drawn while moving, `rebuilds` 0, then 0 frames in the 5 s from 2 s after the pointer left |
| AC3 `#1437.4088af4f` A 3D control in a slot draws with the same look and tone map as the canvas, and its pixels match the headless scene within the GPU layer's parity bound | `ac3-slot.test.ts` (1) | `view3d` of the knob with the canvas's look (agx), not blank to the guard, and with tone map none, which differs from it by at least 8 codes in the slot. The replica's `slotFixture`: every pixel fully inside the slot's rounded clip equal, bit for bit, to the headless scene's. The parity report line prints the count |
| AC4 `#1437.8f525c2c` On an XDR display a highlight reads above paper white through the color check, and the same frame's snapshot and export stay SDR. On an SDR display the frame is byte-equal to the SDR snapshot | `ac4-xdr.live.test.ts` (2) | `litFixture` with the key lamp at intensity 3. XDR: `--color-check --display xdr`, `hdr` on, the frame f16, the largest channel over the metal's rect above 1 (written to `docs/evidence/1437/xdr.json`); `snapshot` and `export` 8-bit PNGs of the window, each byte-equal to the replica's frame of the same fixture. SDR: `--display sdr`, `hdr` off, the frame bgra8unorm, its RGB equal to the snapshot's at every pixel |
| AC5 `#1437.f63adba9` Text keeps its contrast floor at 60 sampled lamp positions. A planted material that breaks it fails, naming the ratio | `ac5-contrast.test.ts` (2 + 1 plant) | `litFixture` with the pointer at the 60 `LAMP_POSITIONS`, every text omitted (`--omit-text`), in light and dark: at each frame, over each material, the clean look's `ink_secondary` composited over each pixel of its text's rect keeps 4.5:1 against that pixel (#1436's `lowest`). `glaring_metal` in dark fails the same check, the first finding naming the position, the material and the ratio |
| AC6 `#1437.ea82dbee` A look that lights a status mark or the card is refused, naming the role | `ac6-refusals.test.ts` (1) | The look check on three lit looks: `materials` naming `status_mark` → `{ok: false, code: "lit_fixed_role", role: "status_mark"}`; naming `card` → the same with `role: "card"`; naming only `raised` → `ok: true` |
| AC7 `#1437.898131d7` Budgets, on the reference Mac in a live run: a lit window at the reference size keeps p99 frame time under 16.6 ms, with lighting under 3 ms a frame, and the ladder drops pointer light first under a planted GPU load | `ac7-budgets.live.test.ts` (3) | `referenceFixture` with `--frames 360 --pointer-sweep`; a frame's time is `cpu_ms + gpu_ms`, a run's the p99 over its last 300 frames. Frame time: five runs after a warm-up, `judgeLimit` 16.6 ms. Lighting: the lit run's p99 less `withoutLit`'s, five pairs after a warm-up, alternating which goes first, `judgeLimit` 3 ms. The table goes to the console and `docs/evidence/1437/frames.json`. Ladder: under `gpu_load`, the first step is `pointer_light`; the pointer's light was on in frame 0 and off after that step |
| AC8 `#1437.50829726` Shown to you: stills and a recording of the lit fixture, taken by the check run, are attached to the PR. Whether it looks right is one taste call, recorded; without it the run stays INCONCLUSIVE | `ac8-recording.live.test.ts` (1), `ac8-taste.test.ts` (1) | Live: `--record` on `litFixture`: an MP4 of at least 120 frames and three stills of the window, none blank, written to `docs/evidence/1437/` with their SHA-256. Then the taste call (below) |

Proof line: "shadow and parity reports" are AC1's and AC3's report lines; "an XDR color check reading" is
`docs/evidence/1437/xdr.json`; "live frame times" `docs/evidence/1437/frames.json`; "the recording"
`docs/evidence/1437/lit-recording.mp4` with its stills.

Budgets go through `scripts/benchmark.mjs`'s `judgeLimit` with the load at each run's start and end: PASS only on a
reference Mac on mains power, Low Power Mode off, thermal state nominal and the load under the core count, all five
within the limit; FAIL when all five are over by more than the margin; otherwise INCONCLUSIVE, which fails the test.

## The taste call

`ac8-taste.test.ts` reads `docs/evidence/1437/lit-recording.mp4`, `lit-still-0.png`, `lit-still-1.png` and
`lit-still-2.png`, written by `ac8-recording.live.test.ts`, and `tests/acceptance/1437/TASTE.json`, #1479's shape:

```json
{"issue": 1437, "criterion": "#1437.50829726", "verdict": "looks_right" | "looks_wrong", "who": "<who>",
 "when": "<ISO time>", "screenshots": {"lit-recording.mp4": "<sha256>", "lit-still-0.png": "<sha256>", "…": "…"}, "note": "…"}
```

No files, no call, or a call on other files is INCONCLUSIVE; `looks_wrong` fails; `looks_right` on exactly these
four passes. No other test reads a picture to judge how it looks. This job writes no TASTE.json and no picture.

## Readings where the issue and design leave a choice (ambiguities)

- **Where `lit` lives.** A field of `look@1` (the design's row), and the fixture names the look you picked as `look`.
  A lamp is distant (a key light, the same over any window) or the pointer's; positions in window points.
- **"Its analytic reference".** The issue gives the terms, not the formula: soft shadows "computed from the real
  rounded shapes, with contact and ambient terms". The reference above is this job's: the lamp's shadow from the
  rounded rect at its height through the disk-coverage of the lamp seen past its edge (no blur), the contact term as
  the exact view factor of an edge at that height, and the ambient term as the share of light that fills the shadow.
  The ground stays its own color where nothing shades it. "The interior" is the ground 2 device px or more outside
  the surface's antialiased edge.
- **"A planted blurred-bitmap shadow"** is a box shadow: the shape's bitmap offset and blurred. It must name the plant
  it ran (`planted`), and darken the ground, so it can't pass by drawing nothing.
- **"With no view rebuild"** is read on a count of the window's views building their element trees after the first
  frame, headless (`rebuilds` in `chrome.json`) and live; a plant that rebuilds shows the count can see one. "Changes
  its shading and shadow" is the face's pixels differing and each shadow matching its own lamp's reference.
- **"2 s after the pointer leaves the window has 0 frames"**: 0 frames presented in the 5 s that start 2 s after the
  leave, with frames drawn while the pointer moved so the count can see a window that draws.
- **"The same look and tone map as the canvas"**: the slot's `scene` carries the canvas's look, as the app hands the
  slot the look its canvas draws in; the fixture has no canvas, so it names it. "The GPU layer's parity bound" is the
  design's for a headless snapshot against its live frame: the GPU layer bit for bit. Compared inside the slot's
  rounded clip, where the slot's coverage is 1; the scene's sky is opaque, so nothing under the slot shows there.
- **"Reads above paper white through the color check"**: the presented frame as composited, f16 extended linear, above
  1 over the metal's rect. The key lamp is at intensity 3 so a highlight past paper white is the lamp's, not a
  material's tuning. "The same frame's snapshot and export stay SDR": both 8-bit PNGs, byte-equal to the replica's
  frame of the same fixture (#1434's AC8 holds the replica and the live window equal). "On an SDR display" needs one:
  with none attached the SDR leg is INCONCLUSIVE, and with no XDR display so is the XDR leg.
- **"60 sampled lamp positions"** are the pointer's lamp at a 10 × 6 grid over the window. The floor is the secondary
  ink's 4.5:1 measured as #1436's AC5 does (the ink composited over each pixel of the text's rect, glyphs omitted),
  in light and dark. The planted material is read in dark, where paper white under light ink breaks the floor.
- **"A look that lights a status mark or the card"** is a look whose `lit.materials` names the role; refused by the
  look check, which is where a look is refused naming what it set. The code `lit_fixed_role` is chosen here.
- **AC7's frame time** is `cpu_ms + gpu_ms` per frame, as #1434's and #1436's budgets read a frame; "lighting" is the
  lit window's p99 less the same window with no lit chrome, as #1434 reads what a primitive adds. "The ladder drops
  pointer light first": its first step is `pointer_light`, before effects off (Meter and degrade ladder); this leg needs
  the live window, not a reference Mac, since it judges an order, not a time.
- **AC8's recording** is taken live, so a rerun writes new files and needs a new call; the stills come from the same run.
- **Lanes.** `lane.json` can't name by-hand files; see Run them.

## Legs that read INCONCLUSIVE or BLOCKED

- Off macOS: every test, INCONCLUSIVE. Without `DEEP_1437_LIVE=1`: every test in the four `*.live.test.ts` files.
- AC4's XDR leg with no XDR display, or off scale 2; its SDR leg with no SDR display. AC7's timings off the reference
  Macs, out of their conditions, under load or neither all within nor all over (`judgeLimit`), or off scale 2.
- AC8 with no stills and recording in `docs/evidence/1437/`, no `TASTE.json`, or a call on other files.
- AC3 and AC8: a picture flat to the blank guard (#1399: under 32 colors or under 5% off modal) reads BLOCKED `blank`.

## Not tested, and why

No criterion leans on them: thick glass's refraction, tint and edge light (the lit fixture carries glass for the taste
call); emissive surfaces bound to a reading and changing only on events; lamps holding still under reduced motion;
the shipped clean look having no `lit` (true at the base); an effect over a prompt; a lit look in a pack; highlights
on a display whose headroom changes.
