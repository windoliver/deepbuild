# Acceptance tests for #6005: life@1, needs for simulated residents (needs, moods, affinity, schedule and three checks)

Written first, blind, from issue #6005 (its opening paragraph, Runs on, Scope, Fields, Design line, seven acceptance
criteria, Proof and Depends on; it has no comments), the design sections it links and base commit `fa4e657bee`
(main, "Merge pull request #6128 …"), by a job that never saw an implementation; none existed, and no other worktree,
branch, pull request, plan or session was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding). The base-failure run is taken and recorded
separately by the session that started this job; this folder holds no `BASE-FAILURE.txt` yet.

## What was read

- The issue, whole.
- `node scripts/design-section.mjs --issue 6005`: Logic: library interfaces (with its As built for #1255, #1181,
  #3604, #5620, #939, #945); Logic: library interfaces: bt@1 and perceive.lib@1 (As built for #1805); Logic: data
  layouts; Check input: playtest (with As built for #5909); Cut, or deferred.
- AGENTS.md and the design's Dogfooding and Proof rules.
- At the base, for surfaces only: the sibling kit's suites `1805/` (README, `helpers.ts`, `programs.ts`, the tests) and
  `1805-redraft-a/` (README, `runs.ts`, `pieces.ts`, `stamped.ts`, the tests); `190/helpers.ts` (hosts, `bake`,
  `web_plan`, Docker linux/amd64, headless Chrome), `213/helpers.ts` (`deep-show run`, `deep_kinds`), `416/interfaces/`
  (`wat.ts`, `helpers.ts`), `925/graphs.ts` and README (nav.graph@1 bytes), `415/helpers.ts`;
  `packs/behave-1.0.0/pack.json` (how a first-party pack lists libs, interfaces and plants), `crates/deep-logic/src/`
  `links.rs` (a lib's `needs`), `interfaces.rs` (`judged`), `lib.rs` (`bake`'s `arrays` and `restores`),
  `crates/deep-logic/web/logic.mjs` (the web runner records every write array), `scripts/proof-change.mjs`
  (criterion IDs).

## What the base already does, and these tests don't credit

`deep-logic` lists first-party packs (`first_party`), links libraries by name and hash (a lib's `needs` pulled in by
the linker), runs `bake` with `restores`, `arrays` and an item's `checkpoint`, `web_plan` for the web runner,
`pack_check` (each interface's planted libraries `judged`) and `judge` with `rules`. The behave@1 pack (#1805) is on
the base with `behave.claim`, which `life.ref` needs. `deep-show run` answers `deep_kinds`. #416's assembler, #190's
Docker and Chrome helpers and #925's hand-written nav.graph@1 grids are reused by import. Nothing at the base names
`life@1`, `life.lib@1`, `life.ref`, `life.table@1`, `life.state@1`, `life.reach`, `life.bound`, `life.apart` or any
planted library below.

## Criteria

| ID | Criterion (start) | File |
|---|---|---|
| `#6005.dd112ac4` | A unit with hunger at 100, drifting 25 a game hour on a 1,440 s day, reads 40 at game hour 2.4 … | `ac1-hunger.test.ts` |
| `#6005.be638266` | Two units at rest 50 and play 50, one weighting rest 2 and play 1 … | `ac2-weights.test.ts` |
| `#6005.630d7a8f` | Five interactions of +8 read 40, which is 36 one game hour later at a decay of 4 … | `ac3-affinity.test.ts` |
| `#6005.28b698ca` | With beds from 22:00 on a day that starts at 08:00, a unit turns to its bed at game hour 22.0 … | `ac4-schedule.test.ts` |
| `#6005.04a28704` | A planted level whose only water offer sits on a ledge no walk link reaches fails `life.reach` … | `ac5-reach.test.ts` |
| `#6005.9f0c888c` | Sixteen units of 4 temperaments over 20 seeded runs of 2 game days pass `life.bound` and `life.apart` … | `ac6-checks.test.ts` |
| `#6005.1c9ad296` | 256 units over 2 game days at 60 Hz, restored from each checkpoint, give a straight run's full-state hashes … | `ac7-hosts.test.ts` |

IDs are the first 8 hex digits of SHA-256 of each checkbox's text, trimmed, whitespace collapsed, `- [ ] ` dropped.
Every test title starts with its criterion's ID, written literally.

## Run them

```sh
npm ci                                                      # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_TARGET_DIR=target CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  NO_COLOR=1 DEEP_LEASE_WAIT=120 node scripts/throttle.mjs build --wait 120 -- \
  sh scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/6005 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/6005/tsconfig.json
```

Each file builds `deep-logic` (#190's helpers) and #416's assembler, honoring `CARGO_TARGET_DIR`; `ac5` also builds
`deep-show` (#213's `useBuilds(['show'])`). `ac2-weights.test.ts` and `ac7-hosts.test.ts` build `deep-logic` for
linux/amd64 in Docker (#190's `onLinux`; it pulls nothing) and start headless Chrome (`CHROME_BIN` or the usual paths).
A missing host or build is `BLOCKED:` (thrown), never a pass; off a macOS arm64 machine the host tests end `BLOCKED:`
after comparing what ran. Nothing depends on load or wall time: every value is read by step. `lane.json` keeps the
folder alone.

## The surface

The issue names the pack, the interface, the library, the layout, the exports, the fields and the checks, but no
signature types, byte layout, record, state layout, call or reply. **Every signature type, byte layout, record, field
offset, return code, call parameter, reply field and planted-library name below is this job's invention** in the
issue's spellings; the implementer builds exactly these, or a dispute goes to a blind redraft.

### The pack

`{"call": "first_party"}` lists a pack named **`life`**, version `1.0.0`, origin `first_party` (`packs/life-1.0.0`,
held in `deep-logic`'s binary as behave is). Its `interfaces` are exactly **`life.lib@1`** (`layout: "life.state@1"`),
with `exports` exactly as below, fixtures, `planted` and **`plants: {<name>: <asset ID>}`** whose IDs are exactly
`planted`. Its **`layouts`** hold **`life.table@1`** (validator, `max_bytes`, `twins`, `doc`). Its `libs` hold, by
`<name>@1.0.0`: **`life.ref`** (`implements: ["life.lib@1"]`, `needs` naming `behave.claim@1.0.0`, which holds its
slots), **and each planted library below under its own name**, with no `implements`. A program imports the
interface's exports as `lib:life.lib@1.<export>` and a planted library's as `lib:<plant name>.<export>`; an item
links `life.ref` (or a planted library) alone, the linker adding what it `needs`. `pack_check` of the pack, renamed and
`installed`, is admitted, the interface's `judged` entry for each planted library naming one of its fixtures in
`fails`.

### Planted libraries and levels

| Name | Kind | What it does wrong | Criterion |
|---|---|---|---|
| `life_drifts_by_steps` | library under life.lib@1 | drifts needs by steps as if every rate were 60 Hz, so at 120 Hz hunger reads 40 at step 8,640 | 1 |
| `life_drops_weights` | library under life.lib@1 | takes every temperament weight as 1 | 2, 6 |
| `life_no_clamp` | library under life.lib@1 | lets an affinity pass ±100 | 3 |
| `life_hash_order` | library under life.lib@1 | visits units in a hash map's order, not ID order (its stamps and its claims follow that order) | 7 |
| the ledge level | level (`levels.ts` `ledgeLevel(false)`) | its only water offer sits on cell (8, 2), which no walk link reaches | 5 |
| the one-slot level | level (`levels.ts` `homeLevel(true)`) | one food offer with 1 slot for 16 units | 6 |

Each twin is judged by the same comparison that passes the real library or level, and its failure names what the
criterion says: the need and the step (1); both units (2); the pair (3); the unit, the need and the offer (5); the
unit, the need and the step (6, one-slot); the two temperaments (6, drop-weights); the first step that differs (7).

### Memory

As #1805's (`../1805/programs.ts`): 256 pages (16 MiB, `budget.memory` 16, `budget.fuel` 10,000,000), reads at 0,
writes at 65,536, data at 1 MiB, records at 2 MiB, assets at 4 MiB (`assets_at`, each after its u32 length), **a
library's state at 8 MiB, up to 8 MiB from `s`**. All little-endian.

### Game time

The hour at step k is `(day.start + k / rate * 24 / day.length) % 24`, f64, evaluated left to right; nothing reads the
clock. A need's value at step k is computed in closed form from the step it last changed course (its start, or a step
it began or stopped gaining): `v0 + (gain − drift) × (hours(k) − hours(k0))` with `hours(k) = k / rate * 24 /
day.length`, clamped to 0–100, so 100 − 25 × 2.4 reads exactly 40 at steps 4,320, 8,640 and 17,280 at 30, 60 and
120 Hz. "At or under its `low`" compares exactly. Affinity decays toward 0 by `decay` × game hours, never past 0.

### life.lib@1's exports (life.ref)

| Export | Signature | What it does |
|---|---|---|
| `life_init(s, t, g, units, rate) → i32` | `(i32 i32 i32 i32 i32) → i32` | starts the state at `s` from the life.table@1 bytes at `t`, the nav.graph@1 or @2 bytes at `g` and the units block at `units`, at `rate` Hz; at step 0's game time. 0, or −1 not life.table@1 bytes, −2 a unit's temperament or home out of range, −3 more than 256 units, −4 a start value outside 0–100 |
| `life_step(s, k) → i32` | `(i32 i32) → i32` | brings the state to step k's game time (needs drift and gain, affinities decay, moods move), then visits every unit in ID order to choose and claim; returns the units visited |
| `choice(s, unit) → i32` | `(i32 i32) → i32` | the offer index the unit holds a slot of, −1 none |
| `need(s, unit, need) → f64` | `(i32 i32 i32) → f64` | the need's value, 0–100 |
| `affinity_add(s, a, b, by) → i32` | `(i32 i32 i32 f64) → i32` | adds `by` to the pair's one number, clamped to −100–100; 0, or −1 when a = b or out of range |
| `affinity(s, a, b) → f64` | `(i32 i32 i32) → f64` | the pair's number; (a, b) and (b, a) read the same |
| `hour(s, k) → f64` | `(i32 i32) → f64` | the game hour at step k, as above |

**Choosing.** Urgency of a need = weight × (100 − value) ÷ 100 × (1 + mood). When any of a unit's needs is at or under
its `low`, only those needs count in its scores (offers serving none of them score 0). An offer's score is Σ over its
needs of urgency × gain ÷ (1 + path cost ÷ 10 m), plus affinity ÷ 200 for every other unit whose place (its held
offer's node, else its home) lies within `reach` metres (straight line between node centres) of the offer's node. A
unit chooses, among the offers reachable from its home with a free slot (and inside a schedule block, only the block's
offers), the highest score, a score of 0 included, ties to the lowest offer index, −1 when none is left; it keeps a held
offer until each need the offer serves reaches `met` or another scores 1.5 times higher, or a schedule block leaves the
held offer out. A held offer adds its gain × game hours to the needs it serves. Slots are claimed through
behave.claim, in ascending unit ID. Reachable means by the library's own least-cost search over the graph's walk links,
bounded a call.

**Mood** is the temperament's amplitude × `noise`(unit, game time ÷ period) scaled to −1–1, so it lies within
±amplitude and is the same bits on every host.

**Schedule.** A block holds for a unit of its temperament (or every unit for `all`) when `from ≤ hour < to`, or,
with `from > to`, when `hour ≥ from` or `hour < to`. A block's offer list may be empty: the unit then holds nothing.

### Units block (at `units`)

u32 count (1–256) at 0, u32 0 at 4, then 144 bytes a unit: `temperament` u32 at 0, `home` u32 (a graph node) at 4,
8 bytes 0, then 16 f64 **start values** at 16 (a need's value at step 0; past the table's needs ignored). The issue
gives units `{temperament, home}`; the start values are this job's, since the criteria start needs at given values.

### life.table@1

64-byte header: `LIFT`, u32 version 1, `day.length` f64 at 8 (s), `day.start` f64 at 16 (h), `affinity.decay` f64 at
24 (per game h), `affinity.reach` f64 at 32 (m), u32 counts at 40 (needs 1–16), 44 (temperaments 1–16), 48 (offers
1–1,024) and 52 (schedule blocks 0–32), 8 bytes 0. Then:

- needs, 24 bytes each: `drift` f64 (per game h), `low` f64, `met` f64 (0–100);
- temperaments, 144 bytes each: 16 `weights` f64 (one a need, past the needs 0), `mood.amplitude` f64 at 128 (0–1),
  `mood.period` f64 at 136 (game h, above 0);
- offers, 80 bytes each: `node` u32, `slots` u32 at 4 (1–255), need count u32 at 8 (1–4), u32 0, then 4 × {`need` u32,
  u32 0, `gain` f64 (per game h)};
- schedule blocks, 280 bytes each: `temperament` u32 (0xFFFFFFFF `all`), offer count u32 at 4 (0–64), `from` f64 at 8,
  `to` f64 at 16 (0–24), then 64 u32 offer indices at 24.

The bytes end there. The validator refuses a wrong magic or version, a count, value or index out of range, or a length
that isn't the counts' size, naming the first bad byte. Its twins include a table of 17 needs and one whose offer names
a need past the count.

### life.state@1 (at `s`)

64-byte head: `LIFS`, u32 version 1, u32 units at 8, u32 needs at 12, u32 offers at 16, u32 rate at 20, i32 the last
step stepped at 24 (−1 after `life_init`), u32 `visits` at 28 (units visited over all steps), u32 the table's address
at 32, u32 the graph's at 36, 24 bytes 0. Then 256 bytes a unit: `temperament` u32 at 0, `home` u32 at 4, `choice`
i32 at 8, **`stamp` u32 at 12** (`visits` when it was last visited, so the visit order is part of the full state),
**`mood` f64 at 16**, the step it took its choice i32 at 24, 4 bytes 0, the 16 needs f64 at 32, then 96 bytes the
library's. Then the affinities, f64 × units × units, pair (a, b) at (a × units + b) × 8, kept equal to (b, a). Then
**the slot holders**, i32 a slot (the unit, −1 free), offers in order, each its `slots` entries. Then the library's
own, within 8 MiB.

### The checks, through `judge`

A logic item declares **`life: {table, graph, units, state?}`**: asset indices of the item holding life.table@1 bytes,
nav.graph@1/@2 bytes and the units block, and the address of its life.state@1 (needed by `life.bound` and
`life.apart`). The checks read only these and the item's memory; they never link the library.

- `rules: {"life.reach": {}}`, before any step: by the check's own least-cost search over the graph's walk links,
  every unit's home must reach an offer of every need. `items.<id>.rules["life.reach"]` is `{"verdict": "PASS" |
  "FAIL", "fails": [{"unit", "need", "offer"}]}`, one fail for each unit and need, naming an offer of that need the
  unit can't reach (the need's lowest-indexed one).
- `rules: {"life.bound": {"runs": 20, "seed": u64, "below": 20, "for": 1}}` plays the piece `runs` times for the call's
  `steps`, run i with the piece seed h64(seed, i) as a playtest's `piece_seed: run`, and reads every unit's needs from
  the state after each step. A fail `{"run", "unit", "need", "step"}` is written once for each run, unit and need, at
  the first step k whose value has been under `below` at every step from k − S to k, S = round(`for` × rate ×
  day.length ÷ 24) steps (3,600 at 60 Hz). The reply carries `"runs"`.
- `rules: {"life.apart": {"runs": 20, "seed": u64}}` plays the runs as `life.bound` does and counts, for each unit,
  its share of all steps of all runs holding each offer. A unit passes when its share vector lies strictly nearer
  (Euclidean) its own temperament's mean, the unit left out of it, than every other temperament's mean. The reply is
  `{"verdict", "fails": [{"unit", "temperaments": [own, nearest other]}], "runs", "units", "nearest_own"}`.

### deep_kinds

`deep-show run`'s `{"call": "deep_kinds", "op": "list", "registry"}` (paged by `next`/`cursor`) lists `life.lib@1` in
`lib.interface@1`, `life.table@1` in `data.layout@1`, and `life.reach`, `life.bound` and `life.apart` in
`check.kind.doc@1`, with no pack installed.

## Fixtures and programs

- `programs.ts`: the driver, WebAssembly text assembled by #416's assembler as a relocatable program. Assets 0, 1 and
  2 are the table, the graph and the units block. `init` copies the units block to the records area (with `seeded`,
  each start value becomes 50 + (hash(seed, unit, need) mod 50,001) ÷ 1,000) and calls `life_init`. Each step applies
  the affinity events due, calls `life_step(s, k)` and `hour`, and writes each unit's `choice`, `stamp` and `mood` (from
  life.state@1), the watched needs, an `under` flag a watched need below a bound, the watched pairs' affinities and the
  slot holders. `quiet` writes only `hour`, `visited` and `ret`, for the 256-unit hash runs.
- `levels.ts`: the table and units bytes, grids from `../925/graphs.ts`, and each criterion's level: the hunger
  corridor (toy at x 6, far food x 10, near food x 2, home x 5), the bed-and-toy corridor (both 2 m from home), the
  pairs, the two sofas (x 1 and x 9, home x 5, the liked unit at x 10, the disliked at x 0, reach 2 m, decay 0), the
  schedule's bed (beds from 22:00 to 06:00), the bowl (2 slots at x 1, 8 slots at x 4, hunger 30, low 40), the ledge
  (a 6 × 6 floor, the water on (8, 2), a ramp of (6, 2) and (7, 2)), the home (8 × 8, 16 units at (4, 4), temperament
  u mod 4 weighting its own need 3 and the rest 1, mood 0.2; one 60-gain offer of each need and four 35-gain offers of
  two needs each, 16 slots; drift 10, low 40, met 90) and its one-slot twin, and the crowd (16 × 16, 256 units, one
  home a node, 8 offers of 16 slots, seeded).

## Criteria to tests

| Criterion | Test | Reads and expects |
|---|---|---|
| 1 | `ac1-hunger.test.ts` | 30, 60, 120 Hz: hunger first ≤ 40 (within 1e-9) at 4,320, 8,640, 17,280, still above at the step before, hour 10.4; toy until then, the nearest food (index 2) there; `life_drifts_by_steps` at 120 Hz reaches 40 at 8,640 and fails naming need 0 and step 8,640 |
| 2 | `ac2-weights.test.ts` | bed and toy; `life_drops_weights` sends both to the bed, failing naming units 0 and 1; 172,800 steps: every mood within ±0.2, not all 0, and Linux x86_64's and Chrome's moods the same bits and step hashes at every step; macOS arm64 or BLOCKED |
| 3 | `ac3-affinity.test.ts` | 40, 40 for (1, 0), 38 at half an hour, 36 at step 3,600; 100 and 96; `life_no_clamp` reads 160, failing naming pair (1, 2); sofas: index 0 with no affinity, index 1 beside the +40 unit |
| 4 | `ac4-schedule.test.ts` | bed first chosen at 25,200, 50,400, 100,800, hour 22.0 there; bowl: units 0 and 1 at it, 2–7 at the next food; 172,800 steps with no offer chosen past its slots, the holders matching the choosers, no unit in two slots |
| 5 | `ac5-reach.test.ts` | ledge: FAIL naming units 0, 1, 2 with need 1 and offer 1; ramp: PASS; the same with an item that imports and links nothing; pack_check admits the pack, each plant failing a fixture; deep_kinds lists the five names |
| 6 | `ac6-checks.test.ts` | home: life.reach, life.bound and life.apart PASS, 20 runs, 16 of 16; one-slot: life.bound FAIL in all 20 runs, each run naming exactly the unit, need and step a straight bake shows; `life_drops_weights`: life.apart FAIL, each fail naming the unit's own temperament and another, under 16 of 16 |
| 7 | `ac7-hosts.test.ts` | checkpoints every 43,200 steps (0 to 172,800); a restore from each equals the straight run's full-state and step hashes here, on Linux x86_64 and in Chrome, which equal this machine's; `life_hash_order` differs first at the step its stamps leave ID order, and its full-state hash at the next checkpoint |
