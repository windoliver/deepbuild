# #1809 evidence

The real app, run by `tests/acceptance/1809/redraft-ac4/shown.test.ts` on this branch: a set-up temp home whose hub holds two open asks, notifications denied, forced light and then dark. Each picture was taken after the test had read its state.

| | Before (main) | After (this PR) |
|---|---|---|
| The status item with notifications denied and two asks open | "2 asks need you" already (#1531 took the notice out of the title) | "2 asks need you" |
| A click on the count after ⌘W | the app stays windowless for 20 s (the redraft's base run) | the window opens on the first open ask |
| A Dock click after ⌘W | windowless for 20 s (the first draft's base run) | the window opens on the first open ask |
| A second launch after ⌘W | windowless for 20 s (the first draft's base run) | the window opens on the first open ask |

- **`menu-bar-item-light.png`, `menu-bar-item-dark.png`:** the app's own status item, cut at its frame. The menu bar follows the system's appearance, not the app's forced one, so the two match.
- **`window-from-item-light.png`, `window-from-item-dark.png`:** the window a press on the status item reopened after ⌘W, on the first open ask.
- **`run.json`:** the SHA-256 of the app binary that drew them.
- **`doors.mp4`:** the real app in light, filmed in one run: the count reads 2 with notifications off; ⌘W, then a click on the count, a Dock click and a second launch each reopen the window on the first open ask; with the window closed again, a new ask raises the count to 3. Each frame is the app's own status item, by its frame, and the app's own window, by its window ID, or a blank panel while it has none, with the step's caption above, outside the app's pixels. The frames come as fast as the two pictures can be taken, about two a second.
- **The list's foot line:** "Notifications are off: turn on Allow notifications for DeepBuild in System Settings" wraps whole under the rows. With main's `views.rs`, this branch's first pictures cut it at the list's edge mid-word ("…turn on Allow notifi").

Seen while filming and not this change's: the window at launch draws the ask rows with no time, and once the list has measured its width a long kind word and time leave an ask's title a clipped character or two. Both are on main; #5067 follows them.

Main has no window to picture after ⌘W, so there is no before picture of the reopened window. The before rows are the blind suite's base runs, in `tests/acceptance/1809/BASE-FAILURE.txt` and `tests/acceptance/1809/redraft-ac4/BASE-FAILURE.txt`.
