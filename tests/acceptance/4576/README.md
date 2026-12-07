# Acceptance tests for #4576: no OIT wait in a live frame, no wait_free spin, no steady-state buffers

Written first, blind, from issue #4576 (its title and body, scope, four acceptance criteria and proof line), the
design section it links and base commit `2787cb642`, by a job that never saw an implementation. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding).

## What was read

AGENTS.md, GLOSSARY.md, `node scripts/design-section.mjs --issue 4576` (`docs/canvas-primitives.md`, Render worker:
"GPU-layer evaluation and encoding run off the UI thread"). At the base, for surfaces only:
`crates/deep-gpu/src/{view,ring,wait,counted,alloc,device,render}.rs` (`View::new`, `render`, `wait_done`,
`wait_free`, `Ui::latch`, `Ui::states`, `Ring`'s moves to `SlotState::Free`, `wait::poll`'s bounded `PollType::Wait`,
`counted::Wgpu`, `Counts::read`, `Reading::since`, `alloc::{core_thread, start, stop, note, outside}`),
`crates/deep-gpu/tests/noop.rs`, `crates/deep-scene3d-render/src/{oit,lib,module}.rs` (`Oit::check`'s map and wait,
`Renderer::check_fragments`, `Renderer::compiled_names`, `draw_offscreen_texture`),
`crates/deep-scene3d-render/tests/held_memory.rs`, `crates/deep-gpu-layer/src/session3.rs` (the frame loop that
calls `wait_free` and `check_fragments`), `crates/deep-canvas-scene3d/src/scene.rs` (`resolve: per_pixel`),
`formal/tla-perf/README.md` and its `<Model>.<plant>.cfg` naming, `scripts/proof-change.mjs` (the criterion ID),
`scripts/lanes.mjs` (lane.json), and suites 4427, 4579, 4467 and 1903 for format.

## Run them

**The implementer adds these entries** (this job writes only in this folder):

```toml
# crates/deep-gpu/Cargo.toml
# Issue #4576: the acceptance tests, written blind in tests/acceptance/4576.
[[test]]
name = "acceptance_4576_wait_free"
path = "../../tests/acceptance/4576/wait_free.rs"
```

```toml
# crates/deep-scene3d-render/Cargo.toml
# Issue #4576: the acceptance tests, written blind in tests/acceptance/4576.
[[test]]
name = "acceptance_4576_oit"
path = "../../tests/acceptance/4576/oit.rs"

[[test]]
name = "acceptance_4576_steady"
path = "../../tests/acceptance/4576/steady.rs"
```

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 120 -- \
  cargo test --locked --no-fail-fast -p deep-gpu --test acceptance_4576_wait_free
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 120 -- \
  cargo test --locked --no-fail-fast -p deep-scene3d-render --test acceptance_4576_oit --test acceptance_4576_steady
