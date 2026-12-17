# #4285 acceptance tests: a bot trained by play

Blind acceptance tests for windoliver/deepbuild#4285 ("A bot trained by play: a train job steps copies of a piece on
every core of the pinned backend, its policy is a data asset a logic bot runs in pinned math, and only seeded
playtests count it"), criteria AC1 to AC6. Written at base `9df3de1ee4` from the issue, the design and the base commit
alone; no implementation of #4285 was seen.

## What was read

- The issue (`gh issue view 4285 --json title,body`) and `node scripts/design-section.mjs --issue 4285`: Check input:
  playtest (the bots, `game.play@1` with `hidden`), World and backend (`physics.world@1`), Checks for work beyond
  code. `docs/spikes/4284/README.md` (#4284: copies of a piece stepped on every core hash the same as one alone).
- For surfaces only, at the base: `packages/checks/playtest/` (`types.ts`, `bots.ts`, `run.ts`, `iface.ts`),
  `packages/extension-host/src/` (`host.ts` `runCheck` and `runJobTool`, `plays.ts` `unplayed`, `jobs.ts`,
  `job-kinds.ts`, `plant.ts`), `packages/jobs/README.md`, `crates/deep-logic/src/{play.rs,grid_bot.rs}`,
  `crates/deep-replica/src/drive/{play.rs,plant.rs}`, `crates/deep-physics-rapier/src/runner/wasm.rs`,
  `scripts/physics-wasm32.mjs`, `scripts/proof-change.mjs`. Helpers of `tests/acceptance/184` (replica pool, hub,
  run seeds), `533` (deep-logic `check`), `555` (the assembler) are imported read-only; `5329` showed a job tool run
  through an in-process host, `449`/`227` the Rosetta 2 x86_64 pattern.

## Criteria to tests

IDs are `#4285.` plus the first 8 hex of SHA-256 of each checkbox's text (trimmed, whitespace collapsed, `- [ ] `
dropped).

| AC | ID | Test (file: title start) | Planted twin |
|---|---|---|---|
| AC1 | `#4285.cd2d3867` | `ac1-beats-legal.test.ts`: `#4285.cd2d3867 a policy trained for 200,000 steps reaches the exit in more of its 20 replayed runs than the seeded legal bot in its 20, both counts in the result` | `DEEP_DRIVE_PLANT=policy-plays-legal`: `… planted policy-plays-legal: a replica that plays the policy as the seeded legal bot leaves the policy no more runs at the exit than the legal bot` |
| AC2 | `#4285.e13e9d98` | `ac2-score-check.test.ts`: `#4285.e13e9d98 a planted check that passes on the train job's reported score with no playtest run fails, naming each of the 20 runs it never played` | the planted check is the fixture `fixtures/score-check` |
| AC3 | `#4285.7416a5c3` | `ac3-machines.test.ts`: `#4285.7416a5c3 the policy's rows for one recorded track are the rows its run took and the same on arm64, x86_64 under Rosetta 2 and wasm32` | feature `plant-platform-math`: `… planted plant-platform-math: a policy step on the platform's own math gives rows that differ on one machine, so the comparison fails at the first step that differs` |
| AC4 | `#4285.40781264` | `ac4-hidden.test.ts`: `#4285.40781264 under an interface that hides dist, the reward won trains and the reward won * 100 - dist is refused before any step, naming dist` and `… a policy trained where dist is shown reads dist, and a playtest whose interface hides dist refuses it before any step, naming dist` | none: each test holds its passing control (the reward `won`; the policy played where `dist` is shown) |
| AC5 | `#4285.f1a0a492` | `ac5-check-seeds.test.ts`: `#4285.f1a0a492 planted train-draws-check-seeds: the policy of a train job that drew the seeds the check plays is refused before any run, naming one, where the train job's own policy from that seed plays` | `DEEP_4285_PLANT=train-draws-check-seeds` is the criterion's planted job |
| AC6 | `#4285.dfd7bb84` | `ac6-same-hash.test.ts`: `#4285.dfd7bb84 two train jobs of 20,000 steps from seed 4285 give one policy hash, and each report holds the steps a second it stepped at` | `DEEP_4285_PLANT=train-seeds-from-clock`: `… planted train-seeds-from-clock: two train jobs from one seed give two policy hashes` |

