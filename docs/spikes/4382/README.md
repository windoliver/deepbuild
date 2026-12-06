# #4382: the app shell without GPUI, measured against today's app

PR 1 of #4382 adds `crates/deep-shell`. The crate draws the app's two regions on winit 0.30, the workspace's wgpu 30, taffy 0.14, deep-text and AccessKit 0.25. One region is the list of 1,000 session rows; the other is the page with the question card and the box. The issue says this spike comes before gpui-kit is retired, and that the two Decided rows (the app's toolkit, the canvas's GPU layer) are reopened only if it meets the budgets. This folder records the readings. `record.json` holds every number below, and `measure.mjs` takes them.

## How it was measured

- Machine: Mac17,10 (M5 Max), on AC power, thermal state nominal. The one-minute load was 8 to 10.6 during the readings, and the screen was locked. The other reference Mac, Mac15,12 (M3), was not available, and its readings are not taken.
- Base: `17595a62f`. Today's side is `deep-app` at that commit, a clean release build with no panel loaded. The new side is the `deep-shell` release binary.
- Method: the same as `docs/spikes/337/measure.mjs`. First comes one untimed launch, then five runs. Cold start runs from spawn to the `first-frame-ms` line, with `DEEP_APP_EXIT_AFTER_FIRST_FRAME`. Idle CPU is the CPU time used over 20 s, after 5 s to settle. Memory is the RSS at the end of that window. The binary is measured after `strip`. deep-shell also prints a line for every frame it draws, which counts the frames drawn while still.
- With the screen locked, macOS gives no drawable, so every surface acquire reports the window occluded. deep-shell draws each frame into its kept frame. It shows that frame when a drawable comes back, including when the window is uncovered, so its first frame counts once it is submitted to the GPU. deep-app reports its first frame from GPUI's frame callback, which also does not wait for a drawable.

## Results

| reading | budget | deep-shell | deep-app at base |
|---|---|---|---|
| cold start, ms (5 runs) | ≤ 150 | 144, 143.4, 141.2, 140.6, 156.5 | 145.1, 156.4, 166.7, 179.7, 164 |
| idle CPU, % of a core | ≤ 0.05 | 0, 0, 0, 0, 0 | 0.15, 0.2, 0.15, 0.2, 0.15 |
| frames drawn while still | 0 | 0 in every run | not counted |
| idle RSS, MB | ≤ 40 | 83.7, 110.9, 110.9, 85.5, 110.4 | 141.7, 141.9, 141.3, 141.6, 141.8 |
| stripped binary, MB | ≤ 25 | 8.2 | 47.8 |
| clean release build | ≥ 50% faster | 7.0 min (load 7 to 8.5) | 31.1 min (load about 15) |
| `Cargo.lock` packages | < 350 with #4370, #4374, #4375 | 1,141 with deep-shell added | 1,098 |

- **Cold start.** Four of deep-shell's five runs are under 150 ms. The worst, 156.5 ms, is over, and the load was 8 to 10.6. Its median, 143.4 ms, is 21 ms under deep-app's.
- **Idle.** A still deep-shell window uses no CPU and draws no frames, since winit waits for events. A redraw happens only when a view's damage is not empty.
- **Memory misses the budget by 2 to 3 times.** deep-shell's shell, with no hub, panels or canvas, already holds 84 to 111 MB. This is the floor of a wgpu Metal device, a kept frame and the swapchain at 2× scale, plus the mapped fonts. GPUI held 51.6 MB in the #337 spike. The 40 MB budget has no reading behind it (the issue's evidence note says so), and this spike shows the toolkit does not meet it.
- **Size and build time.** Neither compares like with like yet, because deep-shell holds only the shell and not the app. They show the toolkit's own cost: 8.2 MB stripped, and 7 min to build from clean under a lighter load than the base build had.
- **Lock.** Adding deep-shell adds 43 packages. Retiring gpui-kit removes far more, but this PR retires nothing.

## What the spike shows about criteria the issue states as fact

- **objc2 0.5 stays.** winit 0.30.13 (latest stable) and accesskit_macos 0.27.2 (latest) both depend on objc2 0.5. Only winit 0.31.0-beta.4 is on objc2 0.6, and no AccessKit adapter for it exists. The issue's "upstream latest on objc2 0.6" is not true today, so criterion 1's "no objc2@0.5" can't be met on upstream crates.
- **AXIndex and live politeness are our patches, not upstream's.** accesskit_macos 0.27.2 does not expose a row's `AXIndex` (#1477) or a live region's politeness (#3232). Both are DeepBuild patches in `vendor/accesskit_macos`. Removing that fork, as criterion 1 asks, loses them. Criterion 4 needs them. deep-shell sets each row's row index, position and set size, and its stable id as the AccessKit author id. Whether VoiceOver reads "row n of m" through upstream's adapter was not checked, since the screen was locked.
- **Hover repaints two rows.** `crates/deep-shell/tests/shell.rs` moves the pointer down every visible row of a 1,000-row list. Each step repaints exactly the row left and the row entered, with damage only in those rows, and no step after the first redraws the whole window. A planted shell that damages the window on every hover fails that test. This is checked on the shell's model, not through the replica, which still runs on GPUI.
- **Bands.** Only deep-shell can make a layer in the card band. A panel or overlay laid over the card neither paints above it nor takes its input (`shell.rs`, with a planted twin that puts the card in the panel band).

## Not done here

Rewiring `deep-app` (83 files on GPUI), `deep-replica` and `deep-show` onto deep-shell, retiring the forks, and the Linux and Windows renders. Also not done: the Mac15,12 readings, a VoiceOver check, and a screenshot of the window, which the locked screen prevented.
