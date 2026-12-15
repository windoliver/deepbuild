# #4936 evidence

## The cause

`deep-gpu run` crashed while it exited because of a teardown race inside gpui's Metal renderer, which `deep-gpu` linked through its headless GPUI window until PR #4941.

- On the main thread, `main` drops `deep_gpu::App`. That drops the `HeadlessAppContext`, and `App::shutdown` drains the windows. The test window's `MetalHeadlessRenderer` then drops its `MetalRenderer`, and the renderer's `CVMetalTextureCache` is finalized, along with the CoreVideo textures it still holds.
- At the same moment, on Metal's completion queue (`com.Metal.CompletionQueueDispatch`), the handler that `gpui_apple::metal_renderer::Completions::new` adds to a command buffer runs for a buffer that was still in flight. It releases the last reference to a `CVMetalTexture` from that cache. `CVMetalTexture::finalize` hands its backing back to the cache it came from (`CVMetalTextureCache::bufferBackingNotInUse` → `CFArrayAppendValue`), but that cache is half freed. The result is `EXC_BAD_ACCESS` at address 0, SIGSEGV.

Nothing waits for the renderer's in-flight command buffers before the cache is dropped. Whether one is still in flight at exit depends on timing. That is why the issue's direct runs exited 0 while the vitest runs crashed, and why load makes the crash more likely. Losing the device does not cause the crash. The device-loss scenario is just the long one that ends with the GPU still busy.

`crash-stacks.txt` holds both threads from four macOS crash reports, with the Rust frames named. The two from Dec 6 are the issue's own vitest runs. The two from Dec 7 are this check's runs of the pre-fix tree. All four have the same two stacks.

## The fix

PR #4941 (#4382, merge `974eb6fc0`) replaced gpui with deep-shell, and gpui left `Cargo.lock`. deep-shell has no `CVMetalTextureCache`. Its one completion callback is wgpu's `on_submitted_work_done`, and it holds no CoreVideo object. Checked with `nm` on the two `deep-gpu` debug binaries built for this check:

| build | `gpui_apple::metal_renderer` symbols | `_CVMetalTextureCacheCreate` |
|---|---|---|
| pre-fix, `552df8a88` (first parent of `974eb6fc0`) | 162 | 2 |
| main, `d80cb4477` | 0 | 0 |

## The test that fails on the crash

`tests/acceptance/377/device-loss.test.ts`, unchanged; the suite is identical at both commits. Each run was `node node_modules/vitest/vitest.mjs run --root tests/acceptance/377 device-loss.test.ts --no-file-parallelism`, through `scripts/throttle.mjs test`, on an Apple silicon Mac:

| tree | runs | SIGSEGV | passed | load (1 min) |
|---|---|---|---|---|
| pre-fix `552df8a88` | 6 | 2 (runs 4 and 5 of the 6) | 4 | 21–36 |
| main `d80cb4477` | 1 | 0 | 1 | ~36 |

The two pre-fix failures read `deep-gpu run exited 0 (SIGSEGV)`, which is the issue's message, and each wrote a crash report with the stacks above. A second set of 5 runs on main was `INCONCLUSIVE`: no test grant came within 30 minutes, twice, and the hour for testing ran out. With the race's code gone from main's binary, the one pass rests on the table above, not on run count.

This branch was then merged with main at `1f9f06af0`. That main adds PR #5074, which joins deep-shell's completions thread when its renderer drops (a different exit race, in deep-shell). The test was not run again at `1f9f06af0`.
