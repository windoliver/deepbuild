# Acceptance tests for #166 criterion 9's logic clause (blind redraft 3010-a)

Written blind for one clause of one criterion of issue #166 ("Water surfaces: closed-form waves, a mirror that ripples,
depth that tints"), from the issue's body, the design at base commit `3568465da1` ("Design: a logic-moved source is read
from the logic bake, only a live drag is refused, and the oldest-step rule (#3010)") and the code at that base, read only
to find surfaces. The job never saw an implementation change, a diff or a dispute. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

The criterion, `#166.59c5001c`:

> A buoyant body pushed by an input entry at 5 s gives the same pixel hash at 20 s seeked and played, its wake read from
> the physics output kept that far back; and a wake behind an item a logic array moves is refused at check, naming the
> item

Only the clause after "; and" is redrafted here, as the owner amended it through the design lines at the base: a wake
behind an item a logic array moves is read from the logic item's bake, holding the bake's oldest kept step for a sample
before it, and is no longer refused; only a wake behind an item a live drag moves is refused at check, naming the item.
The buoyant-body clause is not this suite's.

## What was read

- Issue #166, live (`gh issue view 166 --repo windoliver/deepbuild`): its Scope, Fields and criteria.
- `docs/canvas-primitives.md` at the base: Material: water (the wake sentences: samples at whole multiples of the
  document's frame interval through the chain a trail reads; "A wake behind an item a logic array moves reads it from
  the logic item's bake, holding the bake's oldest kept step for a sample before it, and one behind an item a live drag
  moves is refused at check, naming the item"); Particles `particles@1`: space and paths (the earlier-time chain, the
  oldest-step rule: a read before step 0 holds that step as a keyed source holds its first key; a source a live drag
  moves is refused at check, naming it); Marks in 3D: trail; Logic `logic@1`; Logic: checkpoints and bake; Logic:
  interpolated writes. `node scripts/design-section.mjs --issue 166` prints nothing at the base: the issue is closed.
- AGENTS.md (Proof). `scripts/proof-change.mjs` (`criterionId`), `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`:
  a twin's `lines.json`), `scripts/twins-lint.mjs`.
- To find surfaces only: `crates/deep-gpu-layer` (`main.rs`'s `--planted` names; `view3d.rs`; `trails.rs`, the planted
  `wake_keeps_last_frame`; `particles.rs`, a refused evaluation answered as `{"code", "reason"}` before any frame;
  `fed.rs`'s `settle`); `crates/deep-canvas-scene3d` (`water.rs`: `Wake`, `wake_times`, `dragged`; `trail.rs`:
  `path_at`, `oldest_step`; `scene/scattered.rs`: `program_any` refusing before evaluation); `crates/deep-canvas-motion`
  (`trail.rs`: `logic_moved`; `array.rs`: a driver var reads 0 before a logic array's first write).
- Helpers of other suites, imported read-only: `../166/helpers.ts` (the water material, the steep waves, the plate, the
  sky and sun), `../265/helpers.ts` (a logic program written as WebAssembly bytes and passed in `view3d`'s `assets`,
  the logic item, drivers or hold channels through the same steps, the scene document, `deep-gpu run`, the build), and
  through it `../449/helpers.ts` (`useBins`, `useDir`, the acceptance look). `265/ac3-wake-seek.test.ts` and
  `265/ac5-refusals.test.ts` were read for how a logic-moved wake and a live drag are driven.

Not read: `tests/acceptance/166/physics.test.ts` and the parts of `166/README.md` about it, any other
`*-redraft-3010*` folder, issue #3010's body, PRs #3026 and #4783, `known-failures/`, `scripts/known-failures.json`,
any other branch or worktree.

## Tests

`wake.test.ts`, one `deep-gpu` build (`cargo build --locked --bin deep-gpu`, in `beforeAll`, honoring
`CARGO_TARGET_DIR`).

The boat (`helpers.ts`, `boatDoc`): a 30 × 20 m lake plate whose material `lake-water` carries #166's steep waves, foam
at 0.6 and a wake behind `boat` over the last 8 s; a 24 s transport at 60 frames a second, drawn by `view3d` at 30 fps,
320 × 180.

| Test | What it proves |
|---|---|
| `#166.59c5001c a wake behind a boat a logic array moves is read from the logic item's bake, not refused: seeked and played it gives one pixel hash at 20 s and at 3 s, the one a boat hold channels move through the same steps gives` | The logic item `tow` (60 steps a second) writes `x` = −10 + 0.012 k and `z` = 3 − 0.008 k + 0.0000055 k² at step k, `hold`, and two drivers place `boat` there. Played from 0 s to 20 s in one process, and seeked to 20 s and to 3 s in fresh processes: no refusal, and one pixel hash at each time, seeked and played; and the frame seeked to each time equals the one drawn when hold channels move the boat through the same values at the same steps, which the base already reads at earlier times. At 20 s the wake's samples reach back to 12 s; at 3 s they reach 5 s before step 0, where the bake's oldest kept step must hold, as a channel holds its first key. |
| `#166.59c5001c a wake behind a boat a live drag moves is refused at check naming boat, and the same dragged boat with no wake is drawn` | The document control `steer` (`drag_along`, `class: document`) drags `boat` live, with no logic item: `view3d` refuses the document before any frame, and the refusal names `boat` (at the base it answers `{"code": "out_of_range", "reason": "items/boat"}`; the test reads any string of the reply naming the item). The same document with `wake: none` is drawn, so what is refused is the wake, not the drag. |

## Twins

Each twin is a line twin in `twins/<name>/lines.json`, its wrong lines laid over the base as `scripts/proof-runs.mjs`
lays them; `twins.json` names all five under `#166.59c5001c`. `TWINS-RUN.txt` holds each one's run.

| Twin | Wrong program | Fails |
|---|---|---|
| `logic-wake-refused` | `water::dragged` also refuses a wake whose item a logic array moves, naming it, as before the amendment | test 1: refused instead of read from tow's bake |
| `wake-keeps-last-frame` | the existing planted `wake_keeps_last_frame` turned on for every run: the wake's samples are those the frames this process drew kept, never the item's chain at earlier times | test 1: the frames seeked to 20 s and to 3 s differ from the ones played |
| `oldest-step-unheld` | `oldest_step` holds nothing for a logic-moved source, so a sample before step 0 reads the array before its first write | test 1: at 3 s the wake differs from the one a channel holding its first key draws |
| `dragged-wake-drawn` | `water::dragged` reads only trails' sources, so a wake behind a dragged item is drawn | test 2: drawn, not refused |
| `drag-names-no-item` | the refusal's path is `items`, naming no item | test 2: the refusal doesn't name boat |

## Run it

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
npm ci
scripts/lease node scripts/throttle.mjs build --wait 60 -- cargo build --locked --bin deep-gpu
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/166-redraft-3010-a --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/166-redraft-3010-a/tsconfig.json
rm -rf tests/acceptance/166-redraft-3010-a/node_modules
```

The last line removes vitest's cache after a `--root` run. At the base the run takes about a minute and a half once
granted: test 1 about 45 s, test 2 under a second.

It needs macOS's Metal device (`requireGpu`); off macOS the tests fail INCONCLUSIVE, never pass. Each test passes its own
one-hour timeout, which `--testTimeout` doesn't shorten. Every document, program and output goes to a temporary folder
deleted after each test; processes are started by `spawnSync` and end with their one answer line. The folder runs alone
through its `lane.json` (`binary`: it builds deep-gpu with cargo and runs it on the GPU).
