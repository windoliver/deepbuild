# PR 4717 visual check (run i896v, 2026-12-04, Mac18,1, real deep-app window)

`main/` is plain main 64dbbd524, `head/` is PR head ebc3b1235. Same documents, same 480 x 360 panel, same capture times.
Real hub, `deep show`, then `deep-app --canvas` (canvas-fixture build) handed what the hub presented.

- `board-rev1.png`, `board-rev2.png`: a 2,700-item board, then the same board with one item moved, enlarged and repainted.
- `scene-6s.png`: the #2494 3D sliding-box fixture 6 s in.
- `all-captures-sha256.txt`: every capture of the run (13 board, 6 scene) by SHA-256.
- `patch-replies.txt`: the hub core's replies to 40 one-item patches on a 2,700-item board (`deep-show run`, no window).
- `v896.test.ts`, `append.ts`, `patch-replies.mjs`: what drove it (placed in the run's clone only).
