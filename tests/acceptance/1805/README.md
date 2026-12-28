# Acceptance tests for #1805: the behaviour kit, behave@1 (trees, senses with a memory, picks and claims)

Written first, blind, from issue #1805 (its opening paragraph, Runs on, Scope, eight acceptance criteria, Proof,
Depends on, and the owner's tracker comment), the design sections it links and base commit `154fa80ff2` (main, "Merge
pull request #5142 …"), by a job that never saw an implementation; none existed, and no other worktree, branch, pull
request, plan or session was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes
to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue, whole, and its one comment: the owner's tracker note that `sense.lib@1` is #959's fog interface, so this
  kit's sensing interface is **`perceive.lib@1`** wherever the issue says `sense.lib@1` (the Scope's interface line and
  criterion 8's deep_kinds list). The library `behave.sense` and the check `sense.agree` keep their names.
- `node scripts/design-section.mjs --issue 1805`: Logic: library interfaces (with its As built for #1255, #1181,
  #3604, #939, #945); Logic: linked libraries; Logic: between-step services; Check input: playtest.
- At the base, for surfaces only: the suites `925/` (helpers, programs, runs, levels, graphs, README), `1255/`
  (`judge`), `416/interfaces/` (`wat.ts`, `bytesOf`), `213/` (helpers, fixtures, README: `deep-show run`'s `logic` call
  beside a world, physics.cast@1's request layout, the `services` trap, handles), `272/` (static.shapes@1),
  `183/` (`level.ts`, `bakeRun`), `190/` (hosts, bakes, restores, Chrome), `1051/` (`deep_kinds` op `list`), `531/`
  README (restores); `crates/deep-logic/src/` (`lib.rs`'s calls, `services.rs`, `first_party.rs`, `interfaces.rs`,
  `judge.rs`, `sight.rs`), `crates/deep-show/src/` (`sandbox.rs`, `kinds.rs`, `deep-play/src/cast.rs`),
  `packs/navlib-1.0.0` (`pack.json`, `src/nav.rs`'s point lookup), `scripts/proof-change.mjs` (criterion IDs).

## What the base already does, and these tests don't credit

`deep-logic` lists first-party packs (`first_party`), links libraries by name and hash, runs `bake` with `restores`,
`web_plan` for the web runner, `pack_check` (each interface's planted libraries `judged`) and `judge` with `rules`.
`deep-show run` steps a document's logic items beside its worlds and answers physics.cast@1 between steps, trapping
`services` past `max_per_step`; `deep_kinds` lists registries. The navigate tool bakes #183's level. Nothing at the base
names `behave`, `bt@1`, `perceive.lib@1`, `bt.tree@1`, `behave.reach` or `sense.agree`. In `deep-show run`'s
`deep_kinds`, `lib.interface@1` lists no entry at the base (the canvas modules come back under the reply's own
`interfaces`, which these tests don't read), `data.layout@1` lists 10 and `check.kind.doc@1` 30, none of the kit's.

## Criteria

| ID | Criterion (start) | Files |
|---|---|---|
| `#1805.c92bd1cc` | behave.tree: a guard tree of patrol between two waypoints … | `ac1-guard.test.ts` |
| `#1805.8826a87e` | A leaf under a 2.0 s cooldown that always succeeds … | `ac2-cooldown.test.ts` |
| `#1805.c3073d8d` | 64 agents on one 40-node tree, run 3,600 steps … | `ac3-hosts.test.ts` |
| `#1805.cae3f00b` | behave.sense: with radius 10 m, lose_radius 12 m and half_angle 45° … | `ac4-sight.test.ts` |
| `#1805.d5ddaf12` | Memory: a target lost at step 600 with `max_age` 180 steps … | `ac5-memory.test.ts` |
| `#1805.85d065f1` | behave.pick: on #183's 12 × 12 m level, a spawn point picked from 32 candidates … | `ac6-pick.test.ts` |
| `#1805.37fc5268` | behave.claim: 8 agents asking for 3 slots in one step … | `ac7-claim.test.ts` |
| `#1805.2d06bcd5` | A fixture piece whose 9-node tree has one guard reading an array nothing sets … | `ac8-checks.test.ts` |

IDs are the first 8 hex digits of SHA-256 of each checkbox's text, trimmed, whitespace collapsed, `- [ ] ` dropped.
Every test title starts with its criterion's ID.

## Run them

```sh
npm ci                                                      # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_TARGET_DIR=target CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  NO_COLOR=1 DEEP_LEASE_WAIT=120 node scripts/throttle.mjs build --wait 120 -- \
  sh scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/1805 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1805/tsconfig.json
```

Each file builds `deep-logic` (#190's helpers) and #416's assembler (`../416/interfaces/wat.ts`), honoring
`CARGO_TARGET_DIR`. `ac4`, `ac5`, `ac6` and `ac8` also build `deep-show` (#213's `useBuilds(['show'])`) and #544's
assembler (#213's handle probe); `ac6` runs the navigate tool by Node (#183's `bakeRun`). `ac3-hosts.test.ts` builds
`deep-logic` for linux/amd64 in Docker (#190's `onLinux`; it pulls nothing) and starts headless Chrome (`CHROME_BIN` or
the usual paths). A missing host is `BLOCKED:`, never a pass; off a macOS arm64 machine the hosts test ends `BLOCKED:`
after comparing what ran. Nothing depends on load or time. `lane.json` keeps the folder alone.

## The surface

The issue names the pack, the libraries, the interfaces, the layout, the checks and their behaviour, but no signature,
record, state layout or call. **Every signature, record layout, field, code, call parameter and planted-library name
below is this job's invention** in the issue's spellings; the implementer builds exactly these, or a dispute goes to a
blind redraft.

### The pack

`{"call": "first_party"}` lists a pack named **`behave`**, version `1.0.0`, origin `first_party` (`packs/behave-1.0.0`,
held in `deep-logic`'s binary as navlib is). Its `interfaces` are exactly **`bt@1`** (`layout: "bt.tree@1"`) and
**`perceive.lib@1`**, each with `exports` exactly as below, fixtures, `planted` and **`plants: {<name>: <asset ID>}`**
whose IDs are exactly `planted`. Its `libs` hold, by `<name>@1.0.0`: `behave.tree` (`implements: ["bt@1"]`),
`behave.sense` (`implements: ["perceive.lib@1"]`), `behave.pick` (which reaches nav.lib@1 through its `needs`) and
`behave.claim`, **and each planted library below under its own name**, with no `implements` and one fixture of its own
that it passes, so a piece links it by name to show what it does. A program imports an interface's exports as
`lib:bt@1.<export>` or `lib:perceive.lib@1.<export>`, the other libraries' as `lib:behave.pick.pick` and
`lib:behave.claim.<export>`, and a planted library's as `lib:<plant name>.<export>`. `pack_check` of the pack, renamed
and `installed`, is admitted, each interface's `judged` entry for each planted library naming one of its fixtures in
`fails`.

### Planted libraries

| Name | Under | What it does wrong | Criterion |
|---|---|---|---|
| `bt_guards_on_leaf_end` | bt@1 | tests guards only when the running leaf ends | 1 |
| `bt_counts_frames` | bt@1 | counts a cooldown's or wait's seconds as 60 steps a second, whatever the rate | 2 |
| `bt_hash_order` | bt@1 | ticks agents in a hash-map's order, not agent ID order | 3 |
| `sense_lose_is_radius` | perceive.lib@1 | keeps sight only within `radius` | 4 |
| `sense_asks_all` | perceive.lib@1 | asks every pair in one step, past its cap | 5 |
| `pick_skips_unseen` | behave.pick | drops the unseen filter | 6 |
| `claim_read_order` | behave.claim | grants a free slot to the first ask it reads | 7 |

Each criterion's twin is judged by the same comparison that passes the real library, and its failure names what the
criterion says (node and step; node; first step that differs; agent; count; seed and point; slot and step).

### Memory

As #925's: 256 pages (16 MiB, `budget.memory` 16, `budget.fuel` 10,000,000), reads at 0, writes at 65,536, data at
1 MiB, records at 2 MiB, **services at 3 MiB** (`services_at`), assets at 4 MiB (`assets_at`, each after its u32
length), **a library's state at 8 MiB, up to 8 MiB a library may use from `s`**. All little-endian.

### bt.tree@1 (the tree asset)

16-byte header: `BTR1`, u32 version 1, u32 node count, u32 0. Then 32 bytes a node, node 0 the root, each node's children
contiguous: `kind` u32 at 0 (0 selector, 1 sequence, 2 parallel, 3 guard, 4 cooldown, 5 wait, 6 leaf), `first` u32 at 4
(its first child's index), `count` u32 at 8 (its children: a guard and a cooldown 1, a wait and a leaf 0), `arg` u32 at
12 (a guard's board flag 0–31; a leaf's ID 0–31; a parallel's successes needed), `seconds` f64 at 16 (a cooldown's and
a wait's), `flags` u32 at 24 (bit 0: `needs: seen`), 0 at 28. More than 256 nodes or a depth past 16 (the root is depth
1) is refused: by `bt_init`, and at check, the layout's validator naming the asset.

### bt@1's exports (behave.tree)

| Export | Signature | What it does |
|---|---|---|
| `bt_init(s, t, n, rate) → i32` | `(i32 i32 i32 i32) → i32` | starts the state at `s` for `n` agents (1–1,024) on the tree at `t` (a bt.tree@1 asset's bytes) at `rate` Hz; 0, or −1 past 256 nodes, −2 past depth 16, −3 not bt.tree@1 bytes |
| `bt_step(s, boards, out) → i32` | `(i32 i32 i32) → i32` | ticks every agent once, in agent ID order; writes at `out` the node index of the last leaf each agent's tick ran (i32 an agent, −1 none); returns the agents ticked |

A **board** is 64 i32 an agent, from `boards`: 0–31 the flags guards read (nonzero true), 32–63 each leaf ID's answer
(0 running, 1 success, 2 failure). Each tick starts at the root. A selector ticks its children in order and answers the
first that doesn't fail; a sequence keeps its current child while it runs and moves on at a success; a parallel ticks
all, succeeding at `arg` successes, failing once that can't be reached; a guard ticks its child while its flag is
true, else fails; a cooldown fails until round(seconds × rate) steps after the step its child last succeeded; a wait
runs for round(seconds × rate) steps from the step it was entered, then succeeds. A branch the tick doesn't reach this
step is ended: its sequences start over and its waits reset. A node is **entered** when the tick runs it, a guard or a
cooldown only when it passes into its child.

**bt.state@1** at `s`: `BTS1`, u32 agents, u32 nodes, u32 rate, u32 the tree's address, u32 steps ticked, u32 agents
ticked over all steps, u32 0, then 256 bytes `entered` (byte i 1 once any agent entered node i), then 2,064 bytes an
agent: `running` i32 (−1 none), `stamp` u32 (the agents-ticked count when it was ticked), 8 bytes 0, then 256 × {timer
u32, child u32}. The stamps make the tick order part of the full state.

### perceive.lib@1's exports (behave.sense)

| Export | Signature | What it does |
|---|---|---|
| `sense_init(s, n, m, world, cap, form) → i32` | `(i32 × 6) → i32` | starts the state for `n` agents and `m` targets, asking physics.cast@1 on the world handle `world` at most `cap` times a step, with the sense form at `form`; 0, or −1 when lose_radius < radius |
| `sense_step(s, agents, targets, services, sounds, nsounds) → i32` | `(i32 × 6) → i32` | one step: reads last step's answers from the item's physics.cast@1 block at `services`, then writes this step's requests there; returns the requests asked |
| `sense_seen(s, a, t) → i32` | `(i32 i32 i32) → i32` | 1 while agent `a` sees target `t` |
| `sense_memory(s, a, t, out) → i32` | `(i32 i32 i32 i32) → i32` | writes the last seen point (three f64) at `out` and returns its age in steps, counted from the step `seen` first read false (0 there; 0 while seen), or −1 with none |
| `sense_heard(s, a, out) → i32` | `(i32 i32 i32) → i32` | the last sound agent `a` heard: its point at `out`, its age in steps, −1 none |

- **Sense form** (40 bytes): `radius` f64 at 0, `lose_radius` f64 at 8, `half_angle` f64 at 16 (degrees), `max_age`
  i32 at 24 (steps), `groups` u32 at 28, `eye_height` f64 at 32.
- **Agent record** (48 bytes): `pos` f64×3, `facing` f64×3 (y up). **Target record** (24 bytes): `pos` f64×3.
  **Sound record** (32 bytes): `pos` f64×3, `loudness` f64 (m): heard by every agent within it that step.
- A pair is asked when the target is within `radius` (within `lose_radius` while seen) of the eye (`pos` + `eye_height`
  up) and inside `half_angle` of `facing`: a ray request (#213's 160-byte layout) from the eye, `dir` the unit vector to
  the target's `pos`, `max` the distance, `groups`. `seen` at step k+1 is true when step k's ray for the pair hit
  nothing. The cap is shared in agent ID order, pairs `a × m + t` round robin from where the last step stopped, so
  answers arrive one step later and no step asks more than `cap`. The memory holds the target's `pos` at the step whose
  ray last saw it, and clears when its age reaches `max_age`.

### behave.pick: `pick(s, g, q, services) → i32` `(i32 i32 i32 i32) → i32`

`g` is a nav.graph@1 or @2 asset's bytes; `q` a 304-byte ask; a call with another `serial` starts over, and the same
serial goes on; 0 while pending, 1 once chosen, −1 once none passes. Its work splits across steps under the item's fuel.

- **Ask** (304 bytes): `serial` i32 at 0, `kind` i32 at 4 (0 ring, 1 grid, 2 the graph's nodes within `radius`),
  `count` i32 at 8, `filters` i32 at 12 (bits: 1 reachable, 2 unseen, 4 away), `centre` f64×3 at 16, `radius` f64 at
  40, `from` f64×3 at 48, `max_cost` f64 at 72, `eye` f64×3 at 80, `lift` f64 at 104, `world` u32 at 112, `groups` u32
  at 116, `away_n` i32 at 120, `away_at` i32 at 124 (the address of `away_n` points, f64×3 each), `away_min` f64 at
  128, `terms_n` i32 at 136 (≤ 8), then 8 terms of 16 bytes at 144 (`kind` i32: 0 distance from `centre`, 1 path cost,
  2 distance to the nearest away point; `weight` f64 at +8); written by `pick`: `index` i32 at 272 (−1 none),
  `reason` i32 at 276 (0 chosen, else the filter bit after which no candidate was left), `point` f64×3 at 280.
- Ring candidate i is `centre` + `radius` (cos 2πi/count, 0, sin 2πi/count). A point is on the graph when a node's cell
  holds its (x, z) (the cell size read as the shortest decimal its binary32 value holds), its node the one of that cell
  whose floor is nearest its y. Filters run in the order reachable (on the graph, and nav.lib@1's least path cost from
  `from`'s node to it at most `max_cost`), unseen (a physics.cast@1 ray from `eye` to the point raised by `lift` hits
  something), away (at least `away_min` from every away point), each on what the earlier left. The highest weighted
  sum of terms wins, ties to the lowest index.

### behave.claim

`claim_init(s, slots, agents) → i32` `(i32 i32 i32) → i32`; `claim_step(s, asks, nasks, alive, out) → i32`
`(i32 i32 i32 i32 i32) → i32`: `nasks` asks of 8 bytes at `asks` in any order (`agent` i32, `slot` i32: a slot, −1 the
lowest free slot, −2 release), `alive` an i32 an agent (0 fallen), writes at `out` the slot each agent holds after the
step (i32 an agent, −1 none), returns the grants made. In a step: every holder whose alive flag is 0 releases; releases
apply; then agents in ascending ID, alive and holding nothing, take what they ask if free (an agent's lowest slot value
when it asks twice). A slot has at most one holder.

### The checks, through `judge`

A logic item declares **`behave: {trees: [{asset, state}], sense?: {shapes, agents, facing, targets, sight: {radius,
lose_radius, half_angle}, max_age}, chosen?: {leaf, target}}`**: `asset` an asset index holding bt.tree@1 bytes,
`state` the address of its bt.state@1, `shapes` an asset index holding static.shapes@1 bytes, and the rest names of the
item's write arrays (vec3 an agent, vec3 an agent, vec3 a target, i32 an agent: the chosen leaf's node index, i32 an
agent: its target index).

- `{"call": "judge", piece, track, steps, "rules": {"behave.reach": {"runs": 20, "seed": u64}}}` plays the piece
  `runs` times for `steps` steps, run i with the piece seed hash(seed, i) as a playtest's `piece_seed: run`, and reads
  each named tree's `entered` at each run's end. `items.<id>.rules["behave.reach"]` is `{"verdict": "PASS" | "FAIL",
  "fails": [{"tree", "node"}], "runs": 20}`, a fail for every node no run entered.
- `rules: {"sense.agree": {}}` reads every step: a chosen leaf whose node has `needs: seen`, at a target not in that
  agent's memory at that step as brute-force f64 segments against `shapes` give it (the sight above, one step later,
  with `lose_radius` and `max_age`), fails as `{"agent", "step", "target", "node"}`.

### deep_kinds

`deep-show run`'s `{"call": "deep_kinds", "op": "list", "registry"}` (paged by `next`/`cursor`) lists `bt@1` and
`perceive.lib@1` in `lib.interface@1`, `bt.tree@1` in `data.layout@1`, and `behave.reach` and `sense.agree` in
`check.kind.doc@1`, with no pack installed.

### The scenes (`deep-show run`)

Criteria 4 to 6 run where physics.cast@1 is answered: #213's `logic` call over a scene with one world `level`, each
logic item with `services: {"physics.cast@1": {"max_per_step": cap}}`, its links and assets in the evidence store and
the world's handle from #213's probe. A trap reads #213's `{kind: "services", service, count}`.

## Fixtures and programs

- `programs.ts`: WebAssembly text drivers, assembled by #416's assembler as relocatable programs: the tree driver
  (flags by step events or a hash of seed, agent, step and flag; leaf answers fixed, hashed, or success every P steps),
  the sense driver (frames of agents and targets; copies `seen`, `age`, the memory's point, the request count and the
  request block), the pick driver (one ask after another) and the claim driver (asks a step, alive events).
- `trees.ts`: the guard tree (selector of guard(seen) → chase, sequence of two patrol leaves arriving every 1.5 s), the
  cooldown tree, the 40-node tree, the 9-node reach tree (and its 7-node twin without the guard on flag 1), the fire tree.
- `sight.ts`: segment-against-box in f64, the cone, the hysteresis, static.shapes@1 bytes, the 3 m wall (x 4–4.2,
  y 0–3, z ±2). `senses.ts`: the walk (14.005 m in to 8.005 m and out at 1 m/s), the pacing (10.0037 ± 0.5 m, 8 round
  trips), 20 wall layouts by seed 1805 (a target walking across behind the wall, another standing behind it; a layout
  whose path passes within 1 mm of a wall edge is drawn again).
- `picks.ts`: #183's solids as a world without the crate (ramps as quaternions about z), its graph from the navigate
  tool with `gridParams()`, 50 player positions on floor-node centres by seed 1805 (a position where the reference is
  within 1e-6 of a cell edge or of `max_cost`, within 1 mm of a solid's edge, or within 1e-9 between its two best
  scores is drawn again), the brute-force reference (Dijkstra, segments, the away term from (0.37, 0, 11.2)).

## Criteria to tests

| Criterion | Test | Reads and expects |
|---|---|---|
| 1 | `ac1-guard.test.ts` | 60 Hz: patrol ≤ 59, chase 60–239, patrol from 240; 120 Hz: chase 120–479; `bt_guards_on_leaf_end` patrols at 60, chases from 90, fails naming node 3 and step 60 |
| 2 | `ac2-cooldown.test.ts` | runs at 0, 120, 240 (60 Hz) and 0, 240, 480 (120 Hz); `bt_counts_frames` fails at 120 Hz naming node 0 |
| 3 | `ac3-hosts.test.ts` | restores from every checkpoint equal the straight run; Linux x86_64 and Chrome equal this Mac, straight and restored; `bt_hash_order`'s hashes differ, naming the first step |
| 4 | `ac4-sight.test.ts` | first seen the step after ≤ 10 m, lost the step after > 12 m; pacing changes once; `sense_lose_is_radius` changes 16 times, naming agent 0; 20 wall layouts as the segment test one step later, the standing target never seen |
| 5 | `ac5-memory.test.ts` | point kept, age k − 600, through 779; none at 780; ≤ 32 requests a step, all 256 pairs in every 8 steps; `sense_asks_all` traps `services` with count 256 |
| 6 | `ac6-pick.test.ts` | 50 positions equal the reference; max_cost 0.5 gives none, reason 1; `pick_skips_unseen` chooses a visible point, naming seed and point |
| 7 | `ac7-claim.test.ts` | agents 0, 1, 2 hold the 3 slots in any read order; no double holder in 3,600 seeded steps; agent 5 holds nothing at 500 and 501; read order changes nothing; `claim_read_order` differs, naming slot and step |
| 8 | `ac8-checks.test.ts` | behave.reach FAIL naming node 2 over 20 runs, PASS without; sense.agree FAIL naming agent 0, step 10, PASS with no wall; pack_check admits the pack, each plant failing a fixture; deep_kinds lists the five |

Every test fails on the base at its own assertion (`BASE-FAILURE.txt`).
