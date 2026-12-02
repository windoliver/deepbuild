# #2140 evidence: the live view plays a video only from bytes that hash to its name

Recorded on Dec 2, 2026 on a Mac17,10 (M5 Max, macOS 27.2), shared with other sessions; `clip.json` holds the load and
both binaries' sha256. Two debug builds of `deep-canvas-render`: main at `628e1ffef` and this change. No test reads a
file in this folder.

`hash-named-and-mismatched.mp4` (3 s at 10 fps) and `at-1.5s.png`, its frame at 1.5 s. Each panel is the binary's own
`render` of a 320 × 240 board holding one video item, at each 1/10 s; a refused frame is drawn as its refusal.

- Top row: a movie named by its hash. Both builds play it, frame for frame the same.
- Bottom row: a store file named by a hash whose bytes are another movie. Main plays the other movie; this change
  refuses it `asset_mismatch` at `items/v/params/asset: <hash>`, as an image is refused, and starts no worker.

Run from the checkout's root: `node docs/evidence/2140/video.mjs <change bin dir> <base bin dir> docs/evidence/2140`.
