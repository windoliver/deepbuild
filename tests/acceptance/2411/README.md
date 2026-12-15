# Acceptance tests for #2411: a still, an export frame and seek against play draw a drawing look's paper as the live view does

Written blind from issue #2411 (its text and its Nov 13 correction), the design and base commit `14e7fcca3c` ("Merge
pull request #5211 …"), by a job that saw no implementation; none existed. No other worktree, branch or pull request
for #2411 was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding).

## What was read

- The issue. It has no criteria list; its Expected sentence is the criterion set: (1) a still, (2) an export frame and
  (3) each side of seek against play draw the paper's sheet as the live view does, through the same pass.
- `docs/canvas-primitives.md`: Look `look@1`: paper; Export (Fields, Semantics, It can never); Render-back.
- `docs/technical-design.md`: Dogfooding, and the parity suite's rule that a comparison counts only when the frames
  hold at least 32 colors and 5% of their pixels off the most common one.
- For surfaces only: `crates/deep-show/src/frames.rs` (`canonical_rgba`, `Hub::ground`), `frames/drawn2d.rs`,
  `time.rs` (the `export` and `determinism` calls, a side's `pixels` and `pixel_hash`), `export.rs` (`parse`),
  `determinism.rs` (`pixel_hash`, `render_hash`), `main.rs` (`pixel_hash`); `crates/deep-gpu-layer/src/live.rs` and
  `calls.rs` (the `live` call); `crates/deep-groups-render/src/frame2.rs` (`drawn_by`); `crates/deep-canvas/src/
  document/mod.rs` (`seed`). The suites `1561/`, `501/` (`exports.test.ts`), `239/` (`seek-play.test.ts`) and `1871/`
  for conventions; `helpers.ts` adapts `1561/helpers.ts` and `fixtures/look.json` is `1561/fixtures/look.json` with its
  wash fill, tapered line and light removed.

## What each test drives

The fixture (`fixtures/aged-sheet.json`) is a 480 × 270 figure with nothing on its page: a 2D camera dollies across it
for 2 s. Its look (`fixtures/look.json`) is a drawing basis whose one drawn field is its paper: a cold-press tooth, age
(stains and foxing, seeded from the document's `seed`) and `anchor: world`. So every pixel of a frame is the sheet, and
the sheet moves with the camera.

The expected value is the live view's frame at the same time on the same machine: `deep-gpu run`'s `live` call on the
writer's payload at 4 fps, each frame's `final` PNG decoded to RGBA. Before it is used, the live frame must show a
sheet (at least 32 colors and 5% of its pixels off its most common color; otherwise BLOCKED) and the frames at
different times must differ (the camera moves).

- `still.test.ts`: `deep-show run`'s `export` with `range: {still: {t: 1 s}}` and `video.codec: png_seq`; its one PNG
  equals the live frame at 1 s by the SHA-256 of its RGBA rows.
- `export-frames.test.ts`: `export` of `range: [0.5 s, 1.5 s]` at `frame_rate: [4, 1]`, `png_seq`; its four PNGs equal
  the live frames at 0.5, 0.75, 1 and 1.25 s.
- `seek-play.test.ts`: `determinism` with `compare: same_machine` at 0.5, 1 and 1.5 s; each side's `pixel_hash` equals
  the GPU pixel hash deep-show's own `pixel_hash` call gives the live frame's RGBA8 bytes, put in the evidence store.

A failure names the frame, both hashes, how many pixels differ and by how much, and each frame's color count.

## What the base already does, which these tests don't credit

Read in the code only; no run at the base was made (`BASE-FAILURE.txt`: no grant came).

- The live view draws a drawing look's paper with its tooth and age through `frame2` (#1561), so the guards on the
  live frames should pass at the base.
- `deep-show`'s `frames` call with `pixels` already draws such paper on the GPU through `frame2` (#1561), as a
  `display_only` picture. No test here reads it: the issue names the still, the export frame and seek against play,
  which go through `canonical_rgba` and fill the look's `ground` role flat (`Hub::ground`).

## Open points

- The fixture holds no item but its camera, so every pixel is the sheet and no item's raster path decides a test. That
  `deep-show` presents, exports and compares such a document, and that the live view draws it, is read from the code
  and was not seen in a run.

## Run them

Each file builds `deep-gpu` and `deep-show` and draws on the GPU, so the folder runs alone (`lane.json`).

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 30 -- \
  npx vitest run --root tests/acceptance/2411 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/2411/tsconfig.json
```

Off macOS every test fails `INCONCLUSIVE:`; a reply that says the GPU or platform is missing reads `INCONCLUSIVE:` too.
A build that fails fails each test with cargo's error. Each file builds the two binaries with `cargo build --locked`
itself, inside the test grant, honoring `CARGO_TARGET_DIR`. `BASE-FAILURE.txt` records why no base run was made.
