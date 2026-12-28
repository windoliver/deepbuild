# Acceptance tests for #5607: a closing 3D frame draws the same each time, and an export never delivers a frame whose GPU work failed

Written first, by a job that never saw an implementation, from issue #5607 and its comment, the design and the base
commit `96e5d478ff` ("Merge pull request #5901 …"). The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job.

The criteria are the numbered list in the issue's comment, 1 to 3. Test titles call them AC1, AC2 and AC3.

## What was read

- Issue #5607 and its one comment.
- `docs/canvas-primitives.md`: Export, Check input (export kinds, `export.fidelity`), Determinism class, GPU surface
  ("A command buffer that failed never counts as a finished frame"). ADR 0092.
- The base's `crates/deep-gpu/src/failed.rs` and `vendor/wgpu-hal/src/metal/failed.rs` (`FailedBuffer`, `claim`,
  `plant_next_submission`), `crates/deep-show/src/export/{frames,fidelity,run,test_guards}.rs`, `over3d.rs`
  (`frame3d_bare`, `frame3d`, `faults`), and `crates/deep-canvas-test-modules/src/lib.rs` (`test.guards`).
- Suites `5511`, `5511-redraft-ac3a`'s entry in `known-failures`, `1552`, `157`, and `501`'s helpers, which this
  suite imports unchanged.

## The fixtures

**The closing page** (AC1): profile `scene`, 1440 × 948, 60 fps, 30 frames, the camera pushing in from z 7 to 6.4,
so no frame is held from the one before it. A paper page (`mark.box@1`) with three lines of `mark.text@1` on it, a
glass pane (`transmission: 1`) over the text, a brass block, a lit filament (`emission_strength: 8`), a sun with a
shadow, a sky, and a 2D `text@1` label over the frame. Its look is `packs/studio-1.0.0/looks/physical_film.json` with
`edges: {role: ink, width: 2, angle: 30}` and `bloom: {intensity: 0.2, radius: 0.85}`. The frame near the end is
frame 28. The filmed document of the issue isn't used.

**The three-frame film** (AC2, AC3): #5511's clean film, 1280 × 720 at 30 fps, a box on a floor with the camera moving
across it, three different pictures. With one guard item it is AC2's faulted film; with two `test.redraw@1` items it
is AC3's. The clean film is presented as a second document (`01JB501E000000000000000002`), because the hub refuses a
revision that leaves an item out unnamed.

## Readings chosen where the issue leaves a choice

### AC1

- **The reference** is the raw BGRA8 picture of frame 28 that a one-frame `png_seq` export with `readback: true` keeps
  in its evidence folder, from its own process, whose session starts at frame 28. No receipt's hash is read for it.
- **Continuous play** is one `png_seq` export of frames 0 to 29 in one shard, from its own process. Its kept picture
  of frame 28 is compared with the reference pixel by pixel.
- **The second draw with three shards** is an H.264 export of frames 0 to 29 with `shards: 3`, from its own process.
  Its first draw's kept picture is compared pixel by pixel. Its second draw is read through the delivery: the export
  is delivered only if each second draw has the first draw's hash, `receipt.fidelity.redrawn` must be 30, and the hash
  the two draws agree on must be the BLAKE3 the test computes of the reference's own bytes.
- **A difference** is reported as `frame 28 drawn by <what> differs from the fresh seek's picture in <n> pixels, all
  inside the box [x, y, w, h]`.

### AC2: the planted failure

A new item kind of the `test.guards` module, in builds with `test-export-guards`:

    "fault": {"id": "fault", "kind": "test.failed_buffer@1", "name": "Fault", "order": "a3",
              "params": {"frame": 1, "pass": "first", "at": "draw"}}

- `frame`: the frame's index in the film. `pass`: `"first"` for the export's own draw, `"second"` for the draw
  `export.fidelity` makes. `at`: `"draw"` or `"hash"`.
