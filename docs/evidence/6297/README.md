# #6297 evidence: a long logic piece costs one step a frame

"Before" is `deep-show` built at `0f03ae920f`, "after" is this change. Both are debug builds, read on Dec 23 on the same Mac with other work running. Each number is one reading. The issue's own numbers come from another build and piece, so compare the two columns here, not these with those.

## The piece

`tests/acceptance/6297/traffic.ts`: road traffic of 176 rows read from 12 logic arrays, 10 steps a second, drawn at 1920 × 1080. `traffic.png` is its frame 4,199, at 419.9 s.

## The export

The last 31 frames of the piece as PNG against its last one alone. The CPU time of a frame is the difference over 30, one still is the wall time of the run with one frame, and the peak is the run of 31 (`cost.png`). Load 16 to 21.

| Span | | CPU time a frame | One still | Peak memory |
|---|---|---|---|---|
| 200 s | before | 0.944 s | 21.9 s | 10.68 GB |
| 200 s | after | 0.050 s | 3.3 s | 0.88 GB |
| 420 s | before | 2.317 s | 39.0 s | 17.83 GB |
| 420 s | after | 0.057 s | 7.2 s | 1.62 GB |

A frame of the 420 s piece takes 2.45 times the CPU time of the 200 s piece before, and 1.14 times after. The 31 frames are the same bytes before and after, at both spans. The piece repeats every 220 s, so its last frames at 200 s and 420 s are also the same picture, and the two spans draw the same work.

A document that writes `0.0` where another writes `0` peaks at the same 1.62 GB.

## The live panel

The time a live frame takes on the panel's thread, median of 38 frames. With a toggle, each frame also checks what the viewer has picked.

| Span | Toggle | Before | After |
|---|---|---|---|
| 200 s | no | 92.7 ms | 0.34 ms |
| 200 s | yes | 937 ms | 0.54 ms |
| 420 s | no | 246 ms | 0.48 ms |
| 420 s | yes | 1,958 ms | 0.67 ms |

## The exported web page

The same piece exported as a web page and played in headless Chrome at 1920 × 1080, from 100 s on, for 6 s of real time.

| Span | Before | After |
|---|---|---|
| 200 s | 2.3 frames a second | 60.0 frames a second |
| 420 s | not ready after 120 s, and black (`web.png`) | 60.0 frames a second |

At 200 s the page's picture at 150 s is the same before and after, byte for byte. I did not look into what holds the 420 s page back on main.

## The replaced program

Found on the way, and on main too: after a revision replaced a logic program, the panel kept drawing the old program's rows at that time and later. `program.png` shows the app's window at 5 s, right after program A (a blue grid) was replaced by program B (a red ring). `deep-show screen` drew it off screen, because the Mac was locked.

## The kit

Every document of the canvas kit draws the pixels in `tests/acceptance/6297/base-pixels.json`, which the suite's own `record.ts` read from the build at `0f03ae920f`.
