# deep-logic

## What it is for

The logic module, `logic@1` (#531, #532, #534; design: The logic module): a logic item's program, by hash, checked and rewritten by sandbox@1 in the role `logic` and stepped at its own rate, with its read and write regions, its step seed, traps that freeze only its item, checkpoints, restores, bakes, goldens, `logic.determinism`, `logic.budget`, saves the viewer opens, refuses or migrates (#534, Saves), and (#544) the occurrences it emits: its `emits` kinds, copied from the emit region at `emits_at` after each step into its occurrence list. The `deep-logic` binary serves it as JSON lines, one reply per line, and is the proof surface the #531 and #532 acceptance READMEs name. deep-show steps its world on the transport's clock in a live play, and bakes a document's logic items into the occurrence lists Spawn and motion read. `web/logic.mjs` is the web player's runtime for the same rewritten bytes.

## Where new code goes

- `src/piece.rs`: a piece's logic items and their check; `src/world.rs`: the steps, regions, seeds and traps.
- `src/checks.rs`: `logic.determinism`; `src/budget.rs`: `logic.budget` and its calibration programs; `src/judder.rs`: `logic.judder`, an issue at check (#545); `src/live.rs`: a live view with no bake, its open span and what a frame draws.
- `src/module.rs`: the `logic` canvas module, whose one entry fills the core's `column.source@1` with each item's arrays as `<logic>.<name>` (#535); `Record::arrays` in `src/world.rs` bakes them, each step's changes with the ranges `handed` gives the column view.
- `src/clock.rs`: the first-party `clock` source (#833), `reading:clock`: a clock script's readings on a check's track, and the host's clock recorded in a live session.
- `src/lines.rs`: source lines through a program's debug sidecar; `src/saves.rs`: save files, written whole, opened, refused and migrated.
- `src/pages.rs`: world pages (#211): the `pages` field, the page store (memory, then disk), moves before a step, write-backs by hash, the page map and its root, the move queue, the `pages` and `pages_full` traps, and what checkpoints and saves keep of them.
- `src/piece/emits.rs`: an item's `emits` (#544, #293): each kind's fields, its cap a step and whether its rows carry an offset in the step, and a row as the occurrence list holds it.
- `src/piece/fires.rs`: an item's `fires` (#194, #1834): its fire region, cleared before a step and read after it; `src/module/tuning.rs`: `logic.tuning`, a catalog's tuning rows moved and the two bakes compared step by step.
- `src/programs.rs`: a pack's `programs` at `pack_check` (#413): each carried at its asset and admitted only once its fixtures bake to their expected arrays and pass `logic.determinism`.
- `src/roads.rs`: `roads@1`'s item field (#1269): `roads/fields.rs` reads and refuses it, `roads/network.rs` lays lanes and connectors on the street lines, `roads/table.rs` writes the table the library reads, and `roads/judge.rs` holds the kind rules over a run's arrays.
- `src/train.rs`: the train job's calls (#4285): a piece opened for training, its episodes on a frozen table, the learner and the policy it writes, each episode stepping the worlds `deep-train` hands it beside the piece (#5923), as `play.rs` steps a play's; `src/trained.rs`: a policy bot in a run, refused before any step when it reads a hidden name or trained on a seed the check plays.
- `src/lib.rs`: the JSON calls, bakes and bake keys; `src/golden.rs`: a golden's runtime digest, which is the seal's of the logic and sandbox modules this runner holds (#1920); `src/main.rs`: the command line and `--planted`.
- The browser's runtime goes in `web/logic.mjs`; it has no turn clock yet, so `web_plan` refuses `clock: on_input` by name. The acceptance tests are in `tests/acceptance/531`, `532`, `534`, `544`, `545` and `293`.

## What it may import

`deep-canvas` for a step rate's step length and the canvas module's manifest and registry entry, `deep-canvas-physics` for the navigation graph, `deep-canvas-marks` for a tile map's terrain and `deep-canvas-geo` for a road's lines and their projection, which its manifest names as physics, marks2d and geo, optional, `deep-canvas-sandbox` for the check and the rewrite, `deep-sandbox-wasmtime` for the pinned engine's version and the web runner, `wasmtime` at `=49.0.5` and `wasmparser` at the versions those two pin, `addr2line` and `gimli` for source lines, `wat` for the calibration programs, `deep-cpu-time` for thread CPU time, `deep-catalog` for a catalog's tuning rows by hash (#194), `deep-policy` for a trained policy's step, learner and seeds (#4285), `libc` for the host's UTC offset (#833), and `base64`, `serde_json` and `sha2`. Like deep-sandbox-wasmtime it is outside the canvas lint's scope: every value a check reads is what the rewritten program computes, never this crate's own arithmetic.

## Deviations

None.
