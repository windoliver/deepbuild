# Acceptance tests for #4372: a typed document arena in place of JSON values as the live canvas IR

Written first, blind, by a job that saw only issue #4372's body (its evidence-status note, Scope, five criteria and
Proof), the design sections it links (`node scripts/design-section.mjs --issue 4372`: The path grammar, The cost model,
Numbers version 0 has to hold) and the base commit `6db2698b7` (main). No implementation existed. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

Read at the base for surfaces only: `crates/deep-canvas/src/main.rs` (`canonical`, `apply`, `merge`),
`crates/deep-canvas/src/document/shape.rs` and `canon.rs`, `crates/deep-show/src/frames.rs` (the `frames` call's
`allocs`, counted by `counting.rs`), `crates/deep-show/src/hub.rs` (the `footprint` call),
`crates/deep-gpu/src/footprint.rs`, `scripts/canvas-lint.mjs` and `tests/canvas-lint.test.mjs`,
`scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`), `scripts/throttle.mjs`, `scripts/lanes.mjs`,
`benchmarks/canvas.mjs`, `benchmarks/game-state.mjs`, `benchmarks/physics.mjs`, `benchmarks/drop.mjs`, issues #3903
and #4305, and the suites `tests/acceptance/96`, `389`, `2660` (`ac7.mjs`), `3016`, `379`, `4420`.

## Run them

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/4372/ac1-canonical.test.mjs
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/4372/ac4-lint.test.mjs
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/4372/ac2-heavy-scene.test.mjs
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/4372/ac3-peaks.test.mjs
npm ci && npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/4372/ac5-suites.test.mjs
```

Every cargo build, clippy run and cargo test inside these files asks the throttle for a build or test grant with
`--wait 60`; ac2 and ac3 take their readings under a `timed` grant through `measure.mjs`. A grant that doesn't come
fails the test with `INCONCLUSIVE: no … grant`, never a pass. Builds use `CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`
and the checkout's own `target/` (or `CARGO_TARGET_DIR`). `lane.json` runs the folder alone.

`record-base.mjs` wrote `fixtures/base-canonical.json` on the merge base with that base's `target/debug/deep-canvas`:
`node tests/acceptance/4372/record-base.mjs`. It is the merge base's recorded output; never rewrite it on the change.

## Criteria to tests

Each ID is `#4372.` and the first 8 hex of the SHA-256 of the criterion's text, trimmed, white space collapsed
(`criterionId` in `scripts/proof-change.mjs`).

| ID | Criterion | Tests | Wrong program each fails on |
|---|---|---|---|
| `#4372.0a8577db` | Canonical bytes and revision hashes of every fixture document match the merge base; a planted arena that drops or reorders an unknown kind's fields fails the roundtrip test | `ac1-canonical.test.mjs`: every document in the seven canvas suites' JSON files and in `fixtures/documents/` through `deep-canvas canonical`, against `fixtures/base-canonical.json`; the unknown items of `unknown-kinds.json` through `deep-canvas apply` and `merge`, byte for byte in their saved key order, with the merge base's hashes | `deep-canvas <apply|merge|canonical> --planted unknown_field_dropped` and `--planted unknown_fields_reordered`: the roundtrip test must report the unknown item |
| `#4372.b49eb497` | heavy.scene: p95 patch apply < 0.5 ms, 10k merge < 25 ms, heap growth ≤ 4 MiB, 0 allocations a frame after warm-up | `ac2-heavy-scene.test.mjs`, readings from `measure.mjs heavy` | The merge base (JSON values cloned per patch and undo), which the criterion's "drops under" names |
| `#4372.7fb08c63` | #3903 and #4305 peak under 200 MB resident | `ac3-peaks.test.mjs`, readings from `measure.mjs drop` and `measure.mjs fed-instancer` | The merge base: #4305's first reading was 262 to 316 MB; #3903 read 3.2 GB |
| `#4372.e9e5daa7` | canvas-lint fails `serde_json::Value` or `json!()` in `eval`, `frame`, `view3d`, `marks2d`, `bake::read` | `ac4-lint.test.mjs`: a throwaway workspace whose canvas crate plants one use in each of the five modules; its twin keeps them typed | A lint that misses a module fails the first test, naming it; a lint that refuses serde_json outside the hot path (the crate's `ingress` module) fails both |
| `#4372.b8be4e29` | #96, #160, #372, #386, #389, #1921, #2660 pass unchanged | `ac5-suites.test.mjs`: each folder's files are the merge base's blobs (no file added or gone), then every test the lanes run from it passes | Each suite's own planted programs, which its tests fail inside the run; an edited suite fails the unchanged check before anything runs |

## Surfaces the implementation adds

| Surface | Shape | Meaning |
|---|---|---|
| `deep-canvas <subcommand> --planted unknown_field_dropped` | the flag after `canonical`, `apply` or `merge` | The arena drops one field (a param or a top-level field) of each item of an unknown kind when it writes the document back |
| `deep-canvas <subcommand> --planted unknown_fields_reordered` | the same | The arena writes each unknown kind's item back with its fields in another order than saved (sorted, say), values kept |
| `timing.apply_ms` on a `deep_show` patch or undo reply | `deep-show run`, a `deep_show` call with `patch` (or `undo`) and `include: ["timing"]` | Milliseconds from the call's arrival to its revision committed: the patch's check, rebase and apply on the live document, not the reply's JSON |
| The canvas lint's hot-path rule | `node scripts/canvas-lint.mjs --root <workspace>` | In every scope crate, a `serde_json::Value`, a `json!` (either path form) or an import of either in a module named `eval`, `frame`, `view3d`, `marks2d` or `bake::read` (a file `src/<name>.rs`, `src/<name>/…`, or `src/bake/read.rs`) is a finding, `FAIL canvas-lint: <crate>/<file>:<line>:<col> …`, at a line that names it |

The planted names are reachable only by passing the flag; the shipped program never reads one set.

## Readings where the issue leaves a choice

- **"Every fixture document"** is every JSON value, at any depth up to three, that has a numeric `format` and an
  `items` object, in the JSON files of the seven suites the issue names and in `fixtures/documents/` (two of ours:
  unknown kinds in two writers' layers with fields in no sorted order, NFD text, a 14-digit integer, nested arrays of
  objects; fractional order keys `a0`, `a0V`, `a0V2`, `a0V4`, `a0V8`, `Zz`, `b00001`, `a0G`; the scene is canonicalized only, since
  the kernel binary has no scene3d module to apply to it). Vendored files are skipped. A
  document that is gone, new or edited since the merge base is BLOCKED, never compared. The canonical answer kept is
  the SHA-256 and length of `bytes` and the reply's `sha256` (or the refusal itself).
- **"The roundtrip test"** is the second test, on `unknown-kinds.json`: `apply` by alpha of a value patch to its
  `test.slab@3` (a kind the kernel binary knows; `rect@1` and the 3D kinds are module kinds it refuses to patch), and a
  clean `merge` of alpha's and your edits to known items; each unknown item comes back as saved, its fields in their
  saved order, and each reply's revision hash is the merge base's.
- **heavy.scene** is built at run time from the design's text: two writer layers; 8 `mesh.asset@1` items, each its
  own 100,000-triangle glTF (a 250 × 200 grid) placed once, four in each layer; 9,992 `mark.box@1` placements, 4,996
  in each layer; 4 materials each with a 2,048 × 2,048 px RGBA8 PNG map; 4 suns; a camera; one channel that slides a
  box over 60 s, so every frame evaluates something. 10,000 placed items, 10,009 in all. Assets go to a temporary
  evidence store.
- **p95 patch apply** is the p95 of the 200 patches' `timing.apply_ms` in one `deep-show run`, one value a run.
- **10k-item merge** is `deep-canvas merge` of two writers' revisions of heavy.scene (each moving 200 of its own
  boxes) over the scene itself, per merge, as #96's budget test reads it: (six merges − one) ÷ 5, the process's
  reading of its JSON line included, as that budget included it.
