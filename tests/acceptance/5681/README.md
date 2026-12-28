# #5681 blind suite: criterion 2, a toggle's value written where it binds in `view`, `eval` and an export

Written from issue #5681 (read live), the design's Control section (`docs/canvas-primitives.md`), AGENTS.md and the
base commit `fe2f7046074b4aa8edf7c5f282db5f744ea97037`, by a job that saw no implementation plan, diff, pull request
or notes on this work. No `tests/acceptance/506*` or other `tests/acceptance/5681*` folder, no other branch and no
commit after the base was read. Only the issue's second criterion is this suite's; the first and third are covered
elsewhere. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

| AC | ID | File | Test |
| --- | --- | --- | --- |
| 2 | `#5681.83d71d39` | `toggle-binds.test.ts` | one test, a 3D document and a 2D one |

The ID is `scripts/proof-change.mjs`'s `criterionId`: `#5681.` and the first 8 hex digits of the SHA-256 of the
criterion's text, trimmed, white space collapsed.

## What was read

- Issue #5681: What happens, Where, Found by and the three criteria. The expected values come from it: a toggle's
  value is written where it `binds`; `view`, `eval` with `pixels: true` and an export draw the same frame for the
  same value; Tab focuses the toggle and Enter appends `{control, value}` at t 0; an item written `"visible": false`
  draws as the scene without it.
- `docs/canvas-primitives.md`, Control: `kind: toggle`, `class: document | view | viewer`, `label`, `role`,
  `binds: [path]`, `default`; the value is the last input-track entry at or before t.
- At the base, only to find the surfaces: `crates/deep-show/src/main.rs` (how `deep_show`, `input`, `view` and `eval`
  calls parse), `frames.rs` (`eval`'s `pixels` reply, `snapshots[0].sha256`, and that an `eval` with no `track`
  reads the hub's input track), `input.rs` (`view`'s reply, `snapshot.sha256`, a 3D panel's view at the document's
  size, Enter on a focused toggle appending an entry), `time.rs`, `export.rs` and `export/run.rs` (`export` with
  `out`, `range: {still: {t}}` and `video: {codec: "png_seq"}`; an export with no `track` replays the hub's),
  `crates/deep-canvas-scene3d/src/scene.rs` (`mark.box@1` is a 3D kind) and `crates/deep-gpu-layer/src/warm.rs`
  (that controls sit in the document's top-level `controls`).
- Suites, for conventions only: `tests/acceptance/504/tsconfig.json`, `tests/acceptance/3990-redraft-ac3a/` (helpers'
  shape, `lane.json`, README), `tests/acceptance/5244-redraft-c3/helpers.ts` (the still export's call and a PNG
  reader), `tests/acceptance/5327/lane.json`.
- A probe at the base, outside the suite, ran this scenario's shape once to read the replies' fields (below).

## The surface

`deep-show run`, built by the test with `scripts/lease cargo build --locked --bin deep-show` and copied out of
`target/`. One scenario per document kind, three panels, three documents, presented by an agent session's
`deep_show`, with no clock, so every entry and every frame is at t 0:

1. `deep_show` of the toggled document and of the two written references.
2. `input` Tab in the toggled panel: `state.focus` must be the toggle, `shown`.
3. `input` Enter: `appended` must be exactly one entry, `{control: "shown", value: false, t: 0}`.
4. `view` of the panel, `eval {t: 0, pixels: true}` of its document, and `export {range: {still: {t: 0}}, video:
   {codec: "png_seq"}}` of it into a fresh folder: the frames with the toggle off.
5. `input` Enter again: one entry, `{control: "shown", value: true, t: 0}`; then step 4's three calls again: the
   frames with the toggle on.
6. Step 4's three calls on each written reference.

Every frame is read as pixels: `view`'s and `eval`'s PNG from the evidence store (its bytes must hash to its name),
the export's single PNG from its `out` folder, each decoded to RGBA.

## The fixtures

Both documents are 320 × 240 and hold one toggle, `shown`: `kind: toggle`, `class: document`, `label: "Shown"`,
`role: switch`, `binds: ["items/left/visible", "items/right/visible"]`.

- 3D room (`profile: scene`, modules `scene3d` and `input`): a perspective camera at (0, 4, 10) looking at (0, 1, 0),
  fov 40; a 10 × 0.2 × 6 floor box; two 2 u boxes, `left` at x −2.2 and `right` at x 2.2.
- 2D sheet (`profile: figure`, module `input`): an orthographic camera over the page; two `rect@1` cards, `left`
  (box [30, 60, 110, 120], `term_bright_red`) and `right` (box [180, 60, 110, 120], `term_bright_blue`).

The toggled document writes `left` visible and `right` hidden, with the toggle's `default: true`. So each value has
an item whose written `visible` it must overturn: off must hide `left`, on must show `right`.

The written references are the same document with the value already written at both bound paths: "written off" has
both items `visible: false` and `default: false`, "written on" both `visible: true` and `default: true`. They keep the
toggle so the only difference from the toggled document is how the value got there, and its default equals what is
written, so a program that also writes the default draws them unchanged.

## What the test asserts

For each document kind, all failures of both kinds gathered and reported together:

- The fixture shows something: on each surface "written off" and "written on" draw different frames. If not, the
  test fails as BLOCKED, never a pass.
- The value is written where it binds: with the toggle off, and then on, each of `view`, `eval` and the export draws
  exactly the frame the same surface draws for the reference with that value written.
- The three agree: for each value, `view` equals `eval` and `view` equals the export.

Frames are compared pixel for pixel, RGBA, with no tolerance: the probe at the base read 0 differing pixels between
`view`, `eval` and the export of the same document, in 3D and in 2D, so "the same frame" is exact here. A failure
names the document kind, the surface, the value, how many pixels differ, by how much and where.

## Wrong programs it fails

- The base, where no surface writes a document-class toggle's value: every toggled frame keeps `left` shown and
  `right` hidden, against both references, on all three surfaces and in both kinds.
- The value written only in `view` (the issue's Where: it must be written in one shared place): `eval` and the export
  miss the reference, and `view` differs from both.
- The value written in `view` and `eval` but not the export, or the other way round: that surface fails.
- A toggle that only hides what it binds, or only shows it: the other value fails.
- Only the first, or only the last, path of `binds` written: `right` never shows, or `left` never hides.
- Only the 3D path, or only the 2D one, fixed: the other kind fails.
- Only a view-class toggle honoured, as 2D's `Scene::shown` does at the base: this toggle is document-class.
- Only the default written, never an entry: the off frame keeps `left`.

Not covered here: view-class and viewer-class toggles, press controls, entries at t other than 0, and an `eval` or
export given its own `track`.

## Running

From the checkout's root, once per fresh worktree `scripts/lease npm ci`, then:

```
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5681
```

`BASE-RUN.txt` holds one run at the base.
