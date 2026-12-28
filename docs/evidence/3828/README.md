# Evidence for #3828: a patch beside another session's render-back, in the real app

Recorded on the Mac (Mac17,10, 18 cores) on 2026-12-10, the change at a one-minute load of 11.1 to 11.5 and main at
6.8 to 6.9. The pictures and clips are on `refs/evidence/3828`; `media.json` lists each with its commit.

## The scene

#1454's fourth criterion's scene: the real app (`crates/deep-app`) at the reference window, 1512 × 982 points at 2×, a
real hub in a home of its own under `<tmp>`, and #806's two scripted sessions, `Claude Code: login fix` and `Codex:
release notes`, each with its own `deep mcp`. The window is read from outside, as `tests/acceptance/1454` reads it:
the window server's own pixels of the app's window, by `screencapture`, about nine a second.

1. Claude Code shows #806's figure on its document; its session's row, pressed by its ID `ed760747`, opens its page.
2. Codex shows a 3D scene (`tests/acceptance/671/fixtures/scene.json`) on a document of its own.
3. At t = 0 Codex asks for a render-back of its document at 7680 × 5760.
4. At t = 1.20 s, while that render-back draws, Claude Code sends a patch of its own figure that shortens the build bar.

- **Before:** main at `0d0564c426`, the hub and `deep-show` built from it.
- **After:** #5224's head, `232e8b3da3`, the hub and `deep-show` built from it with this folder's plant compiled in and
  unused.
- The app's binary is the same in both: neither touches a file of the app.

## Files

| File | What it is |
|---|---|
| `before-after.png` | both windows at t = 1.40 s, each with its run's times in a strip under it |
| `after.png`, `before.png` | the first capture in which the build bar is short, with its strip |
| `side-by-side.gif`, `side-by-side.mp4` | both runs from t = −1.5 s, in step, each capture with its strip |
| `after-clip.mp4`, `before-clip.mp4` | each run alone, every capture at its own time |

## What was checked

| | Patch sent | Patch answered | Render-back answered | First capture with the short bar |
|---|---|---|---|---|
| Main | 1.20 s | 2.79 s | 2.76 s | 3.00 s |
| This change | 1.20 s | 1.23 s | 2.39 s | 1.40 s |

- **The calls.** In both runs the figure and the 3D scene were presented at revision 1, the render-back was presented,
  and the patch was applied at revision 2.
- **On main** the patch waits behind the render-back for 1.59 s and is answered 27 ms after it; the window keeps the
  long bar through 2.89 s.
- **On the change** the patch is answered 29 ms after it is sent, 1.16 s before the render-back; the window shows the
  short bar at 1.40 s, while the render-back still draws.
- **The page is the session's.** Before the first capture, #1454's judge (`canvasFailures`: the figure's two labels
  read from the pixels and three bars of the snapshot's own color in 4:3:2) found no failure in either run.
- **Each capture's state** is read from its pixels: the three runs of the bars' color, 70 px tall, give long or short;
  more runs of that color than three are Codex's scene in front.
- **Both runs end alike:** the same figure with the short build bar, then Codex's scene.

## What this doesn't show

- Within 0.4 s of the patched figure being drawn, Codex's 3D layer, on the same panel, draws in front of it and its
  outline names `Codex: release notes`. That is the panel's composition of both sessions' layers, the same on main
  and on the change.
- Two patches of different documents at once: the canvas core still plays patches one at a time on its line.
- A canvas core whose render-back fails, more than two sessions, or another Mac.
- One line of the page names each run's own folder under `<tmp>`; nothing in the pictures is a person's.
