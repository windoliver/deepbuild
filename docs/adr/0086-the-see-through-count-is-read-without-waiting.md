# 0086: The see-through count is read without waiting, and a wait for a free slot sleeps on a signal

Status: accepted (#4576).

- **The fragment count is read from a ring of three readback buffers, never by a blocking poll.** Each frame that draws per-pixel items copies its count into the first of three buffers not being mapped (`crates/deep-scene3d-render/src/oit.rs`). `Oit::check` maps that buffer, polls the device once without blocking, and reads the newest frame the GPU has finished. A frame still on the GPU is read at a later check. The render worker waits for its slot before checking (`View::wait_done`), so there the count is the frame's own, and a frame that ran out of room still draws again with more. A caller that doesn't wait reads a frame or two late. Three buffers are enough because at most two frames are in flight. With one buffer, a frame would copy into a buffer still being mapped, which wgpu refuses.
- **A blocking poll is counted on the app's device.** `counted::Wgpu::poll` counts every `PollType::Wait` in `Reading::blocking_polls`, and `wait::poll` reaches it for the app's device. A frame's blocking polls are therefore a reading, like its buffers and bind groups.
- **`View::wait_free` sleeps on a Condvar.** The UI side's moves that can free a slot (`latch`, `retire`, `completed` and `committed`) signal it after they release the ring's lock. The wait checks for a free slot under that lock, so no signal is lost between the check and the sleep. It still gives up at `WAIT_FREE_LIMIT`, as the sleep loop it replaces did.
- **Steady-state frames already make no buffers.** The buffers the issue listed (`sway.rs`, `ao.rs`, `cull.rs` and the others) are made when their pass is built or when their size changes, not each frame. The suite's steady-state check passes at the merge base, so no shared per-frame buffer was added.

`formal/tla-perf/GpuPipelineAndPacing.tla` checks all three and has a planted wrong program for each.
