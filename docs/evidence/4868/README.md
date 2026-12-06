# #4868 evidence: a stage pick and a press now reach the warm pass

These files compare the merge base `66ea68178` with this branch on one scene, `payload.json`:
- a stages control `steps` (a, b, c) that lifts the teal ball to height 0, 1.6 or 3.2;
- a press control `go` bound to the red block's height: 0 at rest, 1 while pressed, which lifts it.

Both sides ran the same steps:
1. Their own `warm::reachable` and `warm::applied` listed the documents the live session warms first. The before side uses `warm.rs` from the merge base.
2. Each control's first change went through `applied`.
3. `deep-gpu run` drew the result with a `canonical` call: 640×360, frame 0, Metal.

| First change | Merge base | Branch |
|---|---|---|
| Warmed documents | 1 | 6 |
| None (default) | `fe62acb5…` | `fe62acb5…` |
| Stage b | `fe62acb5…` | `e9fe9c67…` |
| Stage c | `fe62acb5…` | `0146f48b…` |
| Pressed | `fe62acb5…` | `03a3cc4d…` |

On the merge base, `applied` ignored stages and press. Every first change drew the default frame, and only that one document was warmed. On the branch, each change draws its own frame, and each of those documents is in the warm set. The default frame is the same on both sides.

- `first-changes.png`: the eight frames, merge base on the top row and branch on the bottom. Labels sit in strips outside the frames.
- `first-changes.mp4`: the same frames stepped through, 8 s.
- `renders.json`: each frame's final PNG SHA-256 and the warm-set counts.