TLA2TOOLS=/private/tmp/tla/tla2tools.jar node --test tests/acceptance/4576/tla.test.mjs
```

`tla.test.mjs` finds the jar at `$TLA2TOOLS` (default `/private/tmp/tla/tla2tools.jar`) and Java at `$JAVA`, else
`$JAVA_HOME/bin/java`, else `java` on the path. Missing either, the TLC tests fail with `BLOCKED:`, never a pass. It
runs TLC from `formal/tla-perf/` as `java -cp <jar> tlc2.TLC -workers 1 -deadlock -metadir <tmp> -config <cfg>
GpuPipelineAndPacing.tla`.

Every Rust file runs on wgpu's noop backend. `wait_free.rs` waits 200 ms on a busy ring twice per test and counts
the waiting thread's heap allocations with a global allocator, so `lane.json` runs the folder alone.

## Surfaces the tests assume

The issue names the counters but not their names; each is the smallest one the criterion can be read through, and
the implementer adds it.

- **`deep_gpu::counted::Reading::blocking_polls: u64`** (with `Counts::read` and `Reading::since` covering it): the
  device's polls that block, every `poll` with `wgpu::PollType::Wait { .. }` (`PollType::wait_indefinitely()`
  included, bounded or not, with or without a submission index), since the device opened. `PollType::Poll` doesn't
  count. Every such poll of the app's device must reach the count: a call written `device.device.poll(..)` on a
  `counted::Wgpu` (so `Wgpu` needs a `poll` of its own that counts, which method resolution picks before wgpu's
  through `Deref`), and `deep_gpu::wait::poll`/`poll_until` on the app's device.
- **`deep_gpu::view::View::wait_free_wakeups(&self) -> u64`**: how many times `View::wait_free` has woken from
  blocking to read the ring again, since the view was made. A Condvar's return from `wait` (or `wait_timeout`) counts
  one; a sleep that ends and reads the ring again counts one. The first read before it blocks isn't a wakeup.
- Unchanged and used: `View::new`, `View::render`, `View::wait_done`, `View::wait_free(&mut self, &mut u32) ->
  Result<(), String>`, `View::ui`, `Ui::latch`, `Ui::states`, `deep_gpu::alloc::{core_thread, start, stop, note}`
  (allocations inside `alloc::outside(..)` are wgpu's and don't count, as `alloc.rs` defines);
  `deep_scene3d_render::{Renderer::new, Renderer::check_fragments, Renderer::compiled_names, draw_offscreen_texture,
  Planted}`; `counted::Reading::buffers`.
- `formal/tla-perf/GpuPipelineAndPacing.tla` with `GpuPipelineAndPacing.cfg`, and three planted configs beside it:
  `GpuPipelineAndPacing.sync-drain.cfg`, `.sleep-poll.cfg` and `.still-repaint.cfg`.

## Criteria to tests

IDs come from `scripts/proof-change.mjs`'s criterion ID, computed from the live issue. Each Rust test's name starts
`acN_<id hex>_`, each failure message with the ID; each `tla.test.mjs` title starts with the ID.

| ID | Criterion | File: tests | What it asserts | Base |
|---|---|---|---|---|
| `#4576.abe6c124` | AC1: `GpuPipelineAndPacing.tla` passes with 0 violations | `tla.test.mjs`: the TLC check | The model and its cfg exist in `formal/tla-perf/`; the cfg lists `NoSyncGpuDrainInLiveFrame`, `ZeroBusySpinSlotWait` and `ZeroStillViewGpuBurn` as INVARIANTs and the model defines each; TLC prints `Model checking completed. No error has been found.`, reports no `is violated`, exits 0. | fails: neither file exists |
| | twins | `tla.test.mjs`: one test per planted cfg | `GpuPipelineAndPacing.sync-drain.cfg` makes TLC print `Invariant NoSyncGpuDrainInLiveFrame is violated`; `.sleep-poll.cfg`, `ZeroBusySpinSlotWait`; `.still-repaint.cfg`, `ZeroStillViewGpuBurn`. Each cfg lists its invariant. | fail: the files don't exist |
| `#4576.cdadd630` | AC2: a live frame with active OIT geometry makes 0 `wait_indefinitely` calls; a planted `oit.rs` that waits fails the frame-poll counter check | `oit.rs`: `ac2_…live_frames_drawing_see_through_items_per_pixel_make_no_blocking_device_poll` | On the noop device, a `Renderer` draws 12 frames of two see-through boxes (`alpha_mode: blend`, `resolve: per_pixel`) over a floor, the camera turning 1° a frame, each frame as the live loop does it: `draw_offscreen_texture`, then `Renderer::check_fragments`. Summed over the 12 frames (drawing and check together), `blocking_polls` grows by 0. The renderer compiled `scene3d.resolve`, so the frames went through the per-pixel path. | expected: build fails, no field `blocking_polls` on `Reading` (E0609); not run, see BASE-FAILURE.txt |
| | twin | `oit.rs`: `ac2_…planted_oit_check_calling_wait_indefinitely_fails…` | The same frames with the base's `Oit::check` in place of the renderer's own: map a 16 B `MAP_READ` count and call `device.device.poll(wgpu::PollType::wait_indefinitely())`. The counter reads at least one blocking poll, so the check fails. | expected: build fails, same; not run |
| `#4576.4d661536` | AC3: `View::wait_free()` wakes via Condvar with 0 sleep-poll iterations and 0 heap allocations while waiting on a busy ring; a planted 50 µs sleep loop fails the wakeup-count check | `wait_free.rs`: `ac3_…wait_free_on_a_busy_ring_wakes_by_its_condvar_once…` | A 2-slot `View` on noop draws until both slots are ready, so none is free. Another thread calls `Ui::latch()` after 200 ms, which shows the newest slot and frees the other. The waiting thread, marked `alloc::core_thread()`, counts its allocations around `wait_free`. The wait returns `Ok` with a slot free, no earlier than the latch, after 1 or 2 wakeups by `wait_free_wakeups()`, with 0 heap allocations. A first, uncounted round warms the view, so a lock or Condvar that sets itself up on first use isn't counted. | expected: build fails, no method `wait_free_wakeups` on `View` (E0599); not run |
| | twin | `wait_free.rs`: `ac3_…planted_50_us_sleep_loop_fails_the_wakeup_count_check` | The base's loop in the test (`while !ui.states().contains(&Free) { sleep(50 µs) }`, each sleep a wakeup) on the same busy ring fails the same check at its wakeup count (thousands over 200 ms; it also allocates a `Vec` per read). | expected: build fails, same; not run |
| `#4576.a61eb112` | AC4: steady-state 3D frames execute 0 `create_buffer` calls, read through `counted::Wgpu` | `steady.rs`: `ac4_…steady_state_3d_frames_create_no_buffers_on_the_counted_device` | On the noop device, a `Renderer` draws 11 frames of a scene with a shadowed sun, a shadowed point light, a mirror floor, an opaque box, two see-through boxes drawn per pixel and a world-space label, under a look with ambient occlusion, the camera turning 1° a frame. Each frame is `draw_offscreen_texture` and `check_fragments`. Frames 3 to 10 each create 0 buffers by `Reading::buffers` (`create_buffer` and `create_buffer_init` both count there). | expected to build; whether the base's frames make buffers was not read; not run |
| | twin | `steady.rs`: `ac4_…planted_frame_making_a_uniform_buffer_each_frame_fails…` | The same frames, each also making one 256 B uniform buffer through the counted device, as the base's per-frame uniforms do, fail the check. | expected to pass (it bites); not run |

