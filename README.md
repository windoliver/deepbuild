# Visual check of the #896 present-scan fix, PR 4767 (run i896u retake, 2026-12-04 19:04-19:15Z, Mac18,1)

`main/` is plain main 613e6f1d4, `head/` is ba86cd6b3 (branch claude/issue-896-present-scan). Same documents, same 480 x 360 panel.

- `board-rev1.png`, `board-rev2.png`: the real deep-app window (`--canvas`) on a 2,700-item board, before and after a one-item patch.
- `scene-6s.png`, `scene-7s.png`, `scene-8s.png`: the #2494 3D sliding-box fixture in the same window at frames 180, 210, 240.
- `formula-half-hub-snapshot.png`, `formula-whole-hub-snapshot.png`: the #505 formula with its write-on at 0.5 and at 1, as the hub's own snapshot (`deep show --snap --include pixels`). The hub presents this document to the app with no picture on both sides, so the app window is blank for it on main and on head alike.
- `patch-replies.txt`: the hub core's replies to 40 one-item patches.
- `sha256.txt`: every file above; the two sides' lists are equal.
- `v896.test.ts`, `append.ts`, `patch-replies.mjs`: what drove the run.
