# Acceptance tests for #271: typed navigation links, nav.graph@2 and @3, and nav.reach that follows them

Written first, blind, from issue #271, the design sections it links and the base commit 974eb6fc0, by a job that
never saw an implementation; none existed, and no other worktree, branch, pull request or stash was read. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding).

## What was read

- Issue #271: Scope, Fields, the 10 criteria (IDs by `scripts/proof-change.mjs`'s rule), Proof, Oracle.
- `node scripts/design-section.mjs --issue 271`: Navigation; Asset job: navigate; Check input: `nav.reach` (with its
  As built for #3263); Logic: data layouts.
- The oracle page `doneright/oracles/issues/271.md` (DeepBuildAI/deepbuild, branch `doneright`): no upstream test
  checks any of the 10 criteria.
- At the base, for names and shapes only: the #183 suite (`tests/acceptance/183/`: README, helpers, level, graph,
  triples, ac06, ac08, ac11, lane.json), `packages/jobs/asset-tools/{index.ts,nav/*.mjs}`,
  `crates/deep-physics-rapier/src/{main.rs,runner/nav.rs}`, `crates/deep-canvas-physics/src/nav.rs` and
  `nav/{bake,paths}.rs`, `crates/deep-canvas-sandbox/src/layouts.rs` (`NAV1_DOC`, `NAV2_DOC`, the nav twins),
  `crates/deep-canvas/src/registry/check_kinds.rs`, `crates/deep-show/src/main.rs` (`validate`), and the helpers of
  the suites `2009`, `532`, `415` and `3569`.

## Run it

```sh
npm ci
export PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 DEEP_LEASE_WAIT=90 \
  scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/271 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/271/tsconfig.json
```

The files build what they drive through the helpers they import: `deep-physics` (#2009's helper), `deep-logic` and
its WebAssembly assembler (#532's helper), and `deep-show` with `--features full` for the layout validators (#415's
helper). The navigate tool runs by Node. The folder runs alone (`lane.json`): `ac09-budget.test.ts` is timed. Every
process is the helpers' own, stopped by its own timeout; nothing leaves 127.0.0.1; no model is called.

**The merge base** is `git merge-base HEAD origin/main`. `ac04-versions.test.ts` and `ac09-budget.test.ts` run its
navigate tool from `git archive <base> packages/jobs/asset-tools/nav`, and `ac09-budget.test.ts` builds its
`deep-physics` from `git archive <base> Cargo.toml Cargo.lock rust-toolchain.toml .cargo crates vendor
packages/contracts brand packs`, each unpacked under `$TMPDIR/deep-271-base-<sha>/` with that build's own
`CARGO_TARGET_DIR` there, kept for the next run. A merge base that can't be read, unpacked or built reads
`INCONCLUSIVE`, never PASS.

**Linux x86_64 bytes** (criterion 8) are read from a `deep job export` folder made on a Linux x86_64 hub, named by
`DEEP_271_X64_LINUX_EXPORT`. Each run writes the jobs that hub must run to `$TMPDIR/deep-271-proof/`
(`<name>.params.json`, `<name>.from.json` for `three-blocks`, `slab` and `wall`: run each with `deep_job {op: run,
kind: navigate, params, inputs: [{name: from, path}]}` there, then `deep job export`). Without that folder the test
is `INCONCLUSIVE`, never PASS.

## The surface under test

The issue and the design name the job's `links` (`jump.rise`, `drop.fall`, `wall.on`, `wall.rise`, `wall.reach`,
`span`, `jump.arc {speed, height, air_jumps}`), nav.graph@2's layout (`NAV2_DOC`, already in the registry), the link
kinds walk, jump, drop, wall and gap with a wall link's box and face and a gap link's `presses`, and nav.reach's
`kinds`, `link_overlay`, `at` and `return`. **Where they leave a name or shape open, this job chose the one below;
the implementer builds to it**, or a dispute goes to a blind redraft.

1. **The tool** is #183's: the one `navigate` tool `packages/jobs/asset-tools/index.ts` registers, run as
   `node <asset-tools>/<dir>/<entry>` with stdin `{"params", "inputs": {"from": base64}}` and stdout
   `{"outputs": {"graph": base64, …}}` or `{"refused": "<text>"}`. `links` is a param beside #183's, shaped as the
   Fields say: `{jump?: {rise, arc?: {speed, height, air_jumps}}, drop?: {fall}, wall?: {on: [body ID], rise:
   [min, max], reach?}, span?}`. A shape named in `wall.on` that isn't a box is refused this way (`refused` names its
   ID); "refused at check" is read as the job's refusal of its params against the world.
