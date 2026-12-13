# Acceptance tests for #3523: a cold start makes its pipelines side by side

Written first, blind, from issue #3523 (title, labels and body; no comments), the design sections it links and base
commit `f982cff48a` (origin/main; its last merge is #5180), by a job that never saw the work. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #3523 through `gh issue view 3523`. The issues it names (#3444, #1903, #241, #64, #579, #2679) only as the
  base holds them.
- `node scripts/design-section.mjs --issue 3523`: `docs/canvas-primitives.md`, The cost model; Compile, validate and
  cache. `AGENTS.md`.
- `docs/spikes/3444/README.md`, `docs/spikes/3444/run.mjs` (its header, `cold`, `pipelinesOf`, `keep`),
  `docs/spikes/3444/probe/README.md` and the names of its three patches.
- For surfaces and conventions only: `tests/acceptance/3444/` (README, BASE-FAILURE.txt), `tests/acceptance/1903/`
  (file list), `docs/evidence/1903/`, `tests/acceptance/960/` (`twins.json`, `lane.json`, `helpers.ts`'s planted runs),
  `scripts/proof-change.mjs` (`TAG`), `scripts/proof-runs.mjs` (`twinsOf`), `scripts/benchmark.mjs` (`references`,
  `fingerprint`), `scripts/canvas-kit.mjs`, `scripts/lease`, `.cargo/config.toml`.
- Code, read-only: `crates/deep-gpu-layer/src/main.rs` (`--planted`, `bad_input`), `crates/deep-show/src/kit/mod.rs`
  (`KitCall::parse`, `judge_part`), `kit/goldens.rs` (`judge_golden`), `kit/fixtures.rs` (the golden case),
  `crates/deep-canvas-scene3d/src/module.rs` (the module's fixtures).
- The owner's surface brief for this job (its facts are restated below where the suite relies on them).

## Criteria

| ID | Criterion | Tests |
|---|---|---|
| `#3523.6617e8be` | With #3444's harness (`node docs/spikes/3444/run.mjs cold`, nothing kept), the every-pass scene's first settled frame on a reference Mac is at most half of main's read the same way on the same machine in the same hour (drafted; main read 3,223 ms). The harness's output on the merge base is kept beside it | `ac1-first-frame.test.mjs` |
| `#3523.b1b5129f` | The same run makes the same 46 pipelines by name as the merge base's, each once, and the device's own count of pipelines made equals the rows. A planted renderer that makes one pipeline twice fails, naming it | `ac2-pipelines.test.mjs`: the names, and the planted twin `pipeline_made_twice` |
| `#3523.d27783fa` | The every-pass scene's frames 0, 30 and 59 hash as on the merge base, and so does every golden of the scene3d kit. A hash that moves fails, naming the frame | `ac3-hashes.test.mjs`: the frames, and the kit's goldens |
| `#3523.15c2e292` | The second open in the same process still makes 0 pipelines, and no pipeline is made on the UI thread. A planted warm-up that compiles on the UI thread fails, naming the thread | `ac4-ui-thread.test.mjs`: the opens and threads, and the planted twin `warm_up_on_ui_thread` |

IDs are the first 8 hex characters of the SHA-256 of each checkbox's text, trimmed, whitespace collapsed, `- [ ] `
dropped.

## How to run

From the root of the checkout under test, one file at a time:

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- node --test tests/acceptance/3523/ac2-pipelines.test.mjs
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- node --test tests/acceptance/3523/ac4-ui-thread.test.mjs
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- node --test tests/acceptance/3523/ac3-hashes.test.mjs
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- node --test tests/acceptance/3523/ac1-first-frame.test.mjs
```

Each needs a Mac with Metal, the rust toolchain, the crates of `Cargo.lock` and `wgpu`, `wgpu-core` and `wgpu-hal`
30.0.1 in `~/.cargo/registry/src`, and `git` with `origin/main` fetched. No network (`--offline`).

What a run does:

- **The two trees.** The merge base is `git merge-base HEAD origin/main`; the change is the working tree, committed or
  not. The merge base is exported with `git archive`; the change, when it differs from the merge base outside this
  folder, is exported by copying every file `git ls-files -c -o --exclude-standard` lists. When it doesn't differ, the
  merge base's export and builds serve both sides. Exports and builds are kept under `<tmp>/deep-3523/<key>/`
  (`<tmp>` is the system's temporary folder), `<key>` the merge base's commit or `change-<16 hex>` of the change's
  diff and untracked files, so the files of the suite share them.
- **The probe build.** A second export of each tree takes the three `[patch.crates-io]` lines of
  `docs/spikes/3444/probe/README.md` in its `.cargo/config.toml`, pointing at copies of the registry's crates patched
  with the tree's own three patches, and builds `cargo build --release --offline -p deep-gpu-layer --bin deep-gpu`
  under `scripts/lease` with a `CARGO_TARGET_DIR` of its own. The repository's own config is never touched.
- **The cold run.** `node docs/spikes/3444/run.mjs cold --bin <deep-gpu> --commit <40 hex> --out <file>`, nothing
  kept, 1280 × 800, run from the merge base's export, so the harness and its scene are the merge base's on both sides.
  A planted run hands the harness a wrapper as `--bin` that runs `<deep-gpu> run --planted <name>`.
- **The kit.** `ac3-hashes.test.mjs` builds `deep-show` (debug, as `scripts/canvas-kit.mjs` does, plus `--offline`)
  from each plain export and sends it `{"call": "kit", "modules": ["scene3d"], "parts": ["fixtures"]}` with the
  default backends, no ledger. A golden is a case of the scene3d module that carries `golden`; its hash is
  `golden.digest`, keyed by fixture, case and backend.
- **The kept outputs.** `ac1-first-frame.test.mjs` writes `cold-merge-base.json` and `cold-change.json`, each with its
  `.probe.jsonl`, into a new `<tmp>/deep-3523-cold-*` folder and prints its path as a test diagnostic: the PR copies
  both into `docs/evidence/3523/`.

## The surface under test

From the issue, the design and the owner's brief:

- #3444's harness `cold` output: `first_settled_ms`, `pipelines_made`, `pipelines[]` (`name`, `label`),
  `same_process.pipelines_made`, `frames[]` (`frame`, `pixel_hash`), `load`, `machine`, `adapter`, `started`,
  `ended`, and `probe.path`, the probe's rows beside the output. The harness refuses when the probe's count and the
  device's differ.
- Each probe `create` row's `kind` and `thread`. The UI thread is the process's main thread of `deep-gpu run`, which
  the probe names `main`.
- `deep-gpu run --planted pipeline_made_twice`: the fresh open makes `scene3d.sky`'s pipeline a second time, the
  device counts both and the run completes. `deep-gpu run --planted warm_up_on_ui_thread`: the open's warm-up makes
  its pipelines on `main`.
- The scene3d kit's goldens as `deep-show run`'s `kit` call reports them.
- A reference Mac is one of `scripts/benchmark.mjs`'s `references`, matched on model, chip and memory.

Chosen by this suite (an implementer meets these, or disputes them through a redraft):

- The 46. At this base the every-pass scene's fresh open makes 48 pipelines, not 46: #3444's 46 names
  (`docs/spikes/3444/out/cold-main.json`, read from the merge base's export) and `draw_count` and
  `scene3d.shadow [mesh_vs+local_shadow_fs]`, added on main after #3444's reading. A literal 46 fails every tree, so
  the check holds both readings of the criterion: every one of #3444's 46 names is made by the merge base and by the
  change; the change makes every name the merge base makes and no other, each once; each label is made as many times
  as on the merge base; the change's `pipelines_made` equals its rows and the merge base's count. A failure names the
  label (for the twin, `scene3d.sky is made 2 times in the fresh open, and 1 on the merge base`). This reading is the
  suite's, for the owner to confirm.
- Every pipeline `create` row the kept probe rows hold, the whole process's and not only the fresh open's, names a
  thread that isn't `main`; there are at least 46; the failure reads `<label> is made on the thread main, the UI
  thread`.
- AC1's reading order and window: the merge base's cold run, then the change's, one each, never retried; the span from
  the merge base's `started` to the change's `ended` is at most one hour; both runs on one machine (model, chip,
  memory, macOS build); off a reference Mac, without Metal, or without a load it is BLOCKED. The ratio is the change's
  `first_settled_ms` over the merge base's, at most 0.5.
- The kit's comparison: every golden the merge base judges has the same digest on the change and none is new. At the
  base the scene3d module's fixtures declare no pixel check, so the set may be empty on both sides; the test prints
  the count. A kit reply with no scene3d module or no fixtures part is BLOCKED.
- The cache folder `<tmp>/deep-3523/` and the run folders `<tmp>/deep-3523-<what>-*`.
- `twins.json` maps each criterion to the `--planted` names above, which are switches of `deep-gpu run`, not twin
  folders.
