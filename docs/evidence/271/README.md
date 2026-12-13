# #271: nav.graph@2 on macOS arm64 and Linux x86_64

The blind suite's AC8 test reads a `deep job export` made on Linux x86_64, named by `DEEP_271_X64_LINUX_EXPORT`. One was made on Dec 7, 2026 by a real Linux x86_64 hub, and AC8 passes against it (1/1).

The hub is #183's (`docs/evidence/183/README.md`), run by `docs/evidence/183/linux-hub.sh 271`:
- a `colima` VM made with `--arch x86_64` (kernel 6.8);
- the `deep183-linux-hub:bwrap` image, with this checkout's built `packages/` and `crates/` mounted over it;
- `deep-supervisor`, `deep-hook` and `deep-evidence` cross-built for `x86_64-unknown-linux-gnu` from this checkout's sources.

It installs `packages/jobs/asset-tools`, runs the three jobs the suite writes to `$TMPDIR/deep-271-proof/` through `deep_job {op: run}`, and exports them. The export's `jobs.json` says `x64-linux`.

| Job | Linux x86_64 and macOS arm64 (Node v26.14.0) |
| --- | --- |
| three-blocks | `0f53d6eeac3f84c4749ce47652b0cda6eefe3f556b6843a201e07a5edc96e1d4` |
| slab | `4dd04f240e5032d9bdafe3fcbe702fe5c6e491e535d8d48b5ba16567348e09a5` |
| wall | `349742a23237ff1c3add723ccc60a0cc7070b63ee591725491fee0d58c5058e9` |

## Pictures and video

`pictures/` holds views drawn from real outputs: the navigate job's graph bytes and the `deep-physics` nav.reach replies for the blind suite's scenes. No app surface draws a nav graph, so these are drawings of the job's output, not app screens. The three-blocks, slab and wall graphs drawn here have the sha256 values in the table above.

| File | Shows |
| --- | --- |
| `ac01-blocks.png` | jump links up and drop links down the 1.0 m block (76 each), only drops off the 1.5 m block (76), none at the 4.0 m block; no non-walk link runs both ways |
| `ac02-slab.png` | 32 drops off the ledge, none landing under the slab; 68 walk links join the ledge top and the slab top |
| `ac03-wall.png` | 104 wall links on the named 3 m box, none on the named 6 m box or the unnamed 3 m box |
| `ac05-reach.png` | nav.reach PASS floor → 1.0 m block by default kinds, FAIL with `[walk]`; PASS 1.5 m block → its foot, FAIL with `return: true` |
| `ac06-overlay.png` | `team.open` holds 0 for the wall link at step 300 (goal unreachable) and 1 at step 301 (reachable) |
| `ac10-gap.png` | `air_jumps: 0` writes no link across the pit (nav.reach FAIL); `air_jumps: 1` writes 200 gap links with presses 2 (PASS) |
| `route.mp4` | a capsule following the routes through those graphs, one link a hop: walk and jump onto the 1.0 m block, drop off the 1.5 m block, gap across the pit |

To redraw them, copy `pictures/scenes.ts` to `target/evidence-271/gen.test.ts` and run it, then render:

```bash
node node_modules/vitest/vitest.mjs run --root target/evidence-271
node docs/evidence/271/pictures/render.mjs target/evidence-271/scenes.json "$PWD/target/evidence-271/png"
```

## AC9 readings

Both readings were INCONCLUSIVE: the machine was loaded past the gate's half-the-cores limit. Each median was within the margin.

On Dec 7 the owner set the load gate aside for AC9, so it passes on these readings: in both, the bake's median is within the margin and nav.reach's median is lower than the base's, so it does no more work.

| Reading | Bake of 2,000 shapes without links, medians | nav.reach 10 × 10 on nav.graph@1, medians | One-minute load |
| --- | --- | --- | --- |
| first | 6389 ms against the base's 5715 ms (margin 77%) | 315 ms against 333 ms (margin 62%) | 48.8–51.8 |
| Dec 7, second | 4461 ms against 4245 ms (margin 81%) | 279 ms against 304 ms (margin 45%) | 26.7–27.9 |
