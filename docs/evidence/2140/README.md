# #2140 evidence

Recorded on Dec 2, 2026 on a Mac17,10 (M5 Max, macOS 27.2), shared with other sessions. Two debug builds: main at the
PR's merge base `f85c5966e` and this change. `clip.json` and `encode.json` hold the load, both binaries' sha256 and
every number below. No test reads a file in this folder.

## The live view plays a video only from a hash whose bytes match (AC4 and the hash check)

`hash-named-and-mismatched.mp4` (3 s at 10 fps) and `at-1.5s.png`, its frame at 1.5 s, from
`video.mjs`. Each panel is the binary's own `render` of a 320 × 240 board holding one video item at each 1/10 s; a
refused frame is drawn as its refusal. The caption under each panel gives the answer and the `decode-worker-live`
starts that a `deep-canvas-render session` of the same board made, read through the start recorder of
`tests/acceptance/2140-redraft-ac4/starts.c`.

- Named by its hash: both builds play it, frame for frame the same, with one worker.
- Named by a hash whose bytes are another movie: main plays the other movie; this change refuses it `asset_mismatch`
  at `items/v/params/asset: <hash>` and starts no worker.
- Named by its absolute path, outside the store: both refuse `bad_asset`, but main first starts a worker on the
  file; this change starts none.

## The encode job reads one raw frame at a time (AC3)

`encode-300-frames-1080p.mp4` (10 s at 30 fps) and `encode-at-5s.png`, from `encode.mjs`: one `deep-show encode-tool`
job of 300 1080p I420 frames (933 MB) on each build, under `/usr/bin/time -l`, the two coded files side by side.
Main peaks at about 1,048 MB; this change at about 114 MB. Both code all 300 frames on the hardware H.264 encoder,
each 49.18 dB PSNR to the source frames, worked out over every byte of the decoded file.

## The launch race of the original AC4 harness

`launch-race.mjs` starts a fresh copy of a binary and renames it as it loads: see
`tests/acceptance/2140-redraft-ac4/REDRAFT.md`.

Run from the checkout's root, `<base name>` the label for the base side:

```sh
node docs/evidence/2140/video.mjs <change bin dir> <base bin dir> docs/evidence/2140 <base name>
node docs/evidence/2140/encode.mjs <change bin dir> <base bin dir> docs/evidence/2140 <base name>
```