2. **The planted bakers.** The navigate tool reads `DEEP_271_PLANT` (as it reads `DEEP_183_PLANT`; this suite clears
   both before each run):

   | Plant | Criterion | The wrong program |
   |---|---|---|
   | `drop_both_ways` | 1 | writes each drop link both ways (the second goes up between the same two nodes) |
   | `skip_landing_clearance` | 2 | leaves out the test of the landing cell's column, from its floor up to the higher floor plus the capsule's height |
   | `wall_face_of_top` | 3 | names the face of the top it reached (+y, 2) on each wall link instead of the face it climbs |
   | `links_under_nav1` | 4 | writes nav.graph@2's bytes with the version field 1 |
   | `no_air_jump` | 10 | computes the arc's reach as if `air_jumps` were 0 |

   The planted search of criterion 5 is `deep-physics --planted nav_reach_drop_both_ways`: nav.reach's search follows
   each drop link in both directions.
3. **The grid's cells** are #183's: cell `(cell_x, cell_y)` is the square `[cell_x·cell, (cell_x+1)·cell) ×
   [cell_y·cell, (cell_y+1)·cell)` in world x and z; a node's point is its cell's centre at its floor.
4. **nav.graph@2** is `NAV2_DOC` as #415 wrote it: header 72 bytes as nav.graph@1 with version 2, `tag_count` u32 at
   72 and 32 bytes a tag name; each grid node `floor f32, cell_x i32, cell_y i32, tags u32`; each link `a u32, b u32,
   cost f32, rise f32, kind u8 (0 walk, 1 jump, 2 drop, 3 wall), face u8, reserved u16 = 0, shape u32`, 24 bytes.
   **A wall link's `shape` is the position of its box's ID in the params' `wall.on`** (the test names `['box_6',
   'box_3']`, so the 3 m box is 1); its `face` is 0 to 5 (+x, −x, +y, −y, +z, −z), 0 on any other link.
5. **nav.graph@3** is nav.graph@2's bytes with version 3, the kind 4 for a gap link, and **`presses` u8 in the first
   byte of nav.graph@2's reserved field (link offset 18)**, the last byte (19) still 0; `presses` is 0 on any link
   but a gap link. The job writes it only when a gap link is written; with `arc` and no gap link it may write @2 or
   @3, and this suite reads either.
6. **nav.reach** is #183's `deep-physics` call `reach` with three more fields: `"kinds": [kind]` (default `["walk",
   "jump", "drop"]`), `"link_overlay": "<logic>.<array>"` (an i32 a link, read from `bake` as `overlay` is) and
   `"return": bool`. Its reply is #183's: `verdict`, `failures` (a pair's names `start`, `goal`, `nearest` and, at a
   step, `step`), `result.pairs` (`start, goal, step, reachable, nearest`) and `result.crossings` (`array, step,
   segment, point, hit`). A stored path's segment that fails the link rule is a crossing naming `array`, `step` and
   `segment`. A `link_overlay` of the wrong length is refused (`ok: false` or `verdict: FAIL`) with both lengths in
   the reply. With `return`, the failure names the goal.
7. **The validators** run through `deep-show run`'s `validate {layout, path}` (#415's surface): a refusal answers
   `outcome: refused`, `code: layout_refused`, `asset`, `layout`, `offset` and `field`.

## Criteria and tests

| AC | ID | File | What it checks |
|---|---|---|---|
| 1 | `#271.e9fbf895` | `ac01-blocks.test.ts` (2) | jump up and drop down across each of the 1.0 m block's four edges, drops down only across the 1.5 m block's, no link across the 4.0 m block's, no jump or drop both ways; `drop_both_ways` fails naming the first drop link made both ways |
| 2 | `#271.55b6826b` | `ac02-slab.test.ts` (2) | no ledge drop lands under the slab, every ledge row along the other half drops to the floor, walk links join the slab's top and the ledge both ways; `skip_landing_clearance` adds a drop under the slab, named |
| 3 | `#271.dc5a473d` | `ac03-wall.test.ts` (3) | each floor node facing the 3 m box's +x face within reach has a wall link to a nearest top node, naming box 1 and face 0; none climbs the 6 m or the unnamed box; a named sphere refused naming `ball`; `wall_face_of_top` named |
| 4 | `#271.607085ac` | `ac04-versions.test.ts` (2) | without links the merge base's bytes (grid and mesh); with links nav.graph@2 of the same nodes and links, every link a walk, every tag 0; the twin (link 0's kind set to 9) refused at that byte, `links[0].kind`; `links_under_nav1` refused by nav.graph@1 at an offset inside the asset |
| 5 | `#271.8da956d6` | `ac05-reach.test.ts` (3) | floor to the 1.0 m block passes by default, fails with `[walk]` naming start, goal and a nearest node; the 1.5 m block's top to its foot passes, fails with `return`; `nav_reach_drop_both_ways` passes the `return` case the real one fails |
| 6 | `#271.9bd8b960` | `ac06-wall-overlay.test.ts` (4) | default `at`: the box's goal fails at step 300 and passes at 301; the stored climb's crossing names `team.climb`, 300 and segment 1, none from 301; a short `link_overlay` refused naming both lengths; no `link_overlay` named: unreachable at 300, 301 and 302 |
| 7 | `#271.5bd7882f` | `ac07-paths.test.ts` (1) | down the drop link passes; up between the same nodes fails at segment 0; across the 3 m gap between the blocks' tops fails at segment 1; every point on the graph |
| 8 | `#271.a3b1ce6d` | `ac08-triples.test.ts` (1) | the tool's claim names both triples; the three levels' nav.graph@2 the same bytes twice here and in the Linux x86_64 export, else INCONCLUSIVE |
| 9 | `#271.4fbb9f85` | `ac09-budget.test.ts` (2) | with links present: the 2,000-shape bake without links, five runs each, ours against the merge base's tool; nav.reach over 10 × 10 pairs on its nav.graph@1, five runs each, against the merge base's deep-physics |
| 10 | `#271.9d3b54ce` | `ac10-gap.test.ts` (2) | `air_jumps: 0`: no link across the pit; `air_jumps: 1`: nav.graph@3, gap links each way, all `presses` 2, nav.reach crosses with `kinds` holding gap; `no_air_jump`: no link across, nav.reach fails naming the goal |

