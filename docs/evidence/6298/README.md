# #6298 evidence: a page's step and the memory its program declares

The street traffic of #1269 (176 vehicle slots, 10 steps a second, 200 s) with instanced cars, exported by `deep-show` as a web page twice: once with a program that declares 256 pages (16 MiB), once with 10 (640 KiB). Headless Chrome opens each page and sets the player's `currentTime`. "Before" is the same exported page with main's player and its `element.js` at `fa2746682c` in it; "after" is this change's player, built on that commit.

Both were read within 20 minutes on one machine (18 cores). Each row names its load.

| | Before, 16 MiB | Before, 640 KiB | After, 16 MiB | After, 640 KiB |
|---|---|---|---|---|
| Seek from 0:06 to 0:20 | 5.40 s | 0.22 s | 0.20 s | 0.19 s |
| Seek from the start to 2:55 | 66.6 s | 2.38 s | 2.36 s | 2.34 s |
| Playing from 0:00, frames a second | 40 | 60 | 60 | 60 |
| Playing on after the seek to 0:20, frames a second | 41 | 60 | 60 | 60 |
| Opening the page, until `ready` | 8.0 s | 2.3 s | 6.0 s | 2.0 s |
| Load before and after | 8, 9 | 8, 8 | 14, 15 | 13, 14 |

- The issue read 86 s and 7.8 s for the seeks, 6 frames a second for playing and one frame in 16 s for playing on. This machine was quieter, so the old player does better here.
- All four pages end at 2:55 on step 1750 with the same step hash, `8baf8e0ad517080a`, and 60 vehicles, and draw the same picture byte for byte.
- `seek-before-after.mp4`: the 16 MiB page, sought from 0:00 to 2:55. Before, it lands after 66.3 s; after, 2.3 s. The two recordings lie side by side on one clock, and the wait in the middle is shown 10 times faster, as the film says. The labels are outside the page.
- `play-before-after.mp4`: the 16 MiB page, Play pressed at 2:30, for ten seconds in real time. An earlier recording, on main's player at `0f880034dd` and this change's first build, at load 86 to 136. Before, 19 pauses are longer than 0.1 s and the longest is 0.38 s. After, no pause is longer than 0.033 s.
- `page-at-2-55.png`: the 16 MiB page after the seek to 2:55.
- Opening the page still takes longer with 16 MiB. The player hashes the whole memory at each checkpoint, and `probe()` reports those hashes.

`tests/acceptance/6298` times a smaller program: 0.27 s with 16 MiB and 0.27 s with 640 KiB, best of three each, 1.02 times (load 16). On the player before the fix the same pages take 78.5 s and 0.51 s, 153 times.

## Play after a seek

Play asked for a first frame 5 to 73 ms before the time the page held. When that crossed a step, the page ran every step again from 0:00, because a 16 MiB state leaves the checkpoint ring room for two: 340 to 380 ms with this change's copying, 6.6 s before it. `tests/play-keeps-time.test.ts` presses Play after seeks to 20, 41, 63, 87 and 120 s. Without the fix it fails:

```
Play at 20 s: expected 19.927299999952318 to be greater than or equal to 20
```

With it, three recorded plays after a seek to 0:20 show no pause.

One run on an earlier build drew 2 frames in 9.4 s after a seek. No later run did, and its cause isn't known.