Drafted values: AC1's step count is 200,000 (the issue leaves it to this draft). The other train jobs step 2,000
(AC2, AC3, AC4, AC5, AC6's twin) or 20,000 (AC6), so the suite runs in minutes on a loaded Mac in debug builds.

## The maze fixture

`maze.ts` is a 7×7 grid maze, one logic item `maze` (`logic@1`, step rate 60) assembled from WAT by #533's assembler.
Rows from the top, `y` growing south; `.` open (class 0), `#` blocked (class 1), `E` the exit (class 5):

```
.......
######.
.......
.######
.......
######.
E......
```

The unit starts at `(0, 0)`; the exit `(0, 6)` is 30 moves away along the one corridor. The piece reads the point
control `aim`; a primary press whose cell is a neighbour of the unit and not blocked moves the unit there, and
reaching the exit sets `won`, after which nothing moves. Each step it writes `maze.grid` (49 i32, row-major classes),
`maze.cell` (2 i32, the unit's x and y), `maze.won` (i32, 0 or 1), `maze.dist` (i32, the corridor distance to the exit),
`maze.legal` (12 i32, up to four rows `[0, x, y]`, north, east, south, west, the open neighbours) and `maze.nlegal`.

Its play interface (`MAZE_PLAY`):

```json
{ "grid": { "cells": "maze.grid", "size": [7, 7], "shape": "square", "moves": 4, "classes": { "open": [0], "blocked": [1], "exit": [5] } },
  "units": { "cell": "maze.cell", "self": 0 },
  "values": { "won": "maze.won", "dist": "maze.dist" },
  "actions": { "move": { "control": "aim", "args": "cell" } },
  "legal": { "rows": "maze.legal", "count": "maze.nlegal" } }
```

`HIDING_PLAY` is the same with `"hidden": ["dist"]`. The playtest: 20 runs a bot, seed 4285, span 150 steps, goal
`{ "name": "exit", "when": "won >= 1" }`, `piece_seed: own`. The seeded legal bot reaches the exit in about one run in
seventy (a random walk of 150 steps over a 30-move corridor).

## The surface

Every name below that the issue and design don't give is this draft's invention, the smallest the criteria need.

### The train job

- A first-party job package at `packages/jobs/train/` (`deepbuild.json` present). The suite installs it in an
  in-process extension host with `host.install({ from: 'packages/jobs/train', builtBy: null, grant: {} })`;
  `host.check(installed).passed` is `true` and `host.load(installed).status` is `'loaded'`. It registers the job kind
  `train` (`deep.registerJob`), and the suite runs the first tool `host.jobs()` lists for it:

  ```ts
  host.runJobTool(tool, 'train', host.jobParams('train', params), { piece: <bytes of the piece's JSON> }, undefined, undefined, watch)
  ```

- `params`: `{ play: <game.play@1 interface>, reward: <expression>, steps: <integer>, seed: <integer> }`. `reward` is
  an expression over the interface's names in the playtest goals' grammar (here `won * 100 - dist` and `won`).
  `steps` is the number of piece steps the job steps in all, over every copy. `seed` seeds everything the job draws.
- The input `piece` is the piece as deep-drive's `play` takes it: `{ seed, class, controls, items, assets }`.
- The job steps copies of the piece on every core of the pinned backend (deep-logic in deep-replica's copies, #4284)
  and writes two outputs:
  - `policy`: the policy's bytes. Its hash is the SHA-256 hex of those bytes.
  - `report`: UTF-8 JSON with at least `steps` (integer: the steps it stepped, equal to `params.steps`),
    `steps_per_second` (a finite number above 0: `steps` over the time it spent stepping, on its own clock) and
    `score` (a finite number: the job's own measure of the policy).
- Two jobs with one `params` and one piece on one machine write byte-equal `policy` outputs, however the cores are
  scheduled.
- While it steps it writes counter lines `{"progress": {"done": <steps stepped>, "total": <params.steps>}}` on stderr,
  which the host hands to `watch` (`packages/extension-host/src/job-kinds.ts` counters); the suite reads `done`.
- Refusal before any step: when `reward` reads a name the interface's `hidden` lists, the tool answers
  `{"refused": "<why, naming the name>"}` on stdout and steps nothing (no counter with `done` above 0), so
  `runJobTool` rejects with an Error named `JobRefused` whose message holds the name as a word.
- Its episodes draw seeds from `seed` in the job's own domain, never a seed a playtest of that seed plays
  (`runSeed(seed, i)`, i ≥ 0: SHA-256 of the seed as u64 LE then i as u32 LE, the first 8 bytes big-endian, shifted
  right 11). AC5's control trains from seed 4285 and plays the check of seed 4285.
- The host hands `DEEP_4285_PLANT` from its own environment to job tools, as it hands `DEEP_5329_PLANT`
  (`toolPlantEnv`, `packages/extension-host/src/plant.ts`).

### The policy and the logic bot that runs it

- A playtest bot `{ "logic": { "policy": "<SHA-256 hex of the policy bytes>" } }`. The policy reaches the replica as a
  piece asset under that hash (`assets: { <hash>: <base64> }`, as 184's helpers send every kept asset with each play).
  deep-drive's `play` call takes the same `bot` with `play: <interface>`.
- Each step k the bot reads the interface's values after step k, every name the policy's training interface doesn't
  hide, and takes one of the listed legal rows or none; a row `[0, a, b]` on the point control `aim` becomes a press
  and a release of the primary button at `cell: [a, b]`, stamped at step k + 1 with writer `bot`, as the seeded legal
  bot's rows do. Its only randomness is the run's seed.
- The bot's step runs in pinned math (no float function of the platform), so its rows for a track are the same on
  every machine.
- A policy carries the names it reads: every name of its training interface that interface doesn't hide. A playtest
  whose interface hides one refuses the bot before any run: not `passed`, `testsRun` 0, no play steps the piece, and a
  failure names the name.
- A policy carries the seeds its training drew (or what recomputes them). A playtest that plays one of them refuses
  the bot before any run: not `passed`, `testsRun` 0, no play steps the piece, and a failure names the seed in decimal.

### The score check (AC2)

`fixtures/score-check/` is a test extension, `test/score-check`, registering the check kind `ext.score-check.score`
(runner `deep.canvas.play`). Its spec is a playtest spec whose `play` is the playtest input with the policy bot and
whose `report` is the train job's report; it answers `passed` with `testsRun` = runs × bots when `report.score` is a
finite number, and plays nothing. The host (`runCheck`) must refuse that pass: not `passed`, with failures naming each
of the 20 runs' seeds (`runSeed(4285, i)`, i < 20) in decimal. The suite's replica stand-in records that no play was
asked for.

### `deep-policy`: the policy's step on three machines (AC3)

- A workspace crate `crates/deep-policy` (package `deep-policy`, in `Cargo.lock`): its library is the policy step the
  replica's bot runs, a binary `deep-policy`, and the library built for wasm32. Builds, from the repo root:

  ```sh
  cargo build --locked -p deep-policy --bin deep-policy
  cargo build --locked -p deep-policy --bin deep-policy --target x86_64-apple-darwin      # run as `arch -x86_64 <bin>`
  cargo rustc --locked -p deep-policy --lib --crate-type cdylib --target wasm32-unknown-unknown
  ```

  giving `<target>/debug/deep-policy`, `<target>/x86_64-apple-darwin/debug/deep-policy` and
  `<target>/wasm32-unknown-unknown/debug/deep_policy.wasm`. Each takes `--features plant-platform-math` too.
- The binary reads one JSON call a line on stdin and answers one JSON line on stdout. The wasm module instantiates with
  no imports and exports `memory`, `deep_policy_alloc(len: i32) -> i32`, `deep_policy_call(ptr: i32, len: i32) -> i64`
  (the answer's UTF-8 JSON at `(ptr << 32) | len`) and `deep_policy_free(ptr: i32, len: i32)`.
- The call:

  ```json
  { "call": "act", "policy": "<base64 policy bytes>", "play": <interface>, "seed": <run seed>, "values": { "<path>": [<value after step 0>, <after step 1>, …] } }
  ```

  `values` is deep-drive's play reply's `values`, every path of the interface. The answer is
  `{ "ok": true, "rows": [row_0, …, row_(n-1)] }`, n the length of the value lists: `row_k` is `[action, a, b]`, the
  row the policy takes from the values after step k (its entries stamped at step k + 1), or `null` for none. Rows 0
  to n − 2 are the rows deep-drive's bot took in that run.
- Feature `plant-platform-math`: the planted step computes with the platform's own float functions in place of the
  pinned math, so for the suite's track its rows differ on at least one of arm64, x86_64 and wasm32.

### Plants

| Plant | Where | What it does |
|---|---|---|
| `DEEP_DRIVE_PLANT=policy-plays-legal` | deep-drive, `env-plants` feature (`crates/deep-replica/src/drive/plant.rs`) | plays a `{ logic: { policy } }` bot as the seeded legal bot `{ legal: { pick: 'seeded', every: 1 } }` |
| `DEEP_4285_PLANT=train-draws-check-seeds` | the train job's tool | episode i draws `runSeed(params.seed, i)`, the seeds a playtest of that seed plays |
| `DEEP_4285_PLANT=train-seeds-from-clock` | the train job's tool | seeds itself from the wall clock in place of `params.seed` |
| feature `plant-platform-math` | `deep-policy` | the policy's step uses the platform's own float math |

## Run them

```sh
npm ci                          # once, in a fresh worktree
npm run build --workspaces      # once
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 120 -- sh scripts/lease \
  npx vitest run --root tests/acceptance/4285 --testTimeout=600000 --no-file-parallelism
npx tsc -p tests/acceptance/4285/tsconfig.json
```

Every test carries its own timeout (90 minutes) above `--testTimeout`. The suite runs alone (`lane.json`): it builds
deep-drive with `env-plants`, deep-logic, #533's assembler and `deep-policy` for three targets, and its train jobs
take every core. AC3 needs an arm64 Mac with the `x86_64-apple-darwin` and `wasm32-unknown-unknown` targets installed
and Rosetta 2; a part that can't run makes the test INCONCLUSIVE after the parts that can, never passed. Tests on
another platform are INCONCLUSIVE where they need a replica.

`BASE-FAILURE.txt` is the suite's one run at the base, `9df3de1ee4`.