## The fixtures (`level.ts`)

Metres, y up, every level baked as a grid at 0.25 m for a capsule of radius 0.38 m and height 1.45 m, climb 0.35 m,
with `links: {jump: {rise: 1.25}, drop: {fall: 3.4}}`. **Three blocks:** a 15 × 8 m floor; blocks 2.5 × 4 m at x 2,
6.25 and 11 (z 2–6), 1.0, 1.5 and 4.0 m tall, so the 1.0 m and 1.5 m blocks' nearest top nodes are 3 m apart (x
3.875 and 6.875) across the floor between them. **The slab:** a 10 × 8 m floor, a ledge 2 m tall over x 0–4 (its face
at x 4, 8 m long), a slab 0.1 m thick at 1.7–1.8 m over x 4–6, z 0–4. **The walls:** a 20 × 8 m floor; boxes 2.5 ×
4 m of 3 m (`box_3`, x 2–4.5), 6 m (`box_6`, x 8–10.5) and 3 m (`box_3_unnamed`, x 14–16.5); `wall.on: ['box_6',
'box_3']`, `wall.rise: [1.3, 5.5]`, the default reach; the sphere twin names `ball`, a 1 m sphere. **The step:** a
12 × 12 m floor with its half x 6–12 raised 0.3 m. **The pit:** floors x 0–6 and 9.5–15.5 at height 0, the pit's
floor 4 m down between, `arc: {speed: 3, height: 1}`, the world's gravity 9.81 m/s².

## Gates

A missing tool, a reply without a field read, a refusal: a failed test naming it. The Linux x86_64 bytes absent, or
the merge base unreadable or unbuilt: `INCONCLUSIVE:` thrown, never PASS. Timings print every reading with the load;
off a fit reference Mac (#3569's `environmentProblem`) the test is skipped reading `INCONCLUSIVE`; on one, the median
of our five runs must be within the merge base's median times one plus the larger of 5% and either side's spread.

## Deviations, disclosed

- **"Within reach"** of a wall face is read with half a cell of slack each way: a floor node whose centre is within
  `wall.reach − cell/2` of the face must have a wall link; one within `wall.reach + cell/2` may.
- **"Its malformed twin"** (criterion 4) is read as the step level's own nav.graph@2 with link 0's kind set past gap
  (9), refused at that byte. The registry's twins of nav.graph@2 are #415's suite's.
- **"Every one in one direction"** (criterion 1) is read as: no jump or drop link whose reverse is a link of the same
  kind, every drop link falling and every jump link rising. A jump up and a drop down between the same two nodes are
  two links, each one way.
- **Gap links' one-way rule** isn't judged apart: across the symmetric pit both directions are gap links, each its own.
- **Criterion 9's precondition.** Each budget test first bakes the three-block level with `links` and needs
  nav.graph@2, so the budget is judged against the change it measures; at the base it fails there.
- **Scope lines that no criterion names** (deep_kinds' listing, the nav.graph@3 registry entry and twin, a graph
  baked without `arc` staying nav.graph@2 byte for byte) aren't tested here.
