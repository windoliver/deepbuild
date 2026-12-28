# Acceptance tests for #925: nav.lib@1, path, funnel, follow and clamp, with the reference library nav.astar

Written first, blind, from issue #925 (its saved body: opening paragraph, Runs on, Scope, nine acceptance criteria,
Proof, Oracle, Depends on), its Oracle page, the design sections it links and base commit `d80cb4477` (main, "Merge
pull request #5053 …"), by a job that never saw an implementation; none existed, and no other worktree, branch, pull
request, plan or session was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes
to a blind redraft of this job (design: Dogfooding). The Oracle page's one upstream test (criterion 1) is ported in
`../925-oracle/`.

## What was read

- The issue, whole, and its Oracle page.
- `node scripts/design-section.mjs --issue 925`: Navigation; Library interfaces; Cut, or deferred; Logic: library
  interfaces (with its As built for #1255, #1181, #3604, #939, #945); Logic: linked libraries; Logic: work across
  steps; Asset job: navigate; Check input: `nav.reach` (with its As built for #3263).
- At the base, for surfaces only: the suites `1255/`, `416/interfaces/`, `190/`, `183/`, `953/`, `959/`, `546/`
  (README, helpers, programs); `crates/deep-canvas-physics/src/nav.rs` (how nav.reach reads nav.graph@1 and @2),
  `crates/deep-logic/src/{lib.rs,piece.rs,bake.rs}` (`bake`, `budget`, `assets_at`, memory limits),
  `scripts/lanes.mjs` (a lane file's `why`), `scripts/proof-change.mjs` (criterion IDs).

## What the base already does, and these tests don't credit

`deep-logic` links libraries, runs interface fixtures, refuses a library whose interface fixture fails
(`link_refused`, a refusal naming `interface`, `fixture`, `library`, `array`, `step`, `expected`, `actual`) and runs
`pack_check` and logic.budget (`budget`). The navigate job bakes #183's grid level into nav.graph@1, and
`deep-physics reach` sweeps stored paths. Nothing at the base names `nav.lib@1`, `navlib`, `nav.astar` or any export
below; the navigate job at this base has no `links` (no `packages/jobs/asset-tools/nav/links.mjs`), so the three-block
level's nav.graph@2 can't be baked here, though nav.reach already reads @2. #273's walker search isn't on the base:
criterion 1's expected costs are from first principles (a Dijkstra search in `graphs.ts`, ties by node index), as the
issue allows.

## Run them

```sh
npm ci                                                      # once, in a fresh worktree
export PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 DEEP_LEASE_WAIT=120 node scripts/throttle.mjs build --wait 120 -- \
  sh scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/925 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/925/tsconfig.json
rm -rf tests/acceptance/925/node_modules
```

Each file builds `deep-logic` (#190's helpers) and #416's assembler (`../416/interfaces/wat.ts`), honoring
`CARGO_TARGET_DIR`; `ac1-path`, `ac1-hosts` and `ac2-funnel` run the navigate tool by Node (#183's helpers) and
`ac2-funnel` builds `deep-physics` (#2009's helpers). `ac1-hosts.test.ts` builds `deep-logic` for linux/amd64 in Docker
(#190's `onLinux`; it pulls nothing) and starts headless Chrome (`CHROME_BIN` or the usual paths).

Gates: a missing host is `BLOCKED:`, never a pass. Criterion 1's Linux x86_64 and headless Chrome legs are
`ac1-hosts.test.ts`: without Docker's linux/amd64 or without Chrome they throw `BLOCKED:` (#190's), and off a macOS
arm64 machine the file ends `BLOCKED:` after comparing what ran, so neither leg reads PASS unrun. Nothing depends on
load or time. `lane.json` keeps the folder alone (its files build cargo binaries).

## The surface

The issue names the interface, its four calls and their arguments, but no signature, memory or record. **Every
signature, record, field, code and planted name below is this job's invention** in the issue's spellings; the
implementer builds exactly these, or a dispute goes to a blind redraft.

### The first-party pack

`{"call": "first_party"}` lists a pack named **`navlib`** (origin `first_party`) whose `interfaces` hold **`nav.lib@1`**
(#416's Interface): `exports` exactly the four below, at least one fixture, `planted`, `digest`, and **`plants: {<name>:
<asset ID>}`** naming each planted library, the eight of README: Planted libraries, whose IDs are exactly `planted`.
Its `libs` hold exactly one library implementing `nav.lib@1`, **`nav.astar@<version>`**, whose object is among
`first_party`'s assets. A program imports the exports as `lib:nav.lib@1.<export>` and links nav.astar by name and hash.

### Memory

A program's memory is 256 pages (16 MiB, `budget.memory` 16): reads at 0 (none), writes at 65,536, its data at 1 MiB,
its records at 2 MiB, its assets at 4 MiB (`assets_at`; each after its u32 length, as the base copies them; the graph
is asset 0), and **the library's state at 8 MiB: up to 8 MiB a library may use as its own, from `s`**. Every item
steps at 60 Hz with `budget.fuel` 10,000,000.

### Exports of nav.lib@1

All little-endian; `g` is the address of a nav.graph@1 or @2 asset's bytes; a point is three f64 `[x, y, z]`, y up.

| Export | Signature | What it does |
|---|---|---|
| `path(s, g, q, budget) → i32` | `(i32 i32 i32 i32) → i32` | A* by the straight line over the links' costs from the query's `from` to `to`; expands at most `budget` nodes a call (0: no limit) and keeps its progress in the state at `s`, so the next call with the same `q` resumes; a call with another `q` starts over. Returns the route's node count (> 0) once found, writing the node indices as u32 at the query's `route`, and its cost at `cost`; 0 while pending; −1 when no route joins them; −2 when `from` or `to` lies on no node; −3 when the route is longer than `cap`. |
| `funnel(g, q, n, w, cap) → i32` | `(i32 i32 i32 i32 i32) → i32` | From the route of `n` nodes that `path` wrote for `q`, writes the waypoints at `w` (three f64 each, at most `cap`): the query's `from` first, its `to` last, each corner on the shared edges kept the graph's capsule radius off it. Returns their count. |
| `follow(r, n, u, o) → i32` | `(i32 i32 i32 i32) → i32` | For a unit record at `u` on the route of `n` waypoints at `r`, writes the out record at `o` and returns the waypoint index it heads to. Pure: it holds no state. |
| `clamp(g, fx, fy, fz, tx, ty, tz, o) → i32` | `(i32 f64 f64 f64 f64 f64 f64 i32) → i32` | Writes at `o` the farthest point of the straight move from `from` to `to` that keeps the centre on walkable nodes; returns 0 when that is `to` (written bit for bit), 1 when the move was cut. |

- **Query record** (96 bytes, from the caller): `from` f64×3 at 0, `to` f64×3 at 24, `kinds` i32 at 48 (bits: 1 walk,
  2 jump, 4 drop, 8 wall; a nav.graph@1 link is a walk), `overlay` i32 at 52 (the address of an i32 a node, nonzero
  blocks it; 0 none), `link_overlay` i32 at 56 (the address of an i32 a link, nonzero opens a wall link; 0 none),
  `route` i32 at 60, `cap` i32 at 64; `path` writes `cost` f64 at 72.
- **Unit record** (64 bytes): `pos` f64×3 at 0, `speed` f64 at 24 (m/s), `arrival` f64 at 32 (m), `radius` f64 at 40
  (m), `next` i32 at 48 (the waypoint index it heads to; a piece starts it at 1).
- **Out record** (32 bytes): `vel` f64×3 at 0 (m/s), `next` i32 at 24, `off_route` i32 at 28 (1 true, 0 false).
- `follow` heads to waypoint `next`, moving on when the unit is within `arrival` of it or the nearest point of the
  route left to walk lies past it; its speed is `speed`, scaled by distance ÷ `arrival` within `arrival` of the last
  waypoint; `off_route` is 1 when the unit is farther than 2 × `radius` from the nearest point of the route left to
  walk.

### Planted libraries

`nav.lib@1`'s `plants` names exactly: `nav_heuristic_1_5` (criterion 1), `nav_funnel_skips_corner` (2),
`nav_follow_never_slows` (3), `nav_ignores_budget` (4), `nav_follow_never_reports` (6), `nav_follow_to_next_waypoint`
(7), `nav_follow_waits_for_arrival` (8), `nav_clamp_end_only` (9). The tests link each two ways:

- **By its own name** (`<name>@1` in an installed pack `plants`, with an own fixture of #190's: a clamp of a move inside
  the 6 × 50 strip that expects `to` and 0), its program importing `lib:<name>`, to show what it does wrong on this
  suite's fixtures.
- **Claiming `nav.lib@1`**: `check` of a piece linking it is `{"ok": false, "code": "link_refused", "item":
  "walker"}` with a refusal naming `interface: "nav.lib@1"`, one of its fixtures, `library` and, by criterion:
  1 `pair` (an integer), `expected` and `actual` (the costs, `actual` above); 3, 6, 7 and 8 `step`; 4 **`code:
  "over_budget"`** and `step`; 9 **`call`** (an integer). These fields beyond the base's are mine.

## Fixtures

- **#183's 12 × 12 m level**: `../183/level.ts`'s `level()`, baked by the navigate tool with `gridParams()`.
- **The three-block level** (mine; #271's isn't on the base): a 12 × 12 m floor and three boxes, `block_jump` (x 2–4,
  z 2–5, 0.8 m high), `block_drop` (x 6–9, z 2–5, 1.4 m) and `block_wall` (x 4–8, z 7.5–10, 1.8 m), baked with
  `gridParams({links: {jump: {rise: 1.0}, drop: {fall: 2.0}, wall: {on: ['block_wall'], rise: [1.0, 2.0]}}})`, read as
  nav.graph@2 by the layout nav.reach reads at the base; searched over walk, jump and drop.
- **The 50 seeded pairs** of each level: node centres drawn by seed 925 (926 for the three-block level) among nodes
  whose eight neighbours stand on the floor, each pair joined by a route.
- **Hand-written grid graphs** (nav.graph@1, four-way links costing the cell): the L corridor (0.1 m cells, x 0–6 by
  z 0–2 and x 4–6 by z 0–6, capsule 0.4 m, start (1.05, 0, 1.05), goal (5.05, 0, 5.05), inner corner (4, 2)); the open
  grid (100 × 100 cells of 1 m); the strip (0.2 m cells, 6 wide, 50 long, and with row 30 at z 6.0–6.2 left out).
- **Routes for follow**: straight (0, 0, 0) to (10, 0, 0); the corner (0, 0, 0), (5, 0, 0), (5, 0, 5). Unit: speed 4,
  arrival 1, radius 0.4, at (0, 0, 0), next 1, moved by `pos += vel ÷ 60` after each call.

## Criteria to tests

| Criterion | Test | Reads and expects |
|---|---|---|
| 1 | `ac1-path.test.ts` | both levels' 50 pairs: cost equal to the least within 1e-6, node list a route of that cost; the gate blocked by the overlay: same, or both none; `nav_heuristic_1_5`: a dearer route on at least one pair, and the claim refused naming `pair`, `expected` < `actual` |
| 1 | `ac1-hosts.test.ts` | every pair's node list and cost here equal to headless Chrome's and Linux x86_64's; macOS arm64 or BLOCKED |
| 1 | `../925-oracle/least-cost.test.ts` | the upstream engine's ABC and ABCX paths |
| 2 | `ac2-funnel.test.ts` | nav.reach PASS with no crossing on both levels' funnelled routes; the L: three waypoints, the middle 0.4 m ± 1e-6 from (4, 2); `nav_funnel_skips_corner`: nav.reach FAIL, each crossing naming a `pairs.way_<i>` array, a step and a segment |
| 3 | `ac3-follow.test.ts` | 2 m/s ± 1e-6 at (9.5, 0, 0); x never past 10 in 600 steps; last step within 0.05 m, speed ≤ 1e-3; `nav_follow_never_slows` passes x = 10, claim refused naming `step` |
| 4 | `ac4-budget.test.ts` | budget 500 on the open grid ends by step 19 with the unbudgeted route and cost; logic.budget (`on: [app, web]`, `fuel_share` 1) PASS, no failure; `nav_ignores_budget` ends at step 0, claim refused `over_budget` naming `step` |
| 5 | `ac5-interface.test.ts` | `pack_check` of navlib (as installed) admitted; with nav.astar as the planted library refused naming nav.lib@1; swapping to `nav_copy@1` (nav.astar's bytes and a custom section) relinks and reruns exactly nav.lib@1's fixtures, all PASS |
| 6 | `ac6-off-route.test.ts` | moved 1.0 m at step 60: `off_route` 1 there; 0.5 m: 0 on every step, last step within 0.05 m; `nav_follow_never_reports` reads 0 at step 60, claim refused naming `step` |
| 7 | `ac7-stray.test.ts` | (5, 0, 0.79): 0, (5, 0, 0.81): 1; `nav_follow_to_next_waypoint` at (5, 0, 0.5): 1, claim refused naming `step` |
| 8 | `ac8-passed-waypoint.test.ts` | moved from (3, 0, 0) by (2, 0, 2) at step 45: z velocity above 0; `nav_follow_waits_for_arrival` below 0, claim refused naming `step` |
| 9 | `ac9-clamp.test.ts` | (0.6, 0, 5) to (2.2, 0, 6): (1.2, 0, 5.375) ± 1e-6; (0.6, 0, 5) to (1.0, 0, 7.3): `to` bit for bit; across row 30: (0.6, 0, 6.0) ± 1e-6; `nav_clamp_end_only` returns `to`, claim refused naming `call` |

Test titles carry each criterion's ID (`scripts/proof-change.mjs`'s `criterionId`). Every test fails on the base at
its own assertion (`BASE-FAILURE.txt`).
