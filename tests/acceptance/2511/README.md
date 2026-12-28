# Acceptance tests for #2511: insets and overlays: recess, the inset's registry entry, leaders, overlay controls, edge anchors and off-frame hiding

Written first, from issue #2511 (its opening paragraph, its eight Scope lines and its four acceptance criteria), the
two design sections it links (Inset, Overlay) with the sections they lean on, and base commit `eebfcf019` (main; its
last merge is #4088), by a job that never saw an implementation, a plan or anyone's notes for this issue; none
existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this
job (design: Dogfooding).

15 tests in six files: nine tagged with a criterion's ID, six titled by the Scope line they hold. All 15 fail at the
base, each at its own assertion (`BASE-FAILURE.txt`); the six files take 40 to 60 s of vitest there, one after
another, once the binaries are built (4 to 13 s each, under a one-minute load of 20 to 45), and no test waits for
real time. The issue plants no wrong program by name, so the suite asks for no plant and holds no
`twins.json`: the wrong programs each test is written to fail are named under Criteria to tests, for the implementer
to plant as `twins/<name>/lines.json` once the work exists.

## What was read

- `issue-2511.md` and `issue-2511-body.md` (the issue as saved for this job; it has no comments), with #506 (closed,
  on the base: the issue this one follows up), #76 and #310 for the words it leans on.
- `docs/canvas-primitives.md`: Inset; Overlay; Overlay: clamped to the edge; Inset: projected; Camera `camera@1`;
  Builder (`display {size, bezel, screen}`); Level of detail and Level of detail: proxies (what a proxy is); the
  one-word-per-idea row for inset. `docs/technical-design.md`: the Inset and the Camera and overlay rows; Dogfooding.
  `docs/parallel-proof.md`: Binaries for tests; A reason per entry; A suite's own lane file. `AGENTS.md`.
- At the base, to find the surfaces and what they do today: `crates/deep-canvas-scene3d/src/inset.rs` (`evaluate`:
  `size` a pair, `px_per_unit` a number, `recess` never read; the window quad 0.1 mm proud; `refusals`), `views.rs`
  (`placed`: a view overlay's rect, always bottom right), `scene.rs` (`overlay`: `overlay.frame@1`'s corner and edge
  words, `margin`, `leader`, `hide`; `anchor_point`; the readouts `overlay.text@1` becomes), `overlay.rs`
  (`leader_picture`), `builders.rs` (`display`), `spec.rs` and `spec/building.rs` (`Spec`, `P`, `entry`: every param of
  a spec row is listed with its declared forms), `module.rs` (`scene3d.lights` evaluates the scene of a document that
  holds a light); `crates/deep-gpu-layer/src/view3d.rs`, `view3d/parse.rs` (`overlay_rows`, `leaders_over`, the
  targets) and `view3d/captured.rs` (`depth`); `crates/deep-show/src/kinds.rs` (`fields_of`, `kind_rows`);
  `crates/deep-canvas/src/form.rs` and `document/check.rs` (`check_params`, `form_issue`).
- The base's suites, for how each surface is read: `tests/acceptance/506/` (README and `helpers.ts`, whose look,
  envelope, camera math, PNG reader and reply readers this suite imports, as #468's redraft and #298's suite do),
  `468-redraft-ac3/` (README, `DISPUTE.md`, the test: the `leader` key of an `overlays` row), `468/` and `298/`
  (README), `1973/` (README and `helpers.ts`: `deep_kinds` and the agent's `deep_show`), `166/` and `2516/` (the
  `depth` target), `3036/`, `3524/` and `3544/` (how a suite finds its binaries, `lane.json`).
- Probes of the base's `deep-gpu` and `deep-show` (the caller's build, `cargo build --locked --bin deep-gpu --bin
  deep-show`), from scripts kept outside the checkout. What they found is under What the base already does and
  Fixtures.

Code was read only to learn the surfaces and the base's behavior. Every expected value comes from the issue, the
design's fields and defaults, and the fixtures' own geometry.

## What the base already does

Per kind, from the base's code and from probes of its binaries. Nothing below is credited to this suite's tests
except where it says so.

**`inset@1`**
- A face inset draws flush: its window is the `size` rect on the face, 0.1 mm proud, with the content masked to it
  (#506's AC1). `recess` is never read: the recessed fixture draws exactly as a flush one, its content and its `depth`
  target on the face's plane (a probe held the base's `depth` target to the face's plane at every pixel of the flush
  window at frames 0, 8 and 15, within this suite's tolerance: the reference is the base's own camera and pose).
- `px_per_unit` takes a number above 0. `{"proxy": "auto"}`, like any other non-number, is refused by `view3d` with
  `out_of_range` at `items/<id>/params/px_per_unit`.
- `deep_kinds` lists 85 kinds of `kind@1` and no `inset@1`; `op: field` on `inset@1.size` answers `unknown_field`
  ("inset@1 is no kind this build lists"). `display@1.size`, a spec row, answers `"forms": ["[m, m]"]`.
- The document check skips an inset's params: the scene with `size` 0.5, `[0.5]` or `[0.5, 0.3, 0.1]` is `presented`
  with no issue. With a light in the same scene the revision is `refused` with `out_of_range` at
  `items/<inset>/params/size`, raised by `scene3d.lights` ("can't evaluate this"), which evaluates the whole scene of
  a document that holds a light. So "refused at check naming the field" holds at the base only through that
  operator, never through the check of the inset's own params; the fixture holds no light for that reason.

