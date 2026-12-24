# #6298 evidence: a page's step and the memory its program declares

The street traffic of #1269 (176 vehicle slots, 10 steps a second, 200 s) with instanced cars, exported by `deep-show` as a web page twice: once with a program that declares 256 pages (16 MiB), once with 10 (640 KiB). Headless Chrome opens each page and sets the player's `currentTime`. "Before" is the same exported page with main's player at `0f880034dd` in it; "after" has this change's player.

The machine was busy with other work, so each row names its load (18 cores).

| | Before, 16 MiB | Before, 640 KiB | After, 16 MiB | After, 640 KiB |
|---|---|---|---|---|
| Seek from 0:06 to 0:20 | 6.88 s | 0.27 s | 0.23 s | 0.23 s |
| Seek from the start to 2:55 | 87.0 s | 3.75 s | 3.14 s | 3.10 s |
| Playing from 0:00, frames a second | 30 | 60 | 60 | 60 |
| Playing on after the seek to 0:20, frames a second | 32 | 60 | 28 | 60 |
| Load before and after | 86, 112 | 101, 93 | 136, 114 | 104, 82 |

- The seek times before match the issue's (86 s and 7.8 s). The issue read 6 frames a second and one frame in 16 s for playing; here the old player drew 30 and 32.
- All four pages end at 2:55 on step 1750 with the same step hash, `8baf8e0ad517080a`, and 60 vehicles. The 16 MiB page draws the same picture there before and after, byte for byte.
- `play-before-after.mp4`: the 16 MiB page, Play pressed at 2:30, for ten seconds. Both sides are recordings of the page, laid side by side in real time; the labels are outside the page. Before, 19 pauses are longer than 0.1 s and the longest is 0.38 s. After, no pause is longer than 0.033 s.
- `page-at-2-55.png`: the 16 MiB page after the seek to 2:55.

`tests/acceptance/6298` times a smaller program, about 0.3 ms a step: 0.61 s with 16 MiB and 0.61 s with 640 KiB, best of three each (load 193). On the player before the fix the same pages take 120.7 s and 0.89 s.
