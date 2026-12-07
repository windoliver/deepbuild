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

Main has no window to picture after ⌘W, so there is no before picture of the reopened window. The before rows are the blind suite's base runs, in `tests/acceptance/1809/BASE-FAILURE.txt` and `tests/acceptance/1809/redraft-ac4/BASE-FAILURE.txt`.