**`overlay.text@1`**
- A text overlay in a 3D document is a readout: its `template` (and `size`, `show`) drawn in the view's top left
  corner at (12, 12) px, one below another, in the look's `stone` or `ink`. `anchor`, `offset`, `margin`, `below`,
  `role`, `font`, `runs`, `max_width`, `leader` and `hide` are never read, any value of them is drawn past, and
  `overlays: true` holds no row for it.

**`overlay.frame@1`** (credited to the base's own suites, and given no second test here)
- `anchor` takes `{item, point}` (#506's AC5), the edges `n`, `e`, `s`, `w` and the corners `ne`, `nw`, `se`, `sw`,
  `margin` px in from the frame's sides, the safe inset by default (#468's redraft, `468-redraft-ac3/`, item 1).
- `leader` reads `to` (`ID#anchor`), `line`, `width`, `end` (`dot` or `none`; `arrow` is refused), `elbow` and `gap`;
  `dash` is never read. `hide` takes `off_frame` (the default), `never` and `clamp` (#298). With a leader, the overlay
  and the leader hide while the leader's anchor projects outside the safe frame, and the row reads `at: null`,
  `leader: null` (`468-redraft-ac3/ac3-hinge.test.ts`; #298's suite holds `clamp`). A probe ran this suite's
  callout fixture written as an `overlay.frame@1`: every judge of AC3 passed on it at all 76 judged frames. Without
  a leader, an overlay anchored to an item's point hides only behind the camera (#506's AC5).

**`overlay.view@1`**
- `size` is a share of the safe frame and the rect is always its bottom right corner (#506's AC4, AC7). `anchor` is
  never read: two views of `size: [0.5, 1]` with `anchor: "w"` and `"e"` both land on the right half, the later
  drawn on top, so the right half shows `right`'s camera and the left half the main view.

**`overlay.controls@1`**
- Not a kind the base draws or checks: a document that holds one draws as the same document without it, and a
  `controls` that names nothing is drawn past.

Scope line by Scope line:

| Scope line | At the base | Held here by |
|---|---|---|
| Inset `recess: {depth, bezel}` | never read | AC1 |
| Inset `px_per_unit: proxy: auto` | refused as a non-number | `Scope:` test 1 |
| A registry entry for `inset@1` | none; the check skips its params | AC2 |
| Overlay `overlay.controls@1` and `controls` | no such kind | `Scope:` test 2 |
| Overlay `leader {…}` | on `overlay.frame@1` only, less `dash` and `end: arrow` | AC3 (`to`, `line`), `Scope:` test 4 (the rest) |
| Overlay `runs`, `max_width`, `role`, `font`; `below`; `margin` | `margin` on `overlay.frame@1` only | `Scope:` test 3 |
| Overlay anchors at a corner or an edge | on `overlay.frame@1` only | AC4 (edges), `Scope:` test 5 (a corner) |
| Overlay `hide: off_frame \| never` | on `overlay.frame@1` with a leader only | AC3 (`off_frame` with a leader), `Scope:` test 6 |

## Run them

```sh
export PATH="/opt/homebrew/opt/rustup/bin:/opt/homebrew/bin:$PATH" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1
node node_modules/typescript/bin/tsc -p tests/acceptance/2511/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2511 \
  --no-file-parallelism --testTimeout=3600000 --hookTimeout=3600000 <file>
```

One file at a time. Each file finds its binaries once, in `beforeAll`: under `DEEP_BIN_DIR` when the run sets it
(docs/parallel-proof.md, Binaries for tests), else by one call, `cargo build --locked --bin deep-gpu --bin deep-show`
(debug, default features), in the checkout's own `target/` (`CARGO_TARGET_DIR` honored), with `CARGO_INCREMENTAL=0`
and `CARGO_PROFILE_DEV_DEBUG=0` unless set and Homebrew's rustup first on `PATH`; both are copied into a temporary
folder. Every test passes its own limit (600 s where it draws, 300 s where it only asks `deep-show`), and a binary
that hasn't answered by then is stopped and the test reads `INCONCLUSIVE:`. Each test writes into its own temporary
folder, deleted after it; AC1's and AC3's three tests share one run each, kept until the file ends. A run with
`--root tests/acceptance/2511` leaves Vitest's cache in `tests/acceptance/2511/node_modules/.vite`; remove it.

Gates: no cargo, or a binary missing under `DEEP_BIN_DIR`, is `BLOCKED:`. The files that draw (all but
`ac2-registry.test.ts`) read `view3d`, drawn on macOS's Metal device: off macOS, or where a reply says
`unsupported_platform`, their tests fail with a message starting `INCONCLUSIVE:`, never passing. AC2's two tests
read no pixel and run anywhere.

`lane.json` says the suite runs alone (it draws on the GPU and builds two binaries). **The implementer adds no line
outside this folder.**

## The surface under test

No new binary, subcommand, call or reply key. Everything is read through surfaces the base has, as its suites read
them:

- `deep-gpu run` (`{out, calls}` in, `{ok, replies}` out) with its `view3d` call, as `tests/acceptance/506/README.md`
  has it: `doc`, `look`, `size`, `fps`, `from`, `frames`, `capture`, `targets`, `overlays: true`; each frame's `frame`,
  `final` (a PNG named by its SHA-256), `pixel_hash`, and with `overlays: true` its rows `overlays: [{id, at: [x, y] |
  null, leader?: {to: [x, y]} | null}]` (#506's item 8 with #468's redraft's `leader` key).
- `view3d`'s target `depth` (#166's, as `tests/acceptance/2516/` reads it): `targets: ["depth"]` adds to each captured
  frame `depth`, the SHA-256 of `<sha256>.f32` under `out`: little-endian f32, one a pixel, rows top-down, the
  distance in metres along the view axis from the eye to the nearest surface drawn at that pixel's centre.
- A refusal at check of a `view3d` document, as #506's item 10 reads it: the reply carries a `code`, no `frames`, and
  names what it is about in its JSON. Here the thing named is a field, by its path `items/<id>/params/<field>`
  (`items/<id>/params/leader/<field>` for a leader's), as the base names a frame overlay's.
- `deep_kinds` on `deep-show run`, as `tests/acceptance/1973/README.md` has it: `{call: "deep_kinds", op: "list",
  registry: "kind@1"}` paged by `next` (each entry's `name` and `available`), and `{op: "field", path:
  "<kind>@<major>.<field>"}` (the answer's one line, its forms under `forms`, `form` or `shape`).
- The document check, as #1973's suite drives it: the agent's `deep_show` of a whole revision with `include:
  ["issues"]` on `deep-show run`; the reply's `outcome` (`presented` or `refused`) and each issue's `severity` and
  `path`.

Times are whole flicks (705,600,000 a second); frame n at fps is ⌊n × flicks ÷ fps⌋. World places are metres, +Y up,
rotations R = Rz·Ry·Rx in degrees. Frame px run from the frame's top left corner, x right, y down, a pixel's centre at
(i + 0.5, j + 0.5). The safe frame is the frame less the document's `safe` px on every side.

### What the implementer provides (each item is this job's choice; build exactly these, or a dispute goes to a blind redraft)

The issue and the design name these fields, not their shapes. Every one extends a surface the base has, and every
row, call and refusal #506's, #468's and #298's suites read stays as it is.

1. **`recess` on a face inset.** `inset@1`'s params take `recess: {depth: m, bezel: m}` beside `face`, `size`,
   `px_per_unit` and `content`, as the design's Fields give it:

   ```json
   {"kind": "inset@1", "params": {"face": "monitor#screen", "size": [0.5, 0.3], "px_per_unit": 400,
     "recess": {"depth": 0.03, "bezel": 0.03},
     "content": {"ground": {"kind": "rect@1", "order": "a0", "params": {"box": [-100, -100, 400, 320], "paint": {"fill": {"role": "glow"}}}}}}}
   ```

   The window is where #506 has it: the `size` rect centred on the face `face` names, `size[0]` along the face's x
   and `size[1]` along its y. With `recess`:
   - **`depth`** is how far the content lies behind the face. The content draws on the window's rect moved `depth`
     metres against the face's normal, into the part: same centre line, same axes, same size, its texels laid on it
     exactly as on a flush window. That rect is the window at the recess depth, and the content is masked to it.
   - **`bezel`** is how far the cut's opening in the face reaches past the window on every side. Four flat walls rise
     from the four edges of the window at the recess depth to the face's plane, each meeting it `bezel` metres
     outside the window's edge, so the opening in the face is the window grown by `bezel` on every side and each wall
     leans out. With `bezel: 0` the walls stand square to the face.
   - Inside the opening the part's face doesn't draw: the nearest surface there is a wall or the content, and the
     `depth` target says so. What the walls are painted with is not read by any test.
2. **`px_per_unit: {"proxy": "auto"}`** is how an inset writes the design's `px_per_unit: px per m | proxy: auto`: a
   number of px per metre, or the object `{"proxy": "auto"}`. `view3d` draws a document that gives it and refuses any
   other object or word, naming `items/<id>/params/px_per_unit`.
3. **`inset@1` in `deep_kinds`.** `list` over `kind@1` holds an entry named `inset@1` with `available: true`, and
   `{op: "field", path: "inset@1.<field>"}` answers, for each of `face`, `size`, `px_per_unit`, `recess`, `content`,
   `view`, `overflow` and `project`, one line that gives at least one form (as #1973 reads forms). One of `size`'s
   forms is a list of exactly two slots, such as `[m, m]`.
4. **The document check reads an inset's params.** The agent's `deep_show` of a scene whose inset gives `size`
   anything but a pair (one number, a list of one, a list of three) is `refused`, with an error whose `path` is
   `items/<inset>/params/size` and no error at any other path; the same scene with a pair is `presented` with no
   error, on the face and projected (`{size, content, project: {}}`, #506's). The scene holds a camera, a `display@1`
   and the inset, and no light.
5. **A callout is an `overlay.text@1` with a `leader`.** Its params, beside the base's `template`:

   ```json
   {"kind": "overlay.text@1", "params": {"template": "Tip", "role": "caption",
     "anchor": {"item": "arm", "point": [0, 0, 0]}, "offset": [-60, -110],
     "leader": {"to": "arm#tip", "line": "tint", "width": 1.5, "dash": false, "end": "dot", "elbow": "horizontal", "gap": 4},
     "hide": "off_frame"}}
   ```

   - `anchor: {item, point}` and `offset` are #506's, as `overlay.frame@1` has them: the overlay's top left corner
     draws at the point's projection at t plus `offset`.
   - `leader.to` is `ID#anchor`, an item anchor as #506 has them (`anchors: {<name>: {pos, rot}}` in the item's own
     space) or `ID` for its origin; `line` is a role of the look; `width` px; `dash` a bool; `end` one of `dot`,
     `arrow`, `none`; `elbow` one of `none`, `horizontal`; `gap` px. Left out, each takes the design's default
     (`ink`, 1.5, false, `dot`, `horizontal`, 4).
   - `hide` is `off_frame` (the default) or `never`. With a leader, the anchor that decides is the leader's `to`, as
     the base's frame overlay has it; with none, the overlay's own point (item 11).
   - The callout's text and its leader draw into `view3d`'s final target, on top of the scene, as #506's item 7 has
     a frame overlay's.
6. **`view3d`'s `overlays: true` rows cover text overlays.** Each `overlay.text@1` anchored to an item's point or
   holding a leader gets the base's row, `{id, at, leader}`: `at` the place its top left corner draws (the point's
   projection plus `offset`), or null while it hides; `leader` only where it has one, `{to: [x, y]}` where its leader
   ends, or null while it hides. No key is added.
7. **Corners and edges are named as the base names them** for `overlay.frame@1`: edges `"n"`, `"e"`, `"s"`, `"w"`,
   corners `"ne"`, `"nw"`, `"se"`, `"sw"`. `overlay.view@1`, `overlay.text@1` and `overlay.controls@1` take the same
   words in `anchor`.
8. **A view overlay anchored to a corner or an edge.** Its rect is `size` as #506 has it, a share of the safe frame:
   w = round(size[0] × (W − 2 × safe)), h = round(size[1] × (H − 2 × safe)). With `anchor` it sits `margin` px in
   from the frame's sides the word names and centred along the others (x = `margin` for `w`, W − `margin` − w for
   `e`, (W − w) ÷ 2 otherwise; y the same with `n` and `s`), `margin` the safe inset when left out. With no `anchor`
   it stays bottom right, as at the base. So two with `size: [0.5, 1]`, one `"w"` and one `"e"`, are the left and the
   right half of the safe frame:

   ```json
   {"kind": "overlay.view@1", "params": {"camera": "left-cam", "include": ["stage"], "size": [0.5, 1], "anchor": "w", "border": "ink"}}
   ```
9. **`overlay.controls@1`**: `{"kind": "overlay.controls@1", "params": {"controls": ["show-arm"], "anchor": "sw"}}`,
   each entry of `controls` the ID of a control in the envelope's `controls`. `view3d` draws a document that holds
   one and refuses a `controls` that is no list, or names no control of the document, naming
   `items/<id>/params/controls`.
10. **`role`, `font`, `runs`, `max_width`, `below`, `margin` on `overlay.text@1`**: `role` one of `eyebrow`, `title`,
    `caption`, `readout`, `hint`; `font` a font role of the look (`"mono"`); `runs: [{"text": "Arm ", "role":
    "caption"}, {"text": "tip", "role": "hint"}]`; `max_width` px; `below` the ID of another overlay of the document;
    `margin` px. `view3d` draws a document that gives them so and refuses a value outside each form, naming the
    field:

    ```json
    {"kind": "overlay.text@1", "params": {"role": "caption", "font": "mono", "max_width": 160, "margin": 32, "anchor": "nw",
      "runs": [{"text": "Arm ", "role": "caption"}, {"text": "tip", "role": "hint"}], "below": "line-title"}}
    ```
11. **`hide` on a text overlay anchored to an item's point, with no leader.** With `hide` left out (`off_frame`) it
    draws nothing, and its row reads `at: null`, at every t where its point projects outside the safe frame; with
    `hide: "never"` it goes on drawing at the point's projection plus `offset`. Behind the camera both hide, as at the
    base. `{"template": "Arm", "role": "caption", "anchor": {"item": "arm", "point": [0, 0, 0]}, "offset": [-60, -60],
    "hide": "never"}`.

## Fixtures (`fixtures.ts`)

Every document is #506's envelope (`doc3`: one writer layer `main`, seed 506, scene3d, marks2d and effects, class
showpiece) under #506's plain look (tone map none at the exposure whose scale is 1, so the final target is the sRGB
code of the linear target) with its roles `glow` #28c85a, `beacon` #2c8fd6, `tint` #f59a3c; `ink` is the look's
#1b1d22. No text holds a number. The numbers below were confirmed by scratch probes of the base's binaries.