- **What it does.** As that pass draws (or hashes) that frame, it arms one failed native command buffer on the
  export's own GPU device with `deep_gpu::failed::plant_next_submission(device, &[PlantedBuffer {label, statuses:
  vec![Status::Error]}])`, just before the frame's own draw (or hash) submits its work. The failure so goes through the
  record a real one takes: `failed::claim` gives it.
- **The label** is `test.failed_buffer@1 frame <k> <pass> <form> <at>`. `<form>` is `texture` when the frame is kept
  on the GPU (`Hub::frame3d_bare` and the hash taken from that texture) and `bytes` when it comes back through memory
  (`Hub::frame3d` and the hash of those bytes). The test reads the route from it. The six labels it expects:
  `frame 1 first bytes draw`, `frame 2 first bytes hash`, `frame 1 first texture draw`, `frame 2 first texture hash`,
  `frame 1 second bytes draw`, `frame 2 second bytes hash`.
- **What it leaves in the picture.** With `at: "draw"`, that draw's picture of the frame is opaque magenta (BGRA
  `ff 00 ff ff`) in place of the scene, as `test.validation_error@1` leaves it, since a buffer that failed did no
  work. A program that compares hashes before it reads the record therefore says `export.fidelity` for the second
  draw, which is the wrong answer. With `at: "hash"`, the picture and the digest are left as they are.
- **What it doesn't do.** It draws nothing else. It fires only in an export, never in `deep show`, its checks or a
  still. It never moves the document off the route the clean film takes: it isn't in `test_guards::reads_frame`.

### AC2: the answer

    {"outcome": "stopped", "code": "gpu_failed", "frame": 1,
     "issues": [{"code": "gpu_failed", "frame": 1, "buffer": "test.failed_buffer@1 frame 1 first bytes draw",
                 "what": "… test.failed_buffer@1 frame 1 first bytes draw …"}]}

- `buffer` is the failed native command buffer's own label. `what` is free text that quotes the label
  (`FailedBuffer::describe` does).
- The frame named is the one whose work failed, though a digest is read back a frame late. The hash cases fail on
  frame 2, the last, so a record read only when a next frame comes misses them.
- "Writes no file": the folder of `out` is empty after the export, and the run answers no `receipt` for that `out`.
- "The next clean export in the same run" is the clean film presented as the other document and exported next, in the
  same process. Its receipt's `frame_hashes`, its PNGs' decoded pixels (on the two PNG routes) and its
  `fidelity.redrawn` equal those of the clean film exported in a process of its own.

| Route | Export call beyond `doc`, `out`, `range`, `frame_rate` | How the clean control proves the route |
|---|---|---|
| `memory` | `video: {codec: png_seq}`, `readback: true` | `work.draws` 3, `work.frames_read_back` 3 |
| `texture` | `video: {codec: png_seq}`, `tool: test-frames@1.0.0`, `brief: {tools: [test-frames@1.0.0]}`, `purpose: draft` | `work.draws` 3, `work.frames_read_back` 0 |
| `h264` | `video: {codec: h264}` | the second draw is always through memory |

### AC3: what the refusal gains

The refusal keeps its outcome `stopped`, its code `export.fidelity` and its frame. Its issue gains two fields:

    {"check": "export.fidelity", "code": "export.fidelity", "frame": 1, "what": "…",
     "differs": {"pixels": 704, "box": [40, 20, 176, 64]}, "third": "first"}

- `differs.pixels`: how many pixels of the first and the second draw differ in any BGRA8 byte. `differs.box`: the
  smallest box `[x, y, w, h]` that holds them, in pixels of the exported frame from its top left corner.
- `third`: `"first"` or `"second"`, the draw whose bytes a third draw repeats, or `"neither"`.
- The test computes the expected values from its two `test.redraw@1` items, `[40, 60, 24, 24]` and `[200, 20, 16, 8]`,
  which fill `ink` and, the second time the process draws frame 1, `ground`: 24 × 24 + 16 × 8 = 704 pixels, and the
  box that spans both. A count of the box's own area, or a box of the whole frame, is wrong.
- **`third: "first"`**: the film's first export. The odd draw is the export's second, and the third repeats the first.
- **`third: "second"`**: a one-frame export of frame 1 comes before it in the same run, so the odd draw is the
  export's first, and its second and third agree. This export has `readback: true`, so the first draw's bytes are in
  the evidence folder when the refusal counts pixels.
- **Not held here:** a refusal whose third draw doesn't repeat the first while `readback` is off. The export keeps
  only a hash of the first draw then, so no picture of it is left to count from. The issue doesn't say what the refusal
  names in that case.

## The planted programs

| Name, the scenario's top-level `"planted"` | Wrong behaviour | Criterion |
|---|---|---|
| `test.redraw@1` on frame 28, and an earlier export of it in the same run | continuous play draws frame 28 with one rect in another colour | AC1 |
| `export_ignores_failed_buffers` (new, a `module_planted` value) | the export never reads the device's record of failed command buffers, as the base doesn't. It keeps every frame on the route the shipped program picks, as `export_ignores_raised_errors` does | AC2 |
| `fidelity_keeps_frames` (#157's) | `export.fidelity` compares with the first draw's kept picture and draws nothing again, so the film is delivered | AC3 |

## Tests

| File | Criterion | Tests |
|---|---|---|
| `closing-page.test.ts` | AC1 | the fresh seek, continuous play and both draws in three shards agree; the twin |
| `failed-buffer.test.ts` | AC2 | one test a route (`memory`, `texture`, `h264`), each with a failed draw and a failed hash, and the clean export after each; the twin over all six failures |
| `second-draw.test.ts` | AC3 | the third draw agrees with the first; with the second; the twin |

Off macOS AC2's tests read `BLOCKED:`, never a pass: the record of failed native command buffers is Metal's.

## Build and run

One build, `cargo build --locked --bin deep-show --no-default-features --features full,test-export-guards,test-encode-tools`
(501's `useShow`), into `$CARGO_TARGET_DIR` or `target/`, copied out once a file. After `npm ci`:

    PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
      node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5607

Typecheck: `node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5607/tsconfig.json`.

## At the base

`BASE-FAILURE.txt` is one run of the three files at `96e5d478ff` on an Apple silicon Mac, in one test grant: 7 of 9
fail, 2 pass, in 52 s.

| Test | At the base | Why |
|---|---|---|
| AC1, the three draws agree | fails | continuous play, and both draws in three shards, differ from the fresh seek in 18 pixels inside [387, 358, 573, 90], where the page's text is. Play and the three shards agree with each other |
| AC1's twin | passes | it needs only `test.redraw@1` and this suite's own comparison, which names 1,920 pixels in [1200, 80, 60, 32] |
| AC2, the three routes | fail | the build skips the unregistered `test.failed_buffer@1` and answers `exported` |
| AC2's twin | fails | the build knows no planted `export_ignores_failed_buffers` (`bad_input`) |
| AC3, a third draw that agrees with the first, and with the second | fail | the refusal names two hashes and has no `differs` and no `third` |
| AC3's twin | passes | `fidelity_keeps_frames` is the base's own planted program, and it delivers the film |

AC1's failure at the base is a difference of history, not of chance. With the twin's document, the play in a run that
had already drawn frame 28 by a seek matched the fresh seek of another process everywhere but in the planted box, so
the same frame drawn first gives the same bytes in two processes. The same film with the camera 1.8 m closer differed
in 66 pixels, by one step of 255 in one to three channels, all on the edges of the world text's letters. That closer
picture was looked at and showed the page, its text, the glass, the filament's glow, the ink edges and the label; the
film as it is now, with the camera pulled back and the label moved off the heading, was run but not looked at.
