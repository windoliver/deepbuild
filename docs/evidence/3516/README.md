# #3516 evidence

The real app's window on a 120 Hz display, at load 39. It shows `tests/acceptance/3516/fixtures/hold-10s.json`: a red box held at the left until 10 s, then at the right. The hub presented it, and #1485's `deep-app --canvas` ran it with `draws: "on_ask"` for 13 s. The window draws only when something in it asks.

There are two builds of `deep-app`, both from this branch with `canvas-fixture`. The before build has one line of `scene_view.rs` swapped for main's view rule: it asks for a window frame at every refresh while the last frame has a `valid_until`. The after build is this PR.

| | Before (main's rule) | After (this PR) |
|---|---|---|
| Window frames over the hold, from the first 3D frame to 10 s on the view's clock | **1,128** (first frame at 550 ms; about one a refresh) | **0** (first frame at 217 ms) |
| Window frames in the whole 13 s run | 1,188 | 27 |
| The change on screen, after 10 s on the view's clock | 11.9 ms | 8.9 ms |

- **`hold-before-after.mp4`, `hold-before-after.png`:** the run at real speed, side by side. Each side shows the window picture that was on screen at that moment, and under it, outside the app frame, every window frame the window drew as one tick, with the running count. The pictures are each build's own window, read back from its drawable whenever a new 3D frame reached the screen. The counts and ticks are the run's own report (`frames`). Ticks before the first dark line are frames drawn while the first 3D frame is drawing; that part is the same on main.
- **`before-first-frame.png`, `after-first-frame.png`, `before-change.png`, `after-change.png`:** the window when its first 3D frame and the change reached the screen. The two builds' captures are byte for byte the same: the change alters when the window draws, not what it draws.
- **`report-before.json`, `report-after.json`:** the runs' reports, with temp folders written as `<tmp>`.
- **`record.test.ts.txt`, `compose.swift`:** the script that presented the document and ran both builds, and the one that drew the composite.

Lateness at the change is bounded by the next refresh after 10 s plus timer jitter: a frame drawn before 10 s would count as a draw over the hold. Readings across runs at load 25 to 39 were 3.4, 3.9, 7.9, 7.9, 7.9, 8.9 and 9.1 ms against a refresh of 8.33 ms.
