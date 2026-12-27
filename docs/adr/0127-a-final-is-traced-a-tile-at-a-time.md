# 0127: a final is traced a tile at a time

Decisions in `crates/deep-scene3d-render/src/path.rs`, `path/tiles.rs`, `path.wgsl`, `crates/deep-gpu/src/submission.rs` and `crates/deep-gpu-layer/src/finals.rs`, from #1392. The design states the rule under Export: path-traced finals (`docs/canvas-primitives.md`); the decisions below are the ones written nowhere else.

## Tiles

- **A tile takes all its batches before the next one starts.** Its sums are then the only ones the GPU holds. With the batches outside, every tile's sums would stay on the GPU between batches, or be copied out and back each time. A submission is one batch of one tile either way, and each is waited on before the next is sent.
- **The tile is read from the frame's pixel count alone**: the whole frame up to 1,000,000 pixels, 1,024 × 1,024 above that, cut at the frame's edges (`tiles::tile`). The issue also lets the ray class set it. Nothing measured yet says an emulated chip needs a smaller tile, so both classes take the same one until an M1 has been read.
- **A batch's samples are still counted from the frame's pixels.** So a tile's submission is half the whole frame's at 1080p and an eighth at 4K, and each pixel takes its samples in the order it did.
- **Only the buffers' indices are the tile's.** `path_cs`, `ids_cs` and the slab probe's `beam_cs` add the tile's corner to the invocation before they build a ray or a seed, so the bytes are those of an untiled frame. `final_untiled` traces one, to compare with.

## Submissions

- **The tracer claims its own failed submissions.** A view reads the failures of the submissions it sends after the trace, so a batch macOS ended was reported by nobody and its light was missing from the frame. `Submissions` waits for each submission, then reads [0092](0092-a-failed-command-buffer-reads-through-a-carried-hal-patch.md)'s record for it.
- **`longest_submission_ms` is the wall clock's, from the submit to the end of its wait.** The limit comes from the GPU's own times, and a wait to start only adds to the wall's. So a reading under the limit is under it by the GPU's clock too, and it takes no further submission to read. A busy Mac makes it read high: over 100 submissions on an M5 Max at a load near 70, the GPU's median and longest were 56 and 65 ms, the wall's 61 and 184 ms.
- **A test adapter may keep a clock of its own.** Its row in the `--adapters` file gives `ns_per_path` and `submission_limit_ms`: a submission takes that long for each path it traces, whatever the real device took, and one over the limit fails through the record a real failure takes. A test of the limit then reads the same on a busy machine.
- **`trace_peak_bytes` is what the trace added.** The raster frame a final is compared with has targets the size of the frame, whatever the tile, so the device's total can't stay level from 1080p to 4K. The reading is the device's allocated size at each submission, less what it held when the trace began, once everything released before that was freed.

## A final that stops

- **A final a device stops keeps the frames it had checked.** Their light goes into the store as a finished run's does, so the next run traces from the frame that was lost. A final whose own check failed keeps none, as #178 has it.
- **A loss between frames stops a final too.** The device is reopened under a frame without an error, so the run compares the device's epoch before and after each frame rather than waiting for one.
- **A final's pictures wait in a folder of their own inside `out`**, and move out of it once the call has answered. A refused final removes the folder, so it never touches a picture an earlier call left under the same name.
