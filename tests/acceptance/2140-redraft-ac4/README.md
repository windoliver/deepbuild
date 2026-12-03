# Acceptance tests for #2140 AC4: the live view opens a video only by a name that is a hash

Written blind, from issue #2140 (its fourth criterion, `#2140.ee6595b6`, and that criterion's "What goes wrong
today" paragraph), the design sections it links (`node scripts/design-section.mjs --issue 2140`) and base commit
`ebd6c3edf`, by a job that never saw an implementation. The implementing agent doesn't edit these files (AGENTS.md,
Proof).

## The surface under test

`deep-canvas-render session` with a `store`: one step presents one frame at t = 0 of a 640 × 360 board whose one
item, `rec`, is an `image@1` with `frames` in a 320 × 240 box. The movie is #499's 60-frame 30 fps H.264 MP4
(`cfr30` in `tests/acceptance/499/video/helpers.ts`), made by ffmpeg in a temp folder, outside the store, and copied
into the store under its SHA-256.

Which processes the run started is read from the processes themselves: `starts.c`, built by the suite with `clang`
into a library put in the run through `DYLD_INSERT_LIBRARIES`, writes one JSON line (pid, parent pid, argv) for every
process it loads into to the file `DEEP_2140_STARTS` names. The render process and every child it starts inherit both
variables. A `decode-worker-live` child is a line whose parent is the `session` process and whose argv[1] is
`decode-worker-live`. Nothing about timing is read: the log is complete once the run has exited, since the live view
reads a worker's header before it uses the worker, and the constructor writes its line before the worker's `main`.

## Tests (`hash-names.test.ts`)

1. **an image item naming an absolute path to a real movie is refused at its asset and starts no decode-worker-live
   child.** The item's `asset` is the movie's absolute path. First the same movie named by its hash must show the
   recorder logging a worker (otherwise BLOCKED: the run would say nothing). Then the path run must log no
   `decode-worker-live` child and answer `ok: false` at `items/rec/params/asset`. Fails on the base, which starts a
   worker on the file before the frame build refuses the name. Also fails on a program that opens the path and
   answers anything but a refusal of the asset.
2. **the same movie named by its hash in the store plays and starts one decode-worker-live child on the store's
   file.** The right program still plays a video: `ok: true`, one worker, its file argument the store file the hash
   names. Fails on a program that stops starting workers altogether, which would pass test 1 vacuously.

Off macOS, when `clang` can't build the recorder, or when the recorder isn't loaded into the render process, the
tests fail `BLOCKED:`, never pass. Without ffmpeg (libx264) the fixture fails `BLOCKED:` (#499's `ffmpegTools`).

## Running

```
DEEP_BIN_DIR="$PWD/target/debug" NO_COLOR=1 npx vitest run --root tests/acceptance/2140-redraft-ac4
```

Without `DEEP_BIN_DIR` the file builds `deep-canvas-render` with `cargo build --locked` first (#3467's `useBinary`).
