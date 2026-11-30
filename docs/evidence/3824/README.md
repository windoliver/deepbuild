# Evidence for #3824: the real app's window, before and after

Recorded on the Mac (18 cores, a 1736 × 1133 screen at 2×) on 2026-11-30, at a one-minute load of 72 to 79.

## The scene

#1454's fourth criterion's scene, unchanged: a scripted Claude Code session calls `deep_show` through its own
`deep mcp` with #806's six-item figure while the real app (`crates/deep-app`) runs at the reference window, 1512 × 982
points at 2×. The window is read from outside, as `tests/acceptance/1454` reads it: the window server's own pixels of
the app's window, by `screencapture`. The session's row is pressed by its ID, `ed760747`, since the row's name on main
is `↻ draw the release figure · ed760747 · working · …` and #1454's `Session ed760747` finds no row.

- **Before:** main at `bdb0311c0`, the hub and `deep-show` built from it.
- **After:** PR #3879's head, `e63672ee9`, the hub and `deep-show` of the change.
- The app's binary is the same in both: the change touches no file of the app.

## Files

| File | What it is |
|---|---|
| `before.png`, `after.png` | the app's window, 3024 × 1964, once the figure is in it |
| `before-after.png` | the two side by side at half size, each with its caption under it, and what differs |
| `arriving-after.gif`, `arriving-after.mp4` | the window on the PR's head while the figure arrives: six captures, then the still |
| `arriving-before.gif` | the same on main: three captures, then the still |

## What was checked

- **The call.** In both runs `deep_show` answered presented at revision 1 with the same snapshot,
  `1ae87265839843e644f01562631e111d8947e050f214e18a6cfe4f1c70345af6`.
- **The figure is in the window.** #1454's judge (`canvasFailures`: the two labels read from the pixels, and three bars
  of the snapshot's own color in 4:3:2) found no failure in either run.
- **Pixel by pixel.** 46,412 of 5,939,136 pixels differ, in two regions, both outside the canvas's frame:
  - the sidebar's two session rows (714 × 85 at 171, 266): their seconds, and a tooltip the pointer raised in the
    second run;
  - one line of the page (858 × 22 at 1634, 179): the name of each run's own folder under `<tmp>`.
- **Inside the canvas's frame** (1470 × 1100 at 1040, 320) no pixel differs: the figure, its outline and the session's
  name are the same picture.
- **The clip.** The page with no figure, the session saying done, then the figure in its frame, and it stays.

## What this doesn't show

- A canvas core that misbehaves: the real core never prints an extra line or loses an answer. That is
  `tests/acceptance/3824`, with its test cores.
- More than one session drawing, a 3D document, or another Mac.
- One line of the page names the test's own folder under `<tmp>`; nothing in the pictures is a person's.