## Choices where the issue leaves one

- **How the waits are counted.** The issue's "frame-poll counter" and "`counted::Wgpu` poll counter" are read as one
  device count, `Reading::blocking_polls`, beside the counts `counted.rs` already keeps. It counts every blocking poll,
  not only `wait_indefinitely()`, because the base's `Oit::check` blocks through `wait::poll`'s bounded
  `PollType::Wait`, which drains the queue the same way. A non-blocking `PollType::Poll` is what the issue's 3-slot
  readback ring uses, and it doesn't count.
- **What a live frame is on noop.** The live loop (`session3::draw_on`) skips `check_fragments` on the noop backend,
  so a test through it would pass at the base. The tests drive the renderer as that loop does on a GPU: draw the
  frame, then read the fragment count with `check_fragments`. The count covers the whole frame, drawing included,
  since the criterion says "per frame".
- **Which scene draws OIT items.** Two overlapping boxes with a blended material and `resolve: per_pixel`, the
  item-level switch `scene.rs` reads; `compiled_names()` holding `scene3d.resolve` shows they went per pixel.
- **How a planted program is supplied.** As in suite 4427, each twin is the base's program written in the test file
  and judged by the same check function as the real one: the base's `Oit::check` map and wait, the base's
  `wait_free` sleep loop, and a per-frame uniform buffer. A planted file swapped into the crate would have to compile
  against the implementer's new `Oit`, so it could fail for the wrong reason.
- **The wakeup count.** `View::wait_free_wakeups()`, named above. One Condvar signal by the latch wakes the waiter
  once; a wait that reads the ring once more after waking may count 2. A sleep loop of any period under 100 ms
  counts more than 2 over the 200 ms wait.
- **"While waiting" for allocations** is the whole `wait_free` call on the waiting thread, after one warm-up wait.
  The latch thread's allocations aren't counted, being on another thread.
- **Steady state** is a frame after the first 3 (the issue's ring is triple-buffered, so it can fill in 3 frames),
  with the scene's content fixed and the camera moving, as a live 3D view's frames are once warm. A still view
  repaints nothing at all after #3516, so a moving camera is what keeps frames coming.
- **The 1.5x p50 throughput** at 120 Hz on the reference Mac has no test here. It needs a Metal frame-time reading of
  a real OIT scene before and after, which is the `xctrace` Metal System Trace comparison the issue's proof line
  asks the implementer to post. It is judged as a timing criterion under AGENTS.md (Delivery): one reading each way,
  p50 of frame throughput after over before at least 1.5, recorded with the machine's load. A reading taken under
  load that misses is `INCONCLUSIVE`, leaves the box unticked and makes the PR `Part of #4576`; any reading outside
  a `node --test` or cargo test run must not use `scripts/throttle.mjs`'s real table as its window.

## Not tested

- The model's bounds and its trace (`spinWaitPollsPerSec`, the drain step): only that the three invariants are
  checked and hold, and that each planted cfg breaks its own one.
- That the OIT readback still reads the fragment count a frame or two late: on noop the count is always 0, so no test
  here can tell a ring that reads from one that never reads. #424's suites keep that behavior.
- The issue's per-file call sites one by one: the steady-state test reads the device's count over one scene drawn
  by the renderer alone, with no post module. Which of the listed files' passes that scene reaches was not read.
- None of the three Rust files ran at the base: the build didn't finish within the hour under the machine's load
  (BASE-FAILURE.txt). They were also never built against any implementation, so a typo-level compile error in them
  is possible; the first implementer run shows it.
