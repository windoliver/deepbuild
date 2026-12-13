# Acceptance tests for #969: the erode job

Written first, blind, from issue #969, the design sections it links and the base commit 1c55869618, by a job that never
saw an implementation; none existed, and no other worktree, branch, pull request or stash was read. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #969: Scope, Fields, the seven criteria (IDs by `scripts/proof-change.mjs`'s rule), Proof, Oracle.
- `node scripts/design-section.mjs --issue 969`: Scenes, physics and the canvas core; Asset job (with its As built
  notes); Asset job: modeling, simulation and render kinds; Builder plate: terrain.
- The oracle page `doneright/oracles/issues/969.md` (DeepBuildAI/deepbuild, branch `doneright`): no upstream test for
  any criterion; the fixtures are worked from the issue's rules.
- At the base, for names and shapes only: `packages/jobs/asset-tools/{index.ts,deepbuild.json,mesh/serve.mjs}`,
  `packages/jobs/asset-tools/nav/terrain.mjs` (the plate's height expression), `packages/hub/src/jobs.ts` (check
  spec, cache hit, receipt), `scripts/lane-x86.mjs`, `scripts/budget-window.mjs`, `scripts/budget-tasks.mjs`,
  `scripts/taste.mjs`, and the suites `183`, `3569`, `2014`, `425`, `1051`, `2133`, `3440`, `4379`, `4858`.

## Run it

```sh
npm ci && npm run build --workspaces
export PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/969 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/969/tsconfig.json
```

The erode tool runs by Node, as the tests start it. `ac5-range-cache.test.ts` starts a real hub through #3569's
helper (`packages/cli/dist` must be built); `ac7-taste.test.ts` builds `deep-show` with cargo through #2014's helper.
Every process is the helpers' own, stopped by PID; nothing leaves 127.0.0.1; no model is called. The folder runs alone
(`lane.json`).

Criterion 4's second machine: each run writes the job to `$TMPDIR/deep-969-proof/` (`all-stages.params.json`,
`all-stages.from.json`). Run it on a Linux x86_64 hub with `deep_job {op: run, kind: erode, params, inputs: [{name:
from, path}]}` and `deep job export` there, and name that folder with `DEEP_969_X64_LINUX_EXPORT`. Without it that one
test is INCONCLUSIVE naming #1090, by design in this PR, and doesn't hold the PR open.

Criterion 6 is the budget window's: `benchmarks/budgets.json` holds one task naming `#969.c62e81c5` whose command is
`node tests/acceptance/969/budget-run.mjs` and whose `limits.p50Ms` is at most 30,000. The test takes one reading here
with the load and stays INCONCLUSIVE; the window's record at the merged commit settles it.

## The taste call

`ac7-taste.test.ts` writes `docs/evidence/969/before.png` and `after.png`, the renderer's own frames of the terrain
before and after erosion, and prints their SHA-256. Record the call in `tests/acceptance/969/TASTE.json` as #425's:
`{issue: 969, criterion: "#969.4a3cb579", verdict: "looks_right" | "looks_wrong", who, when, screenshots: {"before.png":
sha256, "after.png": sha256}, note, maker}`. No call, or one on other pictures, is INCONCLUSIVE.

## Fixtures

All worked from the issue's rules. Samples `[col, row]`: col along +x, row along +z, both from 0, row-major index
`row × nx + col`; a plate's samples are #2014's (x = −size[0] ÷ 2 + col × spacing).

- Spike (1): a plate 63 × 63 m at 1 m, 64 × 64 samples, `20 * max(0, 1 - abs(position.x - 0.5) - abs(position.z -
  0.5))`: 20 m at `[32, 32]`, 0 elsewhere, 20 m³. Neighbour drops are held to tan 35° × their distance (1 m or √2 m)
  plus 1e-6 m; the volume to 1e-9 × 20 m³.
- Plane and pit (2): a plate 310 × 310 m at 10 m, 32 × 32 samples, `0.05 * (position.x + position.z) + 15.5` (0.5 m a
  sample toward `[0, 0]`, 0 m there), `outlets: [[0, 0]]`. The pit lowers `[15..17, 15..17]` by 2 m; its lowest cell
  is `[15, 15]` at 13 m, below every neighbour. Steepest descent with no flood, worked here, ends 141 cells (the pit's
  nine and their donors) at `[15, 15]`; on the plane it drains all 1,024 to `[0, 0]`.
