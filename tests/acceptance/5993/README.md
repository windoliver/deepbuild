# Acceptance tests for #5993: crash damage

Written blind from issue #5993 (its six acceptance criteria), the design sections it links and the base commit `d1986341d0`. No implementation of #5993 was read. The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- Issue #5993 and `node scripts/design-section.mjs --issue 5993`.
- At the base, for surfaces and conventions only: `crates/deep-physics-rapier/src` (the `deep-physics` runner's calls, `--planted`, a scene's world), `crates/deep-canvas-physics/src` (a world's fields, input kinds and occurrence rows), `crates/deep-play/src/{beside,worlds}.rs` and `crates/deep-logic/src/piece/checks.rs` (how a logic item reads a world's output), and the design's `plate@1`, `extrude@1` and scene marks.
- The suites whose helpers this one imports: `251/` (the fixture car; through it `522/` and `2009/`), `523/` (occurrence rows and joint readings), `939/wat.ts` (the logic program), `184/` (`deep-drive`), `2012/` (`matchFailures`), `284/`, `1921/` and `428/` (`view3d` and its look), and `944/` for its conventions.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target \
  node scripts/throttle.mjs test --wait 20 -- npx vitest run --root tests/acceptance/5993 --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
npx tsc -p tests/acceptance/5993/tsconfig.json
```

`lane.json` runs the suite alone, every file slow. AC2's logic test needs `deep-drive` built (`target/debug/deep-drive`) and macOS.

AC5's Spark half: the test writes two JSON lines to `<tmp>/deep-5993-proof/crash.verify.jsonl`. Give them to `deep-physics` on Spark (`aarch64-unknown-linux-gnu`), save its two reply lines, and name that file in `DEEP_5993_SPARK_GOLDEN_VERIFY`. With none, the test fails `INCONCLUSIVE:`.

AC6's test writes four stills to `docs/evidence/5993/` (git ignores them) and prints their SHA-256s. The call on them goes in `tests/acceptance/5993/TASTE.json`:

```json
{ "issue": 5993, "criterion": "#5993.0ef2ae41", "verdict": "looks_right", "who": "…", "when": "2026-12-24T12:00:00Z", "screenshots": { "before.png": "…", "dented.png": "…", "repaired.png": "…", "door.png": "…" } }
```

None, or one on other pictures, fails `INCONCLUSIVE:`; `looks_wrong` fails. No test judges a picture.

## Criteria, tests and twins

| Criterion | Test | Planted wrong program | What its failure names |
|---|---|---|---|
| AC1 #5993.02cafc78 | `ac1-one-hit.test.ts` | `dent_world_down` | the vertex |
| AC2 #5993.b88ec2ef | `ac2-cap.test.ts` | `dent_uncapped` | the vertex and its depth |
| AC3 #5993.4e97b1d9 | `ac3-repair.test.ts` | `repair_off_track` | the time |
| AC4 #5993.a94b81ef | `ac4-latch.test.ts` | `latch_disables_joint` | the joint |
| AC5 #5993.14fd26a3 | `ac5-same-everywhere.test.ts` | the issue names none | — |
| AC6 #5993.0ef2ae41 | `ac6-taste.test.ts` | the issue names none | — |

`deep-physics --planted <name>` runs a planted program. Each differs from the right one in one thing only:

- `dent_world_down`: each dented vertex moves by the rule's depth along the world's −Y, turned into the panel's own space, instead of along the hit's normal into the body. Which vertices move, and how far, stays the rule's.
- `dent_uncapped`: the dents add up with no `cap`, so three hits at 10 m/s leave the vertex at the hit point 0.21 m deep. The `dent` reading is uncapped too.
- `repair_off_track`: the repair is kept in the drawing and not on the input track. A `bake`, which is playing, applies it: its offsets and its reading are 0 from the repair. A `seek` or a `restore` doesn't find it, so its offsets and its reading come from every hit since the start. The seek still finds the bake's checkpoints, and `step_hashes` stay as they are.
- `latch_disables_joint`: when the torque passes `latch.torque`, the joint is disabled from the next step instead of taking `opens`, so the panel falls free. The `give` row is still written.

## Surfaces assumed

Neither the issue, the design nor the base names these. Each is the smallest one the criteria need.

**Offsets.** A `bake`, a `seek` and a `restore` take `dents: [<step>, …]`, steps the call covers. The reply then holds

```json
"dents": { "<body>": { "<item>": [ { "step": 25, "offsets": [[0, -0.07, 0], …] } ] } }
```

- one entry a step asked for, in the call's order;
- `offsets` has one `[x, y, z]` a vertex of the item's mesh, in the mesh's own vertex order. `plate@1 {grid: [nx, ny]}` has (nx + 1)(ny + 1), row by row: vertex `j × (nx + 1) + i`, x rising with i, z rising with j;
- in metres, in the item's own object space, before its `at` and its parents: what the drawing takes as `vertex_offset`;
- the entry of step k belongs to state k, the state after k steps. A hit row of step k is in it;
- a vertex that isn't dented is `[0, 0, 0]`, `-0` counting as 0. The same step gives the same numbers from a `bake`, a `seek` and on another machine, to the last bit.

**The dent reading.** A world output `{"from": "<body>#<item>", "read": "dent"}` gives one number a state in `outputs.series.<output>`: the length in metres of the item's longest offset at that state, 0 with none. A logic item reads `<world>.<body>#<item>.dent` as one f64, declared by that output as `<world>.<body>.speed` is, and sees the value the steps before its own time left.

