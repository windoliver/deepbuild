# Acceptance tests for #195, part J: the atlas and transition jobs

Written first, blind, from issue #195, the design sections it links and the base commit fe5c2e690b, by a job that never
saw an implementation; none existed, and no other worktree, branch, pull request or stash was read. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).
Parts S (`../sprites/`) and T (`../text/`) carry the other criteria.

## What was read

- Issue #195: Scope, Fields, the ten criteria (IDs: `#195.` + the first 8 hex of SHA-256 of the checkbox text), Proof.
- `node scripts/design-section.mjs --issue 195`: Scenes, physics and the canvas core; Pack: pixel@1 drawing on a grid;
  Asset job: pixel kinds; Check input: pixel kinds; Generation job; Mark set: atlas tiles. In `docs/canvas-primitives.md`
  also Mark set: hex grid and Image `image@1`.
- The owner's surface brief for #195 (the pack, the jobs' params, inputs, outputs, plants and checks).
- At the base, for names and shapes only: `packages/jobs/asset-tools/{index.ts,deepbuild.json}`,
  `packages/hub/src/jobs.ts` (a `many` input), `packages/extension-host/src/job-kinds.ts`, `scripts/budget-tasks.mjs`,
  `scripts/benchmark.mjs`, `crates/deep-show/src/frames.rs` (a frame's `ran` and `allocs`), and the suites `969`, `183`,
  `3569`, `467`, `1653`, `536`, `2386`, `535`, `192`. The oracle page was not read: no leg here needs it.

## Criteria to tests

| Criterion | File | Tests |
|---|---|---|
| AC2 `#195.c9dd6e81` | `ac2-atlas.test.ts` | the 40-sprite pack, its index, padding, own checks and the door_open row drawn; the cache hit through `deep_job` and the Linux x86_64 bytes; twin `atlas_padding_empty` |
| AC3 `#195.7f0820ce` | `ac3-transitions.test.ts` | corners_and_sides, 47 a pair, tiles.coverage passing; edges_6, 64 a pair; twins `rules_without_t_junction`, `four_edges_only` |
| AC6 `#195.97e2af32` | `ac6-hex-edges.test.ts` | the 64 water and grass labels and the job's own fixture; the 6 × 6 hex recipe given only those tiles; twin `edges_clockwise` |
| AC8 `#195.d0a5fda4` | `ac8-budget.test.ts` | the three timed budgets (one reading, INCONCLUSIVE); no more work per frame from a packed atlas than from loose tiles |

## Run it

```sh
npm ci && npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/195/jobs \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/195/jobs/tsconfig.json
```

The tools run by Node from their own folder, as the hub runs them. `deep-canvas-render` and `deep-show` are built only
when a test reaches them, through #3569's `binary` (`scripts/throttle.mjs build` and `scripts/lease`); give the tree its
own `CARGO_TARGET_DIR`. The cache-hit test starts a real hub through #3569's `openHub` (`packages/cli/dist` must be
built). Every process is the helpers' own, stopped by PID; nothing leaves 127.0.0.1; no model is called. The folder
runs alone (`lane.json`).

AC2's second machine: each run of the cache-hit test writes the job to `$TMPDIR/deep-195-proof/` (`atlas.params.json`,
`tiles/<name>.png`). Run it on a Linux x86_64 hub with `deep_job {op: run, kind: atlas.pack, params, inputs: [{name:
tiles, path}, …]}` and `deep job export` there, and name that folder with `DEEP_195_X64_LINUX_EXPORT`. Without it that
test is INCONCLUSIVE after its cache-hit legs pass, never a pass.

## The budget

`ac8-budget.test.ts`'s first test needs three tasks in `benchmarks/budgets.json` (or `benchmarks/tasks/`) naming
`#195.d0a5fda4`, whose commands are `node tests/acceptance/195/jobs/budget-run.mjs pack`, `… transitions` and
`… checks`. It runs each once here, prints its reading with the one-minute load, and stays INCONCLUSIVE: the verdict is
the reference Mac's in the local preflight against the merge base, which has none of these jobs, so the issue's limits
stand. `budget-run.mjs` prints its reading as its last stdout line: `pack` and `transitions` the tool's own run in ms
(spawn to answer), `checks` each check's ms on one sheet.

The second test is a count, read on any machine: two film pieces through one `deep-show run`, each `frames` for 60
frames, and in every frame the packed piece's `ran` and `allocs` are at most the loose piece's.

## Planted programs

The tools read `DEEP_195_PLANT` (the brief's plants), set only on the planted runs: `atlas_padding_empty`,
`rules_without_t_junction`, `four_edges_only`, `edges_clockwise` (`twins.json`).

## Surfaces this job chose (beyond the brief)

1. **The output-check spec** is #969's: `{kind, runner, inputs: [], depth: 'job', oracle: 'code', contract: null,
   outputs: {name: base64}, job: {params, inputs}}`, `inputs` as the tool reads them (a `many` input a list); a check
   answers `{outcome: 'passed'}` or `{outcome, failures: [{message}]}`.
2. **`coverageHolds(index, rules, pairs)`** takes the rule set by name (`'corners_and_sides'`, `'edges_6'`).
3. **Budget readings**: `budget-run.mjs`'s modes and their last-line JSON, as above, are this suite's.
4. **Loose tiles** are 40 `image@1` items, each naming its sprite by hash, `box` the row's quad, `fit: fill`, `sampling:
   nearest`; the packed piece is one `marks@1` set over the atlas. Both are film pieces with each asset licensed, as
   #2386's are.
5. **A failure names** a pair as `a.b`, a mask as its decimal number, a tile by its name and an edge as `edge <i>` (up
   to three non-digits between them).

## Readings

- *(chosen)* The three pairs of floor, wall and water are `[floor, wall]`, `[floor, water]`, `[wall, water]`;
  "naming the pair" is checked on the first, floor.wall. The first six-edge mask is 16 (edge 4's bit).
- *(chosen)* The tiles go in as a list in reverse name order, so the atlas's name order is the job's, not the input's.
- *(chosen)* A tile's index in AC3 is its place in the `tiles` rows; AC6 packs the tiles with atlas.pack and uses its
  index, as the brief's `{tile, terrain, edges}` entry says.
- *(chosen)* The square grid places cell (cx, cy) as #2386 reads it, centred on (16 cx, 16 cy); the door_open row is
  read at #1653's `rowPixel(1, 1)`, inside the quad whether the cell's centre or its corner sits there, where every
  sprite holds its own solid signature color (2 px in from each edge).
- *(chosen)* AC6's fixture is #536's 6 × 6 pointy odd map with its sand read as grass (water and grass only), precedence
  `[grass, water]`: with the full mask's tile the only grass tile, grass must win the edges between them. No water cell
  of that map is ringed by grass, so every cell has a tile.
- *(chosen)* The midpoint sample is the pixel holding the point (floor of x and y) an eighth of the way from the edge's
  midpoint to the cell's centre; the hex bases are 32 × 28, the grid's cell.
- *(chosen)* Bases are drawn from a palette passed as a list of their own colors, so snapping changes nothing and each
  pixel of a transition tile is one base's pixel there.
- *(chosen)* "No work per frame" is read as `deep-show`'s per-frame `ran` (operators run) and `allocs`.
