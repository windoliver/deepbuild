# Acceptance tests for #172, criteria 1 and 7: the lab in the web player, read through `probe()`

Blind redraft (job 5843a), written first from the issue and the design alone at base commit `f98921218` ("Merge pull
request #2636"), by a job that never saw an implementation. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

**Not run.** Per the brief, no cargo, no vitest, no Chrome and no GPU run happened on this machine. The only thing
executed was the logic program's encoder (copied out of `helpers.ts` into a scratch file): Node's own WebAssembly
validates it, it exports `memory`, `reads_at` (1024), `writes_at` (65,536), `init` and `step`, and two steps with read
counts 2 and 1 leave `points` at 3. The type check (`tsc -p tests/acceptance/172-redraft-5843a/tsconfig.json`) was not
run because the base export has no `node_modules`.

## What was read

- `INPUTS/issue-172.md`: the title and body, the two criteria drafted here, Scope, Fields, Proof.
- The brief's settled fact: `deep-show run`'s scenario `planted` key picks a planted program by name (at the base every
  name answers `bad_input`); criterion 7's planted export is `web_probe_test_variant`, which writes a test variant of the
  player that alone has `probe()`, and its failure names the player file.
- `BASE/AGENTS.md`; `BASE/docs/technical-design.md`: How we know version 0 works (Criteria to tests, Wrong programs,
  Dogfooding, the canvas parity-suite paragraph) and the run rules' Failing on an assertion.
- `BASE/docs/canvas-primitives.md`: Export: web player, Export (codec dispatch), Input track, Input track entries,
  Checkpoint ring, World and backend `physics.world@1`, Shape, Body `body@1`, Physics output, Logic `logic@1`,
  Control, Driver, Bound value, Text `text@1`, Text animator and counter.
- At the base, for surfaces only: `crates/deep-show/src/main.rs` (the `run` command, `bad_input`, the call list,
  `eval`), `src/export.rs` (`Job::parse` with `track`, `Job::target`, `export_inner`'s `unknown_target`),
  `src/picks.rs` (the `logic` call), `src/physics.rs` (`physics_bake`), `src/time.rs`, `Cargo.toml`;
  `scripts/benchmark.mjs` (`fingerprint`, `judgeLimit`), `scripts/proof-change.mjs` (`criterionId`),
  `scripts/lanes.mjs`; the suites `169/`, `501/`, `522/`, `533/`, `540/`, `544/`, `505/`, `1921/`, `419/` as patterns
  (nothing imported from them).

## Run them

```sh
npm ci
node node_modules/vitest/vitest.mjs run --root tests/acceptance/172-redraft-5843a lab.test.ts --testTimeout=3600000
node node_modules/vitest/vitest.mjs run --root tests/acceptance/172-redraft-5843a probe.test.ts --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/172-redraft-5843a/tsconfig.json
```

Each file builds `deep-show` (`cargo build --locked --bin deep-show`, default features, honoring `CARGO_TARGET_DIR`,
`CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0` unless set) once in `beforeAll` and copies it out. Each test
serves the exported bundle from its own HTTP listener on 127.0.0.1 (byte for byte, logging every request and the hash
of what it served) and opens it in headless Google Chrome (`CHROME_BIN`, else the macOS app path) with
`--enable-unsafe-webgpu`, every other host name resolving nowhere. Chrome runs in its own process group and is stopped
by that PID; temp folders are removed. No Chrome: BLOCKED. No WebGPU adapter in headless Chrome: BLOCKED. Not a
reference Mac by model, chip and memory (`judgeLimit` of `scripts/benchmark.mjs` on this machine's `fingerprint()`,
with power, Low Power Mode, thermal state and load set to passing values since hash equality doesn't depend on them):
INCONCLUSIVE. None is ever a pass. `lane.json` marks the folder `alone`; since the files call `judgeLimit`, the
implementer may also need them in `scripts/lanes.mjs`'s `timed` list.

## The surface under test (names marked *chosen* are this job's)

- **The lab** (`labDoc`): a scene with a world `lab` (`physics.world@1`, Rapier 3D `=0.36.1`, 60 Hz, a checkpoint every
  60 steps; a static slab and a 0.25 m ball; input `kick`, a `poke` of `push` (0, 3, 0) m/s derived from each entry of
  the press control `kick`; the ball's pose output to `items/ball/at`), a logic item `score` (`logic@1` at 60 Hz,
  reading `kick`, writing `points: f64`: its program adds each step's `kick` entry count and writes the total), and a
  readout `readout` (`text@1` counter of the driver `score_shown`, whose var reads `score.points`). Span 10 s.
- **The recorded input track**: 10 presses of `kick` at steps 10, 70, … 550 (`{t, seq, control, value: 1, writer: you,
  player: 1}`), 600 steps in all. Sampled steps: 15, 45, … 585 (20 times, each between two kicks).
- **Export**: `{call: "export", doc, out, video: {codec: "web"}, track}` → `{outcome: "exported", receipt}`. The receipt
  holds the issue's `player: {core_version, module_set_digest, hash}` plus *chosen* `player.path` (the player file under
  `out`) and *chosen* `files: [{path, sha256}]`, every file the bundle holds. `index.html` is the index page.
- **The page** *(chosen)*: the index page holds one `<deep-player>` element (the design's `element: deep-player`) with
  the issue's members `play()`, `ready`, `currentTime`, the `ended` and `timeupdate` events, and `probe()` returning
  `{step, step_hash, checkpoint_hashes, backend, adapter, values}`. *Chosen* readings: `timeupdate` fires after each step
  the player runs, synchronously, so a listener's `probe()` reads that step, and once after a seek lands; `step` is the
  last step run; `step_hash` lower-case hex; `checkpoint_hashes` `{"<step>": {"<world or logic item ID>": hex}}` for
  each checkpoint the run holds; `values` the evaluated data by stable ID, holding at least `score.points` (a number)
  and `readout` (its text); `backend` names WebGPU.
- **The app's readings** *(chosen)*: `{call: "probe", doc, track, steps: 600}` → `{ok: true, probes: [600 readings]}`,
  reading k being what `probe()` returns at step k, computed by the app on the same document and track.
- **Planted**: scenario `planted: "web_probe_test_variant"` (the brief's).

## Criteria to tests

| Criterion | Test | What it asserts | Wrong programs it fails |
|---|---|---|---|
| 1 `#172.36bfe3c1` | `lab.test.ts`, `#172.36bfe3c1 a lab with a world, …` | The lab exports with `codec: web`; every bundle file matches the receipt; the app's lab keeps score (`score.points` = kicks so far at each sample, ≥ 15 distinct step hashes, a `lab` and a `score` full-state hash at each checkpoint 60 … 540); in headless Chrome on WebGPU, playing the recorded track, `probe()` at the 20 sampled steps and the last equals the app's reading there (step hash, every checkpoint's full-state hashes, evaluated data); 20 seeks in a mixed order (`currentTime = (k + 0.5) / 60`) land on step k with the played run's and the app's step hash, evaluated data and checkpoint hashes | The base (no web export); a player whose physics, logic or evaluation differs from the app's anywhere at a sample; a seek that differs from playing |
| 7 `#172.4780d9da` | `probe.test.ts`, `#172.4780d9da the lab's 600-step check …` | The shipped export: every file matches the receipt (no missing, extra or mismatched file, the player file at the receipt's player hash); played with `probe()` at each of the 600 steps, each reading equals the app's; a fresh run without calls ends with every full-state hash and step hash equal to the called run's last reading and the app's; every file the page requested is a receipt file served at its hash, and the player file was loaded. The planted export run through the same check fails, a failure naming the shipped bundle's player path | The base; `web_probe_test_variant` |

## Base failures (read from the base's code, not run)

```
lab.test.ts   #172.36bfe3c1 …: helpers.ts exportLab, expect(outcome).toBe('exported') — the base's export_inner sends codec "web" to export.target@1, which has no "web" entry: {"outcome":"refused","code":"unknown_target","target":"web","codec":"web"} (or no_revision if the base refuses to present the lab)
probe.test.ts #172.4780d9da …: helpers.ts exportLab, expect(outcome).toBe('exported') — the same refusal, at the shipped export, before the planted one runs (whose scenario the base would answer with bad_input)
```

## Decisions where the issue leaves a choice

- **One test per criterion.** Criterion 7's planted export is judged inside its test by the same `check600` that must
  pass the shipped bundle, so the test fails on the base and on the planted program.
- **The bundle-hash comparison**: the receipt's file list against the written folder, the player file against
  `player.hash`, and the bytes the page actually requested against the list; every player-file failure names its path.
- **"Equal to the app's on the reference Mac"**: both sides run on the same reference Mac; the app's side is a new call
  `probe` shaped like the player's `probe()`, since no base call gives combined step hashes, both modules' checkpoint
  hashes and evaluated data per step.
- **Playing versus seeking**: playing is `play()` from the start to `ended`, read per step through `timeupdate`;
  seeking is setting `currentTime` mid-step after the run ended, in an order with backward and forward jumps.
- **"A run without the calls"**: a fresh page playing to `ended` with one `probe()` after the end.
- **Score and readout**: the score is the count of kicks read; a kick derives a world poke and a logic read from the
  same entry, so physics and logic both change with the track.
- **Reference Mac**: by hardware only (power and load don't change hashes).