**A latch's state.** A reply of `bake`, `seek` and `restore` for a world with a latch holds `latches: {"<joint>": [false, …, true]}`, one boolean for each entry of `step_hashes`: whether the latch has given by that state. It is `true` from the state of the step that writes `give`.

**The rows.** `give` is `{step, kind: "give", a: "<joint>", torque}`, as `break` names its joint. `torque` is in N·m.

**The inputs.** `repair` is a kind in the world's `inputs` with its `targets`, and its track entry is `{step, kind: "repair", target: "<body>"}` with no `data`.

**The full-state hash** is a reply's `step_hashes` entry.

## Readings where the issue leaves a choice

- **The hit point's vertex.** The test first bakes the car with no `dents`, reads its first `hit` row's point in the car's frame, and seats the panel so that vertex 974 (column 24, row 19 of 50 × 40) lies on it. The vertices 10 columns away are 0.175 m off, those 21 columns away 0.3675 m. Every other vertex is held to the rule too, within the criterion's 1 mm.
- **The cap** is on the length of a vertex's summed offset, which keeps its direction.
- **How the panel is seated.** `shell` is the item that the output `{from: kart, read: pose, to: items/shell/at}` writes, and `bonnet` is its child, with its own `at`. `shell`'s written `at` is the car's pose at t = 0, so a seat worked out from the document and one worked out from state 0 agree. The panel stands upright, facing forward, so its object +Y is the car's +Z.
- **The car heads the world's +X**, turned 90° about Y, so a dent worked out in the world's frame shows as a wrong one.
- **Driven into the wall.** The car starts settled at its speed with the wall ahead. A second and a third hit follow a `launch` entry whose `from` is its start pose.
- **A repair at step 600** puts every offset at 0 in state 600, as the criterion's "from step 600" says. State 599 is still dented. Only hits of later steps count after it.
- **The body unchanged.** "The body's shapes, mass and wheel rays read the same" is read as: the same car with and without `dents`, crashed twice, has the same states, hit rows, mass, wheel poses and wheel contacts at every step.
- **"At its first step"** (AC4): the one `give` row has step 1, and `opens` holds from step 2.
- **The latch's torque** is the size of the torque that `joint_force` reads for the joint. The panel is 1 × 0.04 × 0.8 m, hinged to the world along Z at one edge.
- **AC2's reading** is held to 0.12 m at the first logic step that also sees the third `hit` row in `lab.occurrences`.
- **AC5's run**: hits at the start, after launches at 240 and 720, a repair at 600, and a 10 kg ball that drops on a second, latched panel hinged to the world (190 N·m; it carries 147 at rest) at about step 121. A checkpoint is every 60 steps.
- **AC6's car** is the fixture car with a chassis 3.7 m long and a drawn body. Its three hits and its repair are AC2's and AC3's; it is brought back to where it started for each still. `dents.items` are its bonnet and its nose panel, since the wall meets the nose. The door is a 20 kg body on a hinge at its front edge that leans outward by 12°, so that it hangs open once the latch has given; a post at the car's front corner trips it.

## What was tried at the base

BASE-FAILURE.txt holds the run. The scenes were also played without the new fields on copies of the programs main's watch had built at `8cc4bb8877` (debug `deep-physics` and `deep-drive`, release `deep-gpu`):

- the car hits the wall at step 25 at 10.0000 m/s, and at 265, 505 and 745 after launches at 240, 480 and 720; at 2.5 m/s it hits at step 97;
- the level panel with limits [0°, 0°] carries 147.15 N·m from step 1 to 600; with limits [−100°, 0°] it swings no further than −100.44°;
- the ball takes the second panel's hinge past 190 N·m first at step 121, and the post takes the drawn door's past 400 N·m first at step 32;
- the drawn scenes were drawn and looked at: the whole car is in frame, and a stand-in of the capped dent on the nose is plain to see;
- the dent judges were given offsets made from those hits: the rule's own pass; the same turned to the world's −Y and the same tripled each fail, naming vertex 974, the second 0.2100 m deep.

Those programs are older than #6318, so a logic item's read of a world's number is 0 in them. AC2's logic test saw its three hits there at logic steps 13, 133 and 253, but not a reading.
