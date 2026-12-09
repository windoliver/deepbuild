# Acceptance tests for #272: node tags, static.shapes@1 and nav.reach's `level`

Written first, blind, from issue #272, the design sections it links and the base commit 8c99c18c9, by a job that
never saw an implementation; none existed, and no other worktree, branch, pull request or stash was read. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding).

## What was read

- Issue #272: Scope, Fields, the 6 criteria (IDs by `scripts/proof-change.mjs`'s rule), Proof, Oracle.
- `node scripts/design-section.mjs --issue 272`: Navigation; Asset job: navigate; Check input: `nav.reach`; Logic:
  data layouts.
- The oracle page the issue links: no upstream test checks any of the 6 criteria.
- At the base, for names and shapes only: the #271 and #183 suites (README, helpers, level, graph, triples, base,
  budget tests, lane.json), `packages/jobs/asset-tools/{index.ts,nav/*.mjs}`,
  `crates/deep-physics-rapier/src/{main.rs,runner/nav.rs}`, `crates/deep-canvas-sandbox/src/layouts.rs` (the nav
  docs and twins), and the helpers of the suites `2009`, `532`, `415` and `3569`.

## Run it

```sh
npm ci
export PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/272 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/272/tsconfig.json
```

The files build what they drive through the helpers they import: `deep-physics` (#2009's helper), `deep-logic` and
its WebAssembly assembler (#532's helper, through #183's `logicPiece`), and `deep-show` with `--features full` for
the layout validators (#415's helper). The navigate tool runs by Node. The folder runs alone (`lane.json`):
`ac06-budget.test.ts` is timed. Every process is the helpers' own, stopped by its own timeout; nothing leaves
127.0.0.1; no model is called.

**The merge base is the commit 8c99c18c9**, `claude/issue-272-nav-tags-shapes`: #271's typed links merged with main.
It is not `git merge-base HEAD origin/main`, since #271's code isn't on main yet. `ac03-versions.test.ts` and
`ac06-budget.test.ts` run its navigate tool from `git archive 8c99c18c9 packages/jobs/asset-tools/nav`, and
`ac06-budget.test.ts` builds its `deep-physics` from `git archive 8c99c18c9 Cargo.toml Cargo.lock rust-toolchain.toml
.cargo crates vendor packages/contracts brand packs`, each unpacked under `$TMPDIR/deep-272-base-8c99c18c9812/` with
that build's own `CARGO_TARGET_DIR` there, kept for the next run. A base that isn't in the repository, or can't be
unpacked or built, reads `INCONCLUSIVE`, never PASS.

**Linux x86_64 bytes** (criterion 4) are read from a `deep job export` folder made on a Linux x86_64 hub, named by
`DEEP_272_X64_LINUX_EXPORT`. Each run writes the jobs that hub must run to `$TMPDIR/deep-272-proof/`
(`<name>.params.json`, `<name>.from.json` for `pier`, `patch`, `box` and `kinds`: run each with `deep_job {op: run,
kind: navigate, params, inputs: [{name: from, path}]}` there, then `deep job export`). The export's `jobs.json` must
list, for each, a navigate output of `x64-linux` whose `graph` and `shapes` are this machine's sha256, with the files
under `files/<sha>`. Without that folder the test is `INCONCLUSIVE`, never PASS.

## The surface under test

The issue and the design name the job's `tags: {name → {near_drop: m} | {inside: [box]}}` (at most 32), `shapes:
bool`, nav.graph@2's tag names and node `tags: u32` (`NAV2_DOC`, already in the registry), `static.shapes@1`'s fields
`{source, shapes: [{id, kind, pose: {pos, rot}, sizes}]}` little-endian in ID order, and nav.reach's `level: {asset,
logic}`. **Where they leave a name or shape open, this job chose the one below; the implementer builds to it**, or a
dispute goes to a blind redraft.

1. **The tool** is #183's and #271's: the one `navigate` tool `packages/jobs/asset-tools/index.ts` registers, run as
   `node <asset-tools>/<dir>/<entry>` with stdin `{"params", "inputs": {"from": base64}}` and stdout `{"outputs":
   {name: base64}}` or `{"refused": "<text>"}`. `tags` and `shapes` are params beside #271's `links`. **A box in
   `inside` is `{min: [x, y, z], max: [x, y, z]}`** in world metres, as `bounds` is, and it is closed: a floor point
   on its face lies in it (the patch's floor points lie at y 0, on the box's bottom face). "Refused at check" is read
   as the job's refusal of its params: 33 tags answer `refused` naming the 33rd tag's name.
2. **A tag's bit** is its position in `tags`' declaration order (the JSON object's key order): the first tag is bit 0
   of a node's `tags`, and the header's `tags[i]` is its name.
3. **The output** with `shapes: true` is named **`shapes`**, beside `graph`; with or without it the graph keeps the
   version tags and links decide (nav.graph@1 with neither).
4. **static.shapes@1's bytes**, little-endian: magic `SHPS` at 0, version u32 = 1 at 4, `source` (the graph's, 32
   bytes) at 8, `shape_count` u32 at 40; then exactly that many shapes of 76 bytes from 44, in ID order: `id` 32
   bytes UTF-8 padded with zeros, `kind` u32 at +32 (0 box, 1 sphere, 2 capsule, 3 cylinder), `pos` 3 f32 at +36,
   `rot` 4 f32 at +48 (a quaternion x, y, z, w; the identity where the world gives none), `sizes` 3 f32 at +64: a
   box's half extents; a sphere's radius, 0, 0; a capsule's or cylinder's half height, radius, 0. A shape's `id` is
   the ID of the static body that holds it; every body in these fixtures holds one shape under its own ID. Its pose
   is the body's, the world document's values as f32.
5. **The validator** runs through `deep-show run`'s `validate {layout: "static.shapes@1", path}` (#415's surface). A
   shape count past the asset's end is refused at the count: `offset` 40, `field` `header.shape_count`, as
   nav.graph@1's validator refuses a link count past its end.
6. **nav.reach with `level`** is #183's `deep-physics` call `reach` with two more fields: `"level": {"asset":
   base64 of the static.shapes@1 bytes, "logic": "<logic item ID>"}` and `"piece"`: the `deep-logic` piece (#532's
   `piece()` shape) that holds that item; the item names its data assets by sha256 in `params.assets`. The asset's
   hash is the sha256 of its bytes. A stale asset is refused (`ok: false` or `verdict: FAIL`) with its source, the
   world's hash now and the word `stale` in the reply; an item that doesn't name the asset fails with the item's ID,
   the level asset's sha256 and the sha256 of the asset the item names in the reply. Without `level`, the call is
   #271's.
7. **The planted taggers and copy.** The navigate tool reads `DEEP_272_PLANT` (as it reads `DEEP_183_PLANT` and
   `DEEP_271_PLANT`; this suite clears all three before each run):

   | Plant | Criterion | The wrong program |
   |---|---|---|
   | `near_drop_any_distance` | 1 | tags every node of a floor that has a qualifying drop edge, whatever its distance from that edge |
   | `near_drop_ignores_floor_below` | 1 | counts every floor edge as a drop edge, whatever lies below it |
   | `inside_plan_only` | 2 | tests a node's floor point against an `inside` box in x and z only |
   | `copy_box_moved` | 5 | writes static.shapes@1 with its first shape in ID order moved 0.5 m along +x, the source unchanged |

   The validator's twin of criterion 4 is this suite's own bytes: the job's asset with `shape_count` one past its
   shapes.

## Criteria and tests

| AC | ID | File | What it checks |
|---|---|---|---|
| 1 | `#272.02c62af5` | `ac01-pier.test.ts` (2) | the pier's nodes tagged `drop_edge` exactly where a scan finds them within 1.2 m of the east edge; `near_drop_any_distance` fails naming a node 2 m from the east edge; `near_drop_ignores_floor_below` fails naming a node 0.6 m from the west edge |
| 2 | `#272.4fa31114` | `ac02-patch.test.ts` (2) | every node tagged `spawn` exactly where its floor point lies in the box, floor nodes under the deck included, none on the deck; `inside_plan_only` fails naming a deck node |
| 3 | `#272.06c2a94a` | `ac03-versions.test.ts` (2) | 33 tags refused naming `t32`; with neither tags nor links the merge base's nav.graph@1 bytes in both forms; tags alone write nav.graph@2 of the same nodes and links, every link a walk |
| 4 | `#272.e0699554` | `ac04-shapes.test.ts` (4) | static.shapes@1's source is the graph's, its kinds, poses and sizes the world's for a turned box, a sphere, a capsule and a cylinder; a mesh shape fails the job naming `rock`; the validator admits the asset and refuses the count twin at 40; the four levels' graphs and assets the same bytes twice here and in the Linux x86_64 export, else INCONCLUSIVE |
| 5 | `#272.95db69be` | `ac05-level.test.ts` (2) | `level` passes when the logic item names the job's asset; fails naming `level_bot` and both sha256s when it names `copy_box_moved`'s copy; after `crate_a` moves 1 m the old asset is refused as stale, naming its source and the world's hash now |
| 6 | `#272.c75897e1` | `ac06-budget.test.ts` (2) | with tags present: the 2,000-shape bake without tags or shapes, five runs each, ours against the merge base's tool; nav.reach without `level` over 10 × 10 pairs on its nav.graph@1, five runs each, against the merge base's deep-physics |

## The fixtures (`level.ts`)

Metres, y up, every level baked as a grid at 0.25 m for a capsule of radius 0.38 m and height 1.45 m, climb 0.35 m
(#271's). **The pier:** a pier x 10–14, z 4–24, top 0; solid ends x 6–18 over z 0–4 and z 24–28 from −5 to 0; a floor
at −2 over x 0–12 (below its west side) and at −5 over x 12–24 (below its east side); `links: {drop: {fall: 3.4}}`,
`tags: {drop_edge: {near_drop: 1.2}}`. A pier node is one whose centre lies inside the pier's top at floor 0; its
distance from an edge is measured across in x. **The patch:** a 12 × 12 m floor at 0, a deck 0.2 m thick with its top
at 2 m over x 6–12; `tags: {spawn: {inside: [{min: [4, 0, 4], max: [8, 1, 8]}]}}`, half of it under the deck.
**The kinds level:** a 12 × 12 m floor; a box turned by the quaternion (0, 0.6, 0, 0.8), a sphere, a capsule and a
cylinder resting on it; its twin swaps them for a static mesh `rock`. **The box level:** a 12 × 12 m floor and two
1 m crates, `crate_a` and `crate_b`; `crate_a` moves 1 m in x for the stale case; nav.reach from (1.125, 0, 1.125)
to (10.875, 0, 10.875).

## Gates

A missing tool, a reply without a field read, a refusal: a failed test naming it. The Linux x86_64 bytes absent, or
the merge base unreadable or unbuilt: `INCONCLUSIVE:` thrown, never PASS. Timings print every reading with the load;
off a fit reference Mac (#3569's `environmentProblem`) the test is skipped reading `INCONCLUSIVE`; on one, the median
of our five runs must be within the merge base's median times one plus the larger of 5% and either side's spread.

## Deviations, disclosed

- **"A node 2 m from the east edge" and "0.6 m from the west edge"** are read as a node whose centre lies within
  0.13 m of that distance: at 0.25 m cells the centres sit at 1.875 and 2.125 m, and 0.625 m.
- **The mesh refusal** of criterion 4 may already hold at the base, whose tool refuses any static shape but a box, a
  sphere, a capsule or a cylinder, naming it; it is tested with `shapes: true`.
- **Criterion 6's precondition.** Each budget test first bakes the patch level with `tags` and needs nav.graph@2, so
  the budget is judged against the change it measures; at the base it fails there.
- **Scope lines no criterion names** (deep_kinds' listing of `tags`, `shapes`, `static.shapes@1` and `level`, and the
  registry's own twin of static.shapes@1) aren't tested here.