- **The recessed screen** (`recessDoc`, AC1): a `display@1` (0.8 × 0.5 m, its own `bezel` 0.02 m, unlit white) at
  (0, 1.2, 0), turning about +Y from −24° to 24° over 2 s under a dark sky; 16 frames at 8 fps (−24° to 21°). Its
  inset names `monitor#screen` (the plane z = 0.0201 m of the display's own space), `size: [0.5, 0.3]`, 400 px a
  metre (200 × 120 texels), `recess: {depth: 0.03, bezel: 0.03}`, its content a `glow` ground past every edge and a
  `beacon` bar across the left edge. 640 × 480, perspective, fov 40°, from (0.3, 1.5, 1.3) aimed at (0, 1.2, 0).
  Worked out here per frame: the window at the recess depth (49,118 to 59,729 px²), the same window on the face
  (7.1 to 12.7 px from it at its farthest corner in every frame), the opening (the window grown by 0.03 m) and the
  four walls with their planes; the turn carries a corner of the window 60 px. All four walls face the camera in
  every frame, with 1,279 to 6,625 judged pixels each. At the base the document draws flush: the content and the
  `depth` target on the face.
- **The inset at the check** (`insetScene`, AC2): a `scene` document as the agent sends it (no `layers`): a camera,
  a `display@1` (0.8 × 0.5 m, `bezel` 0.02) and the inset `screen-inset` on `monitor#screen` with one `rect@1` of
  content, and no light. `size` is `[0.76, 0.46]` in the two controls (the inset on the face, and the same inset
  projected with `project: {}`), and 0.5, `[0.5]` and `[0.5, 0.3, 0.1]` in the three refused. At the base all five
  are `presented`.
- **The arm** (`armDoc`, AC3, three `Scope:` tests): 480 × 270, `safe: 24`, 4 s at 20 fps (80 frames). A wall of
  code (160, 39, 97) behind everything, far from every role a label or a leader could take. The part `arm`, a
  0.6 × 0.2 × 0.2 m box 0.3 m up, slides along x (0 m, 1.9 m at 1.5 s, held to 2 s, 1.46 m at 2.5 s, 1.4 m at 3.5 s,
  0.6 m at 4 s) and turns about +Y from 0° to 80° over the first 2 s; its anchor `tip` is at (0.3, 0.1, 0) in its
  own space. Camera at (0, 1, 4) aimed at (0, 0.6, 0), fov 40°. The callout: `overlay.text@1` `callout`, `template:
  "Tip"`, `role: "caption"`, `anchor: {item: "arm", point: [0, 0, 0]}`, `offset: [-60, -110]`, `leader: {to:
  "arm#tip", line: "tint"}`, every other field at its default. Worked out here per frame: `arm#tip`'s and the arm's
  origin's projections. Frames 0 to 17 and 71 to 79 put both at least 1 px inside the safe frame (27 shown); 22 to 70
  put both at least 1 px outside it (49 hidden), frames 49 to 70 with the tip still inside the frame; 18 to 21 put
  them on different sides and are judged by no test. Shown, the tip projects 22.8 to 51.6 px from the origin, 40 px
  or more from where it started (from frame 4), and 39 px or more clear of where the text can be (a 140 × 44 px
  area at the callout's place). The same document without the callout is the frame to compare with.
- **The stage** (`stageDoc`, AC4, one `Scope:` test): 640 × 360, `safe: 24`: a floor, a post, a box turning and a
  box sliding under a 3 lx sun and a day sky; the main camera `cam` and two more, `left-cam` (9 m off, azimuth −65°,
  20° up, fov 45°) and `right-cam` (8 m off, azimuth 65°, 40° up). The collection `stage` holds every drawn item, the
  sun and the sky. Frames 1 and 3 at 2 fps. The halves: x 24 to 320 and 320 to 616, y 24 to 336 (296 × 312 px each);
  the two cameras' renders at that size differ at 32,723 of 92,352 pixels. The corner: x 24 to 202, y 24 to 118
  (178 × 94 px).
- **The flush screen** (`flushDoc`), **the controls** (`controlsDoc`: the arm, the envelope's view-class toggle
  `show-arm` bound to `items/arm/visible`, and `overlay.controls@1` `panel`) and **the type** (`typeDoc`: the arm
  under five text overlays `line-eyebrow` to `line-hint`, one per role, each with `font: "mono"`, `max_width: 160`,
  `margin: 32` and `anchor: "nw"`, the first a `template`, the other four `runs` of two and `below` the one before)
  are the documents the `Scope:` tests ask `view3d` to take or refuse.

## Criteria to tests

IDs are `#2511.` and the first 8 hex digits of the SHA-256 of each criterion's text, trimmed, white space collapsed
(`criterionId` in `scripts/proof-change.mjs`), checked against `issue-2511-body.md`. Each tagged test's title starts
`AC<n> #2511.<id>`, held as a string constant in its file. Each judge is run on a planted set of numbers, which it
must fail, before a binary is asked for.

That each judge can also pass was seen at the base, from scratch files kept outside the checkout and deleted since.
A twin of the recessed screen built of ordinary parts (a plate holding a flush inset 0.03 m behind the face's plane
and four thin slabs for the walls) passed AC1's three judges at frames 0, 5, 8, 12 and 15, and its wrong twins failed
the judge their clause names: the content on the face (the depth and the mask judges), square walls and no walls
(the wall judge). The callout written as an `overlay.frame@1`, which the base draws with a leader, passed every
judge of AC3 at its 27 shown and 49 hidden frames, failed the hiding judge with `hide: "never"`, and passed the
`elbow` and `gap` judges of the leader's `Scope:` test (its start moved 8.000 px). The right view of the split
screen passes AC4's judge at the base.

### AC1 `#2511.36148636`: `ac1-recess.test.ts` (3 tests, one run of 16 frames with `targets: ["final", "depth"]`)

> A recessed inset in a display face shows its bezel walls and its content at the recess depth, masked to its
> window, through a turn of the part

| Clause | Test | What it holds, every frame | Wrong programs (the base is one for each) |
|---|---|---|---|
| its content at the recess depth | "the content lies on the plane at the recess depth…" | every pixel 2 px or more inside the window at the recess depth reads, in the `depth` target, that plane's distance within 1.5 px of its slope plus 0.2 mm; the face's plane is 29 to 44 mm nearer there | `recess_content_on_face`: the walls are drawn and the content is left on the face. Fails naming the frame, the pixel, the distance read and the plane's |
| masked to its window | "the content stays masked to its window…" | no pixel showing the content (`glow` or `beacon`) lies more than 1.5 px outside the window at the recess depth; 98% of the pixels 2 px inside it show the content | `recess_walls_show_content`: the walls take the picture's edge texels. Fails naming the frame, the count and the first pixel outside |
| shows its bezel walls | "the four bezel walls draw…" | every pixel 2 px or more inside each wall's quad (the window's edge at the recess depth out to the opening's edge on the face) reads that wall's plane in the `depth` target | `recess_no_walls`: the content sits at the depth behind a cut with open sides; `recess_square_walls`: `bezel` isn't read and the walls stand square. Each fails naming the frame, the wall and the pixel |
| through a turn of the part | all three, at each of the 16 frames | the quads and planes follow the display's pose at each frame's own time | `recess_at_rest_pose`: the cut is placed by the part's pose at the first frame. Fails at the later frames, naming each |

### AC2 `#2511.fec9f44c`: `ac2-registry.test.ts` (2 tests, `deep-show` only)

> `inset@1` is listed by `deep_kinds` with its fields' forms, and a document giving `size` a non-pair is refused at
> check naming the field

| Clause | Test | What it holds | Wrong programs |
|---|---|---|---|
| listed by `deep_kinds` | "deep_kinds lists inset@1…" | `list` over `kind@1` holds `inset@1`, `available: true`; guard: the same listing holds `display@1` | the base; `inset_listed_unavailable`: the entry is there with `available: false`. Fails naming `inset@1` |
| with its fields' forms | the same test | `op: field` answers one line with at least one form for each of `face`, `size`, `px_per_unit`, `recess`, `content`, `view`, `overflow`, `project`, and one of `size`'s forms is a list of two slots | `inset_fields_without_forms`: the fields are listed typed `json` with no form; `inset_size_any_list`: `size` prints `[m]`. Each fails naming the field |
| a non-pair is refused at check | "a document giving an inset's size a non-pair is refused…" | the scene with `size` 0.5, `[0.5]`, `[0.5, 0.3, 0.1]` is `refused`; the same scene with `[0.76, 0.46]`, on the face and projected, is `presented` with no error | the base (no light: the check never reads the inset); `inset_size_unchecked`: `size` is declared as any value. Fails saying the revision is presented |
| naming the field | the same test | an error's `path` is `items/screen-inset/params/size`, and no error is at any other path | `inset_refusal_names_item`: the error's path is the item's, `items/screen-inset`. Fails listing the paths it got |

### AC3 `#2511.c8df09f0`: `ac3-callout.test.ts` (3 tests, one run: the arm with the callout and without it, 80 frames each)

> A callout anchored to a part draws its leader to the named anchor in the role it names, and hides with its overlay
> while the anchor leaves the safe frame

| Clause | Test | What it holds | Wrong programs (the base is one for each) |
|---|---|---|---|
| a callout anchored to a part | "the callout draws at its part's point and its leader ends on the named anchor's projection…" | at each of the 27 shown frames the row's `at` is within 0.5 px of the origin's projection plus `offset`, and 6 or more pixels of text draw by that place | `callout_in_corner`: a text overlay's `anchor` isn't read and it stays in the view's corner. Fails naming the frame and both places |
| draws its leader to the named anchor | the same test | the row's `leader.to` is within 0.5 px of `arm#tip`'s projection at that frame's time, and a pixel of the 3 × 3 around it differs by 48 code values or more from the frame without the callout | `leader_to_item_origin`: `ID#anchor` resolves to the item's origin (22.8 px off or more); `leader_on_rest_pose`: the anchor is read on the arm's first pose (40 px off or more). Each fails naming the frame, the end and the projection |
| in the role it names | "the leader draws in the role its line names" | the most changed pixel of that 3 × 3 is `tint` laid over the frame without the callout at a share of a half or more, within 3 code values | `leader_in_default_role`: `line` isn't read and the leader draws in `ink`. Fails naming the pixel, what it reads and the role's color |
| hides with its overlay | "the callout and its leader hide together…" | at each of the 49 hidden frames the row's `at` and `leader` are both null and the frame's `pixel_hash` is the frame's without the callout; at each shown frame both are there | `leader_outlives_callout`: off the safe frame the text hides and the leader goes on drawing. Fails naming the frame and where the leader draws |
| while the anchor leaves the safe frame | the same test | hidden exactly at the frames `arm#tip` projects outside the safe frame, 22 of them with it still inside the frame, and shown again from frame 71 | `callout_hides_behind_camera_only`: off-frame hiding isn't read; `callout_hides_at_frame_edge`: it hides against the frame, not the safe frame. Each fails naming the frame and "still inside the frame" where it is |

### AC4 `#2511.5277379a`: `ac4-split.test.ts` (1 test, one run of three calls)

> Two `overlay.view@1` anchored to opposite edges at half the frame's width each draw their camera's render in their
> rect

| Clause | What the one test holds, at frames 1 and 3 | Wrong programs |
|---|---|---|
| anchored to opposite edges | `left` (`anchor: "w"`) is judged in the left half of the safe frame and `right` (`"e"`) in the right half | the base (both sit bottom right: `left` fails, the left half showing the main view); `view_edges_swapped`. Fails naming the view, its edge and its rect |
| at half the frame's width | each rect is 296 × 312 px, `size: [0.5, 1]` of the safe frame, and the two tile it | `view_share_of_whole_frame`: `size` is taken of the frame, not the safe frame. Fails naming the rect |
| each draw their camera's render | every pixel 2 px or more inside each rect is within 1 code value of the same document without the views, through that view's camera at 296 × 312, drawn in the same run; guard: the two renders differ over a fifth of the rect | `views_share_one_camera`: every view draws through the first view's camera. Fails naming `right`, `right-cam` and the first pixel |
| in their rect | the same comparison, pixel for pixel at the rect's place | `view_scaled_into_rect`: the view is rendered at the frame's size and scaled into the rect. Fails naming the view and the count |

## Scope lines to tests

A Scope line no criterion reaches whole has one lean test, titled by the line. Each holds only what the design's
Inset or Overlay section states; where the design gives a field a form and no behavior, the test holds that
`view3d` draws a document giving the field in that form and refuses one giving a value outside it, naming the
field's path.

| Test (file) | What it holds |
|---|---|
| ``Scope: Inset `px_per_unit: proxy: auto` `` (`scope-fields.test.ts`) | the flush screen with `px_per_unit: {"proxy": "auto"}` draws, its window's centre showing its content; with `{"proxy": "fine"}` and with `"dense"` it is refused naming `items/monitor-inset/params/px_per_unit` |
| ``Scope: Overlay `overlay.controls@1` and `controls: [control ID]` `` (same file) | `controls: ["show-arm"]` draws; `["show-leg"]` (no control of the document) and `"show-arm"` (no list) are refused naming `items/panel/params/controls` |
| ``Scope: Overlay `runs`, `max_width`, `role`, `font`; `below`; `margin` `` (same file) | the type document draws; with `line-caption`'s `role: "banner"`, `font: 7`, `runs: "Arm tip"`, `max_width: [160]`, `below: "line-nowhere"` or `margin: [32]` it is refused naming `items/line-caption/params/<field>` |
| ``Scope: Overlay `leader {to, line, width, dash, end, elbow, gap}` `` (`scope-drawn.test.ts`) | at frame 0, the leader's pixels (those of `tint` laid over the frame without the callout): with the defaults their first 4 px from the label span at most three rows and all lie within 1.5 px of a level run and one segment to `arm#tip`; with `elbow: "none"` all lie within 1.5 px of one straight segment; with `gap: 12` the leader starts 8 px nearer its target than with the default 4, on the same level, within 1 px. `view3d` draws a leader giving every field at the design's value, `dash: true` with `end: "arrow"`, and `end: "none"`; it refuses `width: [1.5]`, `dash: "dashed"`, `end: "star"`, `elbow: "vertical"`, `gap: [4]`, each naming `items/callout/params/leader/<field>` |
| `Scope: Overlay anchors at a corner or an edge (so two view overlays make a split screen)` (same file) | a view with `anchor: "nw"` and no `size` (the design's `[0.3, 0.3]`) equals `left-cam`'s render at 178 × 94 in the rect x 24 to 202, y 24 to 118, and the bottom right rect, where it sat with no anchor, equals the main view |
| ``Scope: Overlay `hide: off_frame \| never`, the default hiding an anchored overlay whose point leaves the safe frame`` (same file) | two text overlays on the arm's origin with no leader: `fades` (no `hide`) and `stays` (`hide: "never"`). At the 30 frames the origin projects inside the safe frame both rows hold `at` within 0.5 px of its projection plus their offset; at the 49 outside it `fades` reads `at: null`; at the 23 of those still inside the frame `stays` holds its place. At frame 0 both draw their text; at frame 22 `stays` does and `fades` draws nothing |

## Legs that read INCONCLUSIVE

- Off macOS, or where `view3d` answers `unsupported_platform`: the 13 tests of the five files that draw.
- A binary that hasn't answered within its test's limit (600 s drawing, 300 s checking) is stopped by its PID and the
  test reads INCONCLUSIVE.
- No leg is INCONCLUSIVE on this Mac: the suite holds no budget, no timing and no taste criterion.

## Readings where the issue and the design leave a choice

- **"A display face"** is the `screen` part of a `display@1`, named `ID#screen`, as #506 reads a screen in a part's
  face.
- **`depth` and `bezel`.** The design gives `recess: {depth: m, bezel: m}` and the Scope "a window cut into the part
  at a depth with bezel walls". `depth` is read as the distance from the face to the content, measured against the
  face's normal. `bezel` is read as the walls' reach across the face: the window keeps `size` and its texel density
  at the depth, as `size` and `px_per_unit` say, and the opening in the face is `bezel` wider on every side, so the
  walls lean out and show as a frame around the content seen straight on. The other reading, an opening of `size`
  whose floor is `bezel` smaller, would leave the content smaller than its declared `size`.
- **"Shows its bezel walls"** is read from the `depth` target, not from color: the design says nothing of what a
  wall is painted with, so a judge of its color would be this job's invention, and a white wall beside a white face
  shows nothing to compare. The nearest surface drawn in a wall's quad lies on that wall's plane.
- **"At the recess depth"** is the same reading of the content's plane, with the picture's own colors showing there.
  The same content on the face would read 29 to 44 mm nearer and lie 7 to 13 px away at its farthest corner.
- **Tolerances the issue doesn't give.** A mask's edge 1.5 px and 98% of the inner pixels, #506's for the same
  reading. A plane's distance: the range the plane spans within 1.5 px of the pixel's centre, plus 0.2 mm (the base
  stands a flush window 0.1 mm proud of its face); pixels are judged 2 px inside a quad. A leader's end and an
  overlay's place 0.5 px, #468's and #506's. A view's pixels one code value in one run, #506's. The role: 3 code
  values at a share of a half or more, since a 1.5 px line always covers some pixel of a 3 × 3 by half. A leader's
  path 1.5 px; its start 1 px.
- **"A turn of the part"** is a channel on the display's rotation about +Y, 45° across the 16 frames.
- **"Its fields' forms"** are the forms `op: field` prints, as #1973 reads them, for the eight fields the design
  gives an inset: the seven of Inset and `project` of Inset: projected, which the base's inset reads and #506's
  documents give. An entry without `project` would have the check refuse every projected inset as an unknown field,
  so the second test also holds a projected inset to pass the check. Only `size`'s form is held to a shape, a list of
  two slots, since the criterion's second half is about `size` being a pair.
- **"A non-pair"** is one number, a list of one number and a list of three. **"Naming the field"** is an error
  issue whose `path` is `items/<id>/params/size`. The count of issues at the path and the issue's code and fix are
  not held: the criterion names none. The scene holds no light, so the refusal is the check's own reading of the
  inset's params (the Scope's "the document check validates its params") and not the light policy's evaluation of
  the scene, which at the base refuses the same value in a scene that holds a light.
- **"A callout"** is an `overlay.text@1` with a `leader`: the design's Overlay fields are those of `overlay.text@1`
  and `overlay.controls@1`, its leader is "a callout's line to the part it names", and the technical design sets
  "anchored type" and a callout's leader beside "a card: a 2D frame anchored to a part", which is `overlay.frame@1`.
  A frame overlay's leader is #468's and already holds at the base.
- **"Anchored to a part"** is `anchor: {item, point}` on the callout, the part's origin here; **"the named anchor"**
  is the leader's `to`, `arm#tip`, an item anchor 22.8 px or more from the origin on screen, so a leader drawn to
  the overlay's own point fails.
- **"In the role it names"** compares the leader's pixels with the look's color for `line`, a role other than the
  default `ink`.
- **"Hides with its overlay"** is read twice: the row's `at` and `leader` are both null, and the frame is the frame
  without the callout, by `pixel_hash`. **"While the anchor leaves the safe frame"**: the anchor is the leader's, as
  the design's sentence after "its target's anchor" and the base's frame overlay have it. The film holds times of
  both kinds, the anchor leaving and coming back, and no test judges the four frames where the callout's own point
  and the leader's anchor lie on different sides of the safe frame's edge.
- **"Opposite edges"** are `"w"` and `"e"`. **"Half the frame's width"** is `size[0] = 0.5`, a share of the safe
  frame as #506 has `size`; the height is the whole safe frame, `size[1] = 1`, since the design calls two such views
  a split screen. With the default `margin`, the safe inset, the two rects tile the safe frame.
- **"Their camera's render in their rect"** is the document without the views, its envelope `camera` set to the
  view's camera, drawn at the rect's size in the same run, compared pixel for pixel 2 px inside the rect (the border
  may take the outer 2 px, #506's reading).
- **`px_per_unit: proxy: auto`**, `overlay.controls@1`, `runs`, `max_width`, `role`, `font`, `below`, `margin`, and
  a leader's `width`, `dash` and `end`: the design gives each a form and no behavior of its own, so each is held to
  the least its Scope line says: taken in that form, refused outside it, naming the field. The check is `view3d`'s,
  where the base already refuses a frame overlay's and an inset's fields before it draws (#506's item 10), so the
  same call shows that a taken field also draws; AC2 alone reads the document check, since its Scope line is the
  registry entry.
- **`elbow` and `gap`** are held to the design's sentence: "from the overlay's nearest edge, less `gap`" is read as
  the leader's start moving by the change in `gap` (a shaped label's box isn't known to the suite), and "leaves the
  label level and turns once toward the part" as a level first run and one more segment.
- **`hide: never`** is read at the times its point is outside the safe frame and inside the frame, where the label
  itself still lies in the safe area.

## What isn't asserted, because neither the issue nor the design says so

- What a wall is painted with; a recess deeper than its part; a recess on a face named by an anchor; `recess` on a
  view inset; a turn past 45° of the view, where the opening's rim would hide part of the window.
- What density `proxy: auto` draws at; the kit fixture of the `inset@1` spec row and the kit ledger (the Scope names
  them, and no surface a caller of the binaries sees reads them); the forms of `recess`, `px_per_unit`, `content`,
  `view`, `face`, `overflow` and `project` beyond there being one.
- A callout's text size, color and box; where a leader starts, beyond its start moving with `gap`; the length of
  the level run; what a dash, a dot and an arrow look like, and the width a leader draws at.
- How an `overlay.controls@1` draws its controls and where; that its controls join the Tab order (every control of
  the envelope is a Tab stop at the base already); what `runs`, `max_width`, `font`, `below` and `margin` do to a text
  overlay's layout.
- A corner or an edge on `overlay.text@1` and `overlay.controls@1` beyond the check taking the word; a view overlay's
  `margin` other than the default; the other three corners and the `n` and `s` edges.
- Which anchor decides when a callout's own point and its leader's anchor lie on different sides of the safe frame's
  edge; an anchor behind the camera; `hide: clamp` on a text overlay (#298's is the frame overlay's).
- Seeking against playing, and budgets: no criterion names them.

## Files

- `helpers.ts`: the binaries, `deep-gpu run` and `deep-show run`, the readers of a frame, a row, a refusal, a
  listing and the document check. It imports #506's `helpers.ts` (shared by #468's redraft and #298's suite already)
  for the look, the envelope, the camera items and the PNG and reply readers, and sets the suite's timeouts.
- `fixtures.ts`: the documents and the geometry each is judged against. `judges.ts`: the pinhole, the planes and
  the judges, with nothing of the test runner in it.
- `ac1-recess.test.ts`, `ac2-registry.test.ts`, `ac3-callout.test.ts`, `ac4-split.test.ts`; `scope-fields.test.ts`,
  `scope-drawn.test.ts`.
- `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
