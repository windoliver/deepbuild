# #183: the navigate job's graphs on macOS arm64 and Linux x86_64

The blind suite's AC6 and AC9 triple tests read a `deep job export` made on Linux x86_64, named by `DEEP_183_X64_LINUX_EXPORT`. One was made on Dec 5, 2026 by a real Linux x86_64 hub, and AC6 and AC9 pass against it (3/3).

The hub ran with Linux binaries built for this tree's sources, so the sandbox ran in full:
- A `colima` VM made with `--arch x86_64`, so the kernel is x86_64: 6.8, Landlock ABI 4. Under the arm64 VM's qemu-user emulation, Landlock reads 0 and the sandbox refuses to run.
- In it, the Dec 1 `deepbuild-headless` image with Debian's `bubblewrap` added.
- This checkout's built `packages/` and `crates/` mounted over the image's.
- `deep-supervisor` (the sandbox's helper), `deep-hook` and `deep-evidence` cross-built for `x86_64-unknown-linux-gnu`, offline from the headless builder's cargo cache.

`linux-hub.sh` starts that container, and `linux-hub.mjs` drives it:
1. starts `deep hub run`;
2. runs `deep install packages/jobs/asset-tools`;
3. runs each job the suite writes to `$TMPDIR/deep-<issue>-proof/` through `deep_job {op: run}` (`linux-hub.sh 271` runs #271's; the issue defaults to 183);
4. runs `deep job export`.

The export's `jobs.json` says `x64-linux`. Its three graphs have the sha256 below, the same as macOS arm64's.

`sha.sh` is the earlier, lighter check: it runs `run-navigate.mjs` alone under emulated x86_64 Node 24.22.0.

- macOS arm64: Node v26.14.0, this checkout.
- Linux x86_64: Node 24.22.0 in a `linux/amd64` container (`uname -m`: x86_64), the same `nav` folder mounted read-only, run by `sha.sh`.

| Job | macOS arm64 | Linux x86_64 |
| --- | --- | --- |
| level-grid | `4b12e48fc8d925933bb7dfd9730a3664ccebe94486fff445ee32d8fcb34cbd87` | `4b12e48fc8d925933bb7dfd9730a3664ccebe94486fff445ee32d8fcb34cbd87` |
| level-mesh | `1dad828cceb807c374332dfb5000a5b0509335c7944a389252d7186daea674aa` | `1dad828cceb807c374332dfb5000a5b0509335c7944a389252d7186daea674aa` |
| plate-faces | `4664e85a853bfe8f336582e816c8437dc99a0c1abac823220d8b8b15f42cb981` | `4664e85a853bfe8f336582e816c8437dc99a0c1abac823220d8b8b15f42cb981` |

Every graph is the same bytes on both.

## Pictures

`pictures/` holds top views drawn from real outputs: the navigate job's `nav.graph@1` bytes and the `deep-physics` nav.reach replies for the blind suite's scenes. No app surface draws a nav graph, so these are drawings of the job's output, not app screens. Each picture prints the graph's sha and the reply it shows; the level's graph is `4b12e48f…`, the level-grid sha in the table above.

| Picture | Shows |
| --- | --- |
| `ac01-level.png` | the level's grid graph (shade = floor height); nav.reach PASS for all three goals |
| `ac01-walled.png` | the gate's corridor plugged; FAIL naming the start, the third goal and nearest node 4044 |
| `ac03-paths.png` | a logic item's three search paths; PASS, no crossings |
| `ac03-cut.png` | the planted corner cut; FAIL naming `cutter.to_goal_1`, step 0, segment 22 and the first point off the graph |
| `ac04-gap.png` | the `skip_erosion` graph through the 0.5 m gap; the capsule's sweep hits `gap_east` |
| `ac08-step599.png`, `ac08-step600.png` | the overlay `rules.blocked`: every goal reachable at step 599; at 600 the 18 gate nodes are blocked and the third goal fails |
| `ac13-classes.png` | land, all_terrain, hover and ship graphs on the 128 × 128 m plate, each with a route through its own graph; nav.reach PASS for each |

To redraw them, copy `pictures/scenes.ts` to `target/evidence-183/gen.test.ts` and run it, then render:

```bash
node node_modules/vitest/vitest.mjs run --root target/evidence-183
node docs/evidence/183/pictures/render.mjs target/evidence-183/scenes.json "$PWD/target/evidence-183/png"
```