- Strip (3): a 101 × 1 16-bit PNG, sample i at round(65,535 × i ÷ 100), `range: [0, 1]`, `spacing: 10`,
  `outlets: [[0, 0]]`; cell c drains k = 101 − c cells; headwater 10 × Σ 1 ÷ √k = 185.896 m.
- Ridges (4, 5, 7): `RIDGES` in `helpers.ts` on 129 × 129 (4), 65 × 65 (5) and 257 × 257 (7) samples, all three stages,
  seed 969. Budget (6): 1,025 × 1,025 samples, 100 fluvial steps, 50 thermal steps, 200,000 droplets.

## Assumed surfaces

Where the issue and design leave a shape open, this job chose the one below; the implementer builds to it.

1. **The tool.** `packages/jobs/asset-tools/index.ts` registers `deep.registerJob('erode', {outputs, output_checks,
   …})` and exactly one `deep.registerJobTool('erode', {tool, run: {dir, entry}, qualification: {same_bytes: true,
   triples: [...]}})`, and each output check through `deep.registerCheck`. The tests run `node <asset-tools>/<dir>/
   <entry>` with the protocol of `mesh/serve.mjs`: stdin `{"params", "inputs": {"from": base64}}`, stdout `{"outputs":
   {name: base64}}` or `{"refused": text}`, `DEEP_TARGET_TRIPLE` set.
2. **The input `from`** is a `plate@1` item's JSON with `params.terrain` (`height` a field expression as
   `nav/terrain.mjs` reads it, `size`, `spacing`), or a 16-bit greyscale PNG, one pixel a sample (column = col, row =
   row), with the params `range: [lo, hi]` (pixel v is lo + v ÷ 65,535 × (hi − lo)) and `spacing: m`.
3. **Params**, as the issue's Fields: `fluvial`, `thermal`, `droplets` each an object or `"none"` (all three `"none"`
   writes the input's heights and its masks), `outlets: "edges" | [[col, row]]`, `order`. Each stage also takes
   `tolerance: m`: the stage stops at the first step in which no sample changes more than it, else after `steps`.
4. **Outputs**: `height` (16-bit greyscale PNG over `range`), `flow` (16-bit greyscale PNG, v = 65,535 × (ln A − ln
   A_min) ÷ (ln A_max − ln A_min), A the drainage area of the final heights), `deposit` (16-bit greyscale PNG, sediment
   laid down scaled to 0..1), `height.f64` (the eroded heights, f64 little-endian, row-major), `drainage` (JSON
   `{receiver: [index], area: [m²]}`, one entry a sample, row-major; an outlet is its own receiver, every other
   sample's receiver one of its eight neighbours) and `receipt` (JSON `{size: [nx, ny], spacing, range: [min, max],
   area: [A_min, A_max], stages: [{stage, steps, max_change, stop: "converged" | "cap", sha256}]}`, `sha256` the hash
   of the f64 heights after that stage, in the order run). No output carries the thread count, a time or the machine.
5. **Threads.** `DEEP_ERODE_THREADS=<n>` in the tool's environment sets the solver's thread count; it is no param, so
   it never enters the key.
6. **Plants.** `DEEP_969_PLANT=<name>` in the tool's environment switches on one wrong solver (`twins.json`). Its
   naming appears in an output check's failure message, the tests calling each check `output_checks` lists with the
   hub's spec `{kind, outputs: {name: base64}, job: {params, inputs: {from: base64}}}` and reading `failures[].message`
   (a refusal's text counts for criterion 3's plant): `thermal_removes_excess` names the volume lost in m³ (within 1%)
   and the word volume; `drainage_without_flood` names the pit's lowest cell as `[15, 15]`; `fluvial_explicit_step`
   names a strip cell `[c, 0]` and `1 km`. `droplets_as_threads_finish` is named by the test: the first receipt stage
   whose hash differs from the one-thread run's is `droplets`.
7. **The hub.** `deep_job {op: run, kind: erode, tool, params: <JSON text>, inputs: [{name: from, path}]}` answers
   `status: done` and a receipt with `key` and `cache`; a rerun is `cache: hit` with no process started.
8. **The picture.** The eroded heightmap is drawn by the terrain plate's `height: {heightmap: {sha256, range}}` form,
   the PNG in the evidence store and named in the document's `assets`, through `deep-show run`'s `eval` with pixels.
