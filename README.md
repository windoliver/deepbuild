# Visual check of the #896 present-scan fix (run i896u, 2026-12-04, Mac18,1)

`main/` is plain main 64dbbd524, `head/` is a9b7ed31b (branch claude/issue-896-present-scan). Same documents, same 480 x 360 panel.

- `board-rev1.png`, `board-rev2.png`, `scene-6s.png`: the real deep-app window (`--canvas`), as in evidence/4717-shots.
- `formula-half-hub-snapshot.png`, `formula-whole-hub-snapshot.png`: the #505 formula with its write-on at 0.5 and at 1, as the hub's own snapshot (`deep show --snap --include pixels`). The hub presents this document to the app with no picture on both sides, so the app window is blank for it on main and on head alike.
- `patch-replies.txt`: the hub core's replies to 40 one-item patches.
- `sha256.txt`: every file above; the two sides' lists are equal.
