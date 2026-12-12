# Acceptance tests for #5244: a still, an export frame and seek against play light, roll and pick the paper as the live view does

Written blind from issue #5244, the design and base commit `dc81762393` ("Merge pull request #5245 …"), by a job that
saw no implementation; none existed. No other worktree, branch or pull request for #5244 was read. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue. Its Expected sentence is the criterion set: a still, an export frame and each side of seek against play
  (1) light the paper with the look's lamps (`light.back`), (2) roll the paper with a film side's camera roll and
  (3) pick the paper of a shot's own look, each as the live view does, proven against `deep-gpu`'s live frame by pixel
  hash as `tests/acceptance/2411` does.
- `docs/canvas-primitives.md`: Look `look@1`: light (`back: {lamps: [ID], transmission}`, lamps are items) and paper;
  Camera `camera@1` (in 2D `roll` turns the page); Shot (`look: name` defaults to the document's, `roll: deg` holds a
  Dutch angle under any move, a shot alone writes its camera's target, view width and roll); Export; Render-back.
- `docs/technical-design.md`: Dogfooding, and the parity rule that a comparison counts only when the frames hold at
  least 32 colors and 5% of their pixels off the most common one.
- For surfaces only: `crates/deep-show/src/frames.rs` (`canonical_rgba`, `film_rgba`), `frames/drawn2d.rs`
  (`ground_of`, `pose_view`), `print.rs` (`look_named`: a shot's look is a document asset by name);
  `crates/deep-gpu-layer/src/live.rs`, `film.rs`, `regions.rs` (`looks_of`: the `live` call's `looks` by name);
  `crates/deep-canvas-marks/src/drawn.rs` (`screen_lamps`, `camera_of`); `crates/deep-canvas-drawn/src/spec.rs`
  (`light.back`); `crates/deep-canvas-motion/src/shots/pose_fields.rs` (a shot's `roll`, `look`, `target`,
  `view_width`); `crates/deep-effects-render/src/drawn.rs` (`Page::seen_through`). `tests/acceptance/149`'s
  shadow-play fixture for how lamps are items. `helpers.ts` adapts `2411/helpers.ts`; `fixtures/look.json` is
  `2411/fixtures/look.json` with two lamp roles added.

## The fixtures

All are 480 × 270 figures on the aged sheet of #2411 (cold-press tooth, stains and foxing, `anchor: world`), with
nothing on the page but what each criterion needs, so every pixel is the sheet and the sheet moves with the camera.

- `lamplit-sheet.json` under `lamp-look.json`: #2411's dollying camera, plus two `circle@1` lamps, `lamp-warm` and
  `lamp-cool`, placed outside every frame the camera shows, which `lamp-look.json`'s `light.back.lamps` names. Its
  twin is the same document under `look.json`, the same look with no `light`.
- `rolled-film.json`: a 2D film whose one shot, `drift`, pans across the sheet for 2 s (`move: pan`, `by: 0.2`) and
  holds `roll: 12`. Its twin is the same document with the shot's `roll` taken out.
- `shot-look-film.json`: the same panning shot with no roll and `look: parchment-5244`, a second drawing look
  (`parchment-look.json`: laid tooth, another paper color, other stains). deep-show gets it as a document asset of
  that name, the live view as the `live` call's `looks` entry of that name. Its twin is the same document with the
  shot's `look` taken out, so it draws in the document's look.

## What each test drives

The expected value is the live view's frame at the same time on the same machine: `deep-gpu run`'s `live` call on
the writer's payload at 4 fps, each frame's `final` PNG decoded to RGBA. Before it is used, each live frame must show
a sheet (at least 32 colors and 5% of its pixels off its most common color) and the frames at different times must
differ; otherwise BLOCKED.

The planted twin of each criterion is that criterion's fixture without the thing it names, drawn by the live view in
the same test: at every time compared, the live frame of the fixture must differ from the twin's by pixel hash, or
the test is BLOCKED. A still, export or seek frame that drops the lamps, the roll or the shot's look draws the twin,
so it can't equal the fixture's live frame.

Each criterion has one file and two tests:

- `lamps.test.ts` (criterion 1), `roll.test.ts` (criterion 2), `shot-look.test.ts` (criterion 3).
- The first test of each: `deep-show run`'s `export` with `range: {still: {t: 1 s}}` and `video.codec: png_seq`, and
  `export` of `range: [0.5 s, 1.5 s]` at `frame_rate: [4, 1]`, `png_seq`; the still's one PNG and the export's four
  PNGs equal the live frames at 1 s and at 0.5, 0.75, 1 and 1.25 s by the SHA-256 of their RGBA rows.
- The second test of each: `determinism` with `compare: same_machine` at 0.5, 1 and 1.5 s; each side's
  `pixel_hash` equals the GPU pixel hash deep-show's own `pixel_hash` call gives the live frame's RGBA8 bytes, put in
  the evidence store.

A failure names the frame, both hashes, how many pixels differ and by how much, and each frame's color count.

## What the base already does, which these tests don't credit

Read in the code only; no run was made by this job (`BASE-FAILURE.txt`).

- `Hub::ground_of` passes no lamps to `Page::seen_through`, so a still, an export frame and both seek sides of the
  lamp fixture draw the twin's paper, where the live view's `marks_at` passes `screen_lamps`.
- `film_rgba` draws each side's paper through `drawn2d::pose_view`, which keeps the pose's target and width and drops
  its roll; its items do roll (`film::view` rotates by `pose.roll`).
- `film_rgba` uses a side's own look only for its print finish and tone map; the paper is always the document look's.

## Open points

- **The live view may not roll a 2D frame either.** Read in the code, the live view's 2D camera is
  `drawn::view_of`/`camera_of`, whose `View` has a target, a scale and a center and no rotation, though the shot writes
  `roll` into the camera's params. If so, the live frames of `rolled-film.json` and its unrolled twin are one picture,
  and both roll tests read BLOCKED (the twin guard), not PASS, until the live view rolls the page as the design says
  ("`roll` turns the page"). The tests are written to the issue's expected behavior and were not bent to that.
- Lamps are drawn as items too: each lamp circle is placed outside every frame either camera shows, so no item's raster
  path decides a test; that they stay off-frame under the dolly is read from the fixture, not seen.
- That the live view draws a shot's own look's paper (through `regions::looks_of` and the side's `Drawing`) is read
  from the code and not seen in a run; if it doesn't, the shot-look tests read BLOCKED by their twin guard.
- `pan` with `by: 0.2` on an orthographic 2D shot slides the target by a fifth of the view width over the shot, read
  from the design; the tests need only that the frames at different times differ, which they check.
- Typecheck not run here: this worktree has no `node_modules`, and none was linked in.

## Run them

Each file builds `deep-gpu` and `deep-show` and draws on the GPU, so the folder runs alone (`lane.json`).

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 30 -- \
  npx vitest run --root tests/acceptance/5244 --no-file-parallelism --testTimeout=1800000
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5244/tsconfig.json
```

Off macOS every test fails `INCONCLUSIVE:`; a reply that says the GPU or platform is missing reads `INCONCLUSIVE:` too.
A build that fails fails each test with cargo's error. Each file builds the two binaries with `cargo build --locked`
itself, inside the test grant, honoring `CARGO_TARGET_DIR`.