- **Live heap growth** is the `footprint` call's heap (its unnamed heap plus the gauges it names on the heap) after
  the 200 undos less before the first patch, in MiB, in one run.
- **Zero allocations a frame** is the `frames` call's `allocs` (deep-show's counting allocator) for 120 frames, frames
  60 to 119; every one must also report `ran` > 0. This is a count, judged on any machine. `frames` runs only on a
  session's revision, and at the base a session's `deep_show` refuses writer layers (`unknown_field` at `layers` and
  each `layer`), so the frames run on heavy.scene's one-writer copy (`soloScene`: the same 10,009 items, the same
  channel, no layers), shown by alpha after the undos in the same process.
- **Timing and memory limits** are judged by `judgeLimit` in `scripts/benchmark.mjs`: five runs after a warm-up,
  PASS when all five are within the limit, FAIL when all five are over it by more than the margin, otherwise and off
  a fit reference Mac INCONCLUSIVE, which fails. A loaded run (under one core idle) is INCONCLUSIVE.
- **#4305's bake** is `crates/deep-play/examples/play_bake.rs` in release on `benchmarks/drop.mjs`'s scene at 10 s
  (1,200 steps), as the `physics-play-bake` budget task runs it, its peak by `/usr/bin/time -l`.
- **#3903's fed instancer** is `benchmarks/game-state.mjs`'s own workload (`canvas-game-state`), run through its
  exported `gameState` with release builds, the peak by `/usr/bin/time -l` of its `deep-gpu run`, which draws 30
  frames of the 100,000-slot instancer the `crowd` program feeds (and the fog overlay beside it).
- **"Pass unchanged"** is read against the merge base with `origin/main`. "Every test the lanes run" is the folder's
  vitest files less those `scripts/lanes-lists.mjs` lists `byHand` (96's `commit`, `proof` and
  `undo-ac9-first-draft`, 2660's two `ac7` files) or `redrafted`, and every `[[test]]` a crate's `Cargo.toml` wires to
  a file in the folder (2660's `.rs` files). A skipped test, or one whose message starts `INCONCLUSIVE`, is no pass.

## Not asserted

- "Zero JSON marshaling between logic/physics and view3d" and "binary columnar transfer": the criterion's how; the
  peak memory is what is read.
- The Scope's types (`ItemId`, `Symbol`, `UnknownBag`, `FieldDelta`, `ColumnSlice`), the `json!()` count across the
  workspace, and the dev profile's `opt-level` settings: no criterion names a reading of them.
- The light twin, the device's allocated size and CPU per step from the design's heavy.scene limits: not in the
  issue's criteria.
