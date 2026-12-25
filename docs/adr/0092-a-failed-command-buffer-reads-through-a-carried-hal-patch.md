# 0092: a failed command buffer reads through a carried HAL patch

Status: accepted (#1552). The design states the rule under GPU surface (`docs/canvas-primitives.md`): a command buffer that failed never counts as a finished frame. The decisions below are the ones written nowhere else.

## Why a carried patch, not a completed handler

- **wgpu has no status call, and the pinned wgpu-hal 30.0.1 counts `MTLCommandBufferStatus::Error` as completed** in its Metal fence (`Fence::get_latest`). So `on_submitted_work_done` fires for a failed submission as for a good one.
- **One `wgpu::CommandBuffer` is several native buffers.** wgpu-core opens a new Metal command buffer for each compute and render pass and one for the transitions before it, and the HAL attaches its completion handler and fence entry to the last native buffer of the submission only. A handler added through `as_hal_mut` reaches only the buffer being encoded then. Neither sees an error in an earlier buffer of the submission.
- **Only the HAL's `Queue::submit` holds every native buffer of a submission**, so the fix is there: `vendor/wgpu-hal`, row #1552 of `vendor/README.md`. The behavior lives in `src/metal/failed.rs`, a new file, so it can't conflict on a rebase; the other hunks are one to four lines each.

## What the patch does

- **Every native buffer of a submission is a fence entry**, in submission order, under the submission's fence value. The HAL no longer relabels a buffer of ours `(wgpu internal) Signal`, so a failure names the buffer's own label: its pass's, or its encoder's.
- **Completion is a prefix.** A fence value is done only when every buffer of it and of every earlier value has finished; the value a completion handler wrote is held below the first unfinished one.
- **Each poll reads every pending buffer for an error, past a buffer still running**, and records each failed one once for its device: fence value, place in the submission, label, the error's description, which poll of that submission read it and which thread sent it. A view takes those of its own submissions (`deep_gpu::failed::claim`); the HAL also gives the calling thread's last fence value (`last_submitted`), which is how a view knows its submissions. Failures no view claimed wait, at most 64 of them, for the view that submitted them.

## What a view does with one

- **A frame's work starts before its layers are made.** The groups a frame draws through (painted looks, blurs, masks) submit work of their own while the module makes its layers. So the view notes the thread's last fence value before that and takes every failure up to the frame's own last value. Noted after the layers were made, a group's failure was nobody's, and a picture without its roof counted as good (#6311). Another view may send work from its own thread in between: a failure of that is left to it.
- **A failed frame never turns ready**: the fence record says `abandon`, and the last good frame stays on screen. The slot is handed out again only once a later submission of the view has completed. Only when every slot is held and nothing of the view is in flight does the view submit an empty submission and wait for it, so failures in a row can't starve the ring.
- **A failed slot's bytes are never read**: `View::read` answers nothing for it, so the `render` call never hashes a failed frame and refuses it as `gpu_failed`. An export draws its frames outside a view, so no slot guards them: it reads the record itself ([0105](0105-a-frame-draws-the-same-bytes-each-time.md), #5607).
- **Three failed frames in a row lose the device**, so the failures take #1413's reopen path and its pacing. The live call counts a loss that follows a reopen within 10 s as the same episode: its reopens keep the 1, 2 and 4 s schedule from the first failure and then give up to the placeholder, where a reopen that leads straight back to failures would otherwise start the schedule again.
- **The planted readings sit beside the right one in `failed.rs`** (`Reads::Last`, `Reads::Fence`, `Reads::UntilUnfinished`), and a test plants labelled buffers before a submission's own, each with a status per poll. A planted failure goes through the same reading every real one takes.
