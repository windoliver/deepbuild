# Spike #1392: how long may one GPU submission run?

macOS ends a GPU submission that runs too long. This program finds how long that is on the Mac it runs on, while a
window of its own draws on the screen. What it read is in [`docs/spikes/1392`](../../docs/spikes/1392/README.md).

```sh
node spikes/1392/record.mjs
```

It needs macOS 14 or later, Node and the Xcode command line tools, and nothing else of this repo. The Mac must be
unlocked with its display on. It takes about five minutes, and the screen can stand still for up to 32 seconds at a
time. Run it on an Apple M1 and on an Apple M3: each run writes its own chip's row of `docs/spikes/1392/record.json`,
and the second sets `limit_ms`. On any other chip it prints its reading and records nothing. `--longest <seconds>` stops
the search sooner.

- **The work** is one compute dispatch over 1,024 × 1,024 threads in groups of 8 × 8, the shape of a final's tile, each
  thread running the same loop. Its length is set by the loop's count, from the time a turn took in the one before.
- **The search** doubles from a quarter of a second until a submission fails or 32 seconds pass, halves the gap between
  the longest that survived and the shortest that failed four times, then runs the longest twice more. If one of those
  fails, it steps down by a fifth and starts them again.
- **A submission survived** when Metal reports its command buffer completed. A failed one keeps Metal's own words.
- **Every length is the GPU's own**, from the command buffer's start and end times. The wall time is beside it.
- **The window** draws at the display's rate on a queue of its own. Each reading holds how many of its frames reached
  the screen and the longest gap between two. A run whose window leaves the screen records nothing.
- **Two runs**: alone, then with a second process that keeps the GPU busy with 30 ms submissions, as another export
  would. The shorter of the two counts.
