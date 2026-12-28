# Blind redraft for #166.59c5001c, its logic clause, as #3010's design lines amend it

Criterion 9 of issue #166 ("Water surfaces: closed-form waves, a mirror that ripples, depth that tints"), ID
`#166.59c5001c`:

> A buoyant body pushed by an input entry at 5 s gives the same pixel hash at 20 s seeked and played, its wake read from
> the physics output kept that far back; and a wake behind an item a logic array moves is refused at check, naming the
> item

This folder redrafts only the clause after "; and". The owner amended it through the design lines at the base commit
`3568465da1` ("Design: a logic-moved source is read from the logic bake, only a live drag is refused, and the
oldest-step rule (#3010)"): a wake behind an item a logic array moves is read from the logic item's bake, holding the
bake's oldest kept step for a sample before it, and is no longer refused; only a wake behind an item a live drag moves is
refused at check, naming the item. The tests hold the clause as so amended. The buoyant-body clause is not tested here.

Written by a job that saw only the issue, the design and the base commit, never an implementation change, a diff or a
dispute.

## What was read

- Issue #166, live with `gh issue view 166 --repo windoliver/deepbuild`.
- `docs/canvas-primitives.md` at the base: Material: water (the wake sentences); Particles `particles@1`: space and paths
  (the earlier-time chain, the oldest-step rule, the live drag); Marks in 3D: trail; Logic `logic@1`; Logic: checkpoints
  and bake; Logic: interpolated writes. `node scripts/design-section.mjs --issue 166` answers BLOCKED for a closed issue,
  so the sections were read by name.
- AGENTS.md (Proof), `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`), `scripts/twins-lint.mjs`,
  `scripts/alone-lint.mjs`, `scripts/proof-change.mjs` (`criterionId`).
- To find surfaces only: `tests/acceptance/166/helpers.ts` (the water material, the plate, the harbour's items),
  `tests/acceptance/265/` (README, `helpers.ts`: logic programs as WebAssembly bytes passed as `view3d`'s `assets`,
  drivers that read a logic item's arrays, the hold-channel twin, the `drag_along` control; `ac3-wake-seek.test.ts` and
  `ac5-refusals.test.ts` for how a seek and a refusal are read), `tests/acceptance/449/helpers.ts` (`useBins`, `runGpu`,
  `framesOf`), and in `crates/`: `deep-canvas-scene3d/src/water.rs` (`dragged`), `trail.rs` (`path_at`,
  `oldest_step`), `scene/scattered.rs` (where the drag refusal runs), `deep-gpu-layer/src/trails.rs` (`plant_wake`) and
  `main.rs` (the `--planted` names).

## The surface under test

`deep-gpu run`'s `view3d` (#378, #380's `from`, #537's `assets`): the binary that runs a document's logic items, draws
the water and its wake, and answers a document it refuses with a reply carrying a `code` before any frame. That refusal is
read as the check's. Nothing here is new surface: every call and field is one the suites above already use.

The fixture is a harbour (`wake.test.ts`, `harbour`): a 24 × 16 m lake plate `lake` whose material `harbour-water`
carries #166's four lake waves and `wake: {item: "boat", span: 8}`, and a white box `boat`, seen from above at
320 × 180, 30 fps, a 24 s transport at 60 frames a second. The boat is moved one of three ways:

- `logic`: the logic item `sail` (60 Hz, `hold`) writes `x` = −6 + k ÷ 120 and `z` = 2 − 0.0015 k + 0.0000006 k² at
  step k, and two drivers place the boat there (a var `"sail.x"`, `"sail.z"`).
- `channels`: hold channels keyed at every step's time with the very values the program writes, a chain whose earlier
  places need no logic bake. Same title and ID, and the logic item is still there, so the two documents differ only by
  what moves the boat.
- `dragged`: the document control `tow`, a `drag_along` whose handle is the boat, a live drag.

## Tests

| Test | What it proves |
|---|---|
| `#166.59c5001c a wake behind a boat a logic array moves is read from the logic item's bake, not refused: at 3 s, its span reaching before step 0, and at 20 s, the frame sought equals the frame played, equals the boat moved by hold channels through the same steps, and differs from the lake without its wake` | The logic-moved wake is drawn, not refused. At 20 s and at 3 s (where the 8 s span reaches 5 s before step 0, so the oldest-step rule holds step 0 for those samples) the frame opened by a seek in a fresh process equals the frame played from 0 s in another, so the wake isn't kept from drawn frames; both equal the hold-channel twin's frame, so the wake reads the places the bake holds at its samples, step 0 before t = 0 as a keyed source holds its first key; and the lake without its wake draws other pixels, so the wake is in what's compared. |
| `#166.59c5001c a wake behind a boat a live drag moves is refused at check, naming the boat` | The dragged boat's harbour is refused before any frame, and the refusal names `boat`: its `path` or `reason` is `items/boat` (or a path below it), or its `ids`, or an issue's, hold `boat`. At the base the reply is `{"code":"out_of_range","reason":"items/boat"}`. |

Each failure is a sentence naming the material `harbour-water`, the item `boat` and, for a frame, the time.

## Run

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
npm ci                                   # once, in a fresh worktree
scripts/lease node scripts/throttle.mjs build --wait 60 -- cargo build --locked --bin deep-gpu
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/166-redraft-3010-b --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/166-redraft-3010-b/tsconfig.json
```

The file builds `deep-gpu` in `beforeAll` (`cargo build --locked --bin deep-gpu`, honoring `CARGO_TARGET_DIR`) and
copies it out of `target/debug`; each test passes its own one-hour timeout. Off macOS, or where a reply says
`unsupported_platform`, a test fails `INCONCLUSIVE`, never passes. `lane.json` runs the folder alone: it builds a cargo
binary and draws on the GPU.

## Twins

The base already holds the amended behavior, so both tests pass there (`BASE-RUN.txt`). Each is held to wrong programs
kept as line twins in `twins/<name>/lines.json` and named in `twins.json` (`TWINS-RUN.txt`: each built into its own
target folder from a `git archive` of the base with the lines laid, and the suite run against it):

| Twin | The wrong program | Fails |
|---|---|---|
| `wake-keeps-last-frame` | `deep-gpu-layer/src/trails.rs`: #265's planted `wake_keeps_last_frame` runs with no `--planted`: a wake's samples are those the last frame this process drew kept, and the item's place at t; it never reads the bake at earlier times | the first test: the frames sought differ from those played |
| `oldest-step-not-held` | `deep-canvas-scene3d/src/trail.rs`: a sample before step 0 of a logic-moved source reads the chain at its own negative time instead of holding step 0 | the first test, at 3 s |
| `logic-wake-refused` | `deep-canvas-scene3d/src/water.rs`: a wake behind an item a logic array moves is refused at check, naming it, as before the amendment | the first test: the wake is refused instead of read from the bake |
| `drag-wake-let-through` | `water.rs`: the live-drag check reads trails only, so a wake behind a dragged item is drawn | the second test: drawn instead of refused |
| `drag-refusal-names-no-item` | `water.rs`: the live-drag refusal names no path | the second test: refused without naming `boat` |
