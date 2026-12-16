# 0053: The example ladder

Status: accepted (#945). The design says what the ladder is under Five ways in (the agent-tools paragraph); the decisions below are the ones written nowhere else.

## Where an example lives

- **A ladder example is a gallery example with a name.** `crates/deep-show/gallery/gallery.json`. Its entry carries `name`, `steps`, `golden`, `goal` and `bot` beside #412's fields, and its document, its logic source and the assembled program sit beside the index, the program under the source's name with `.wasm`. An entry with no `name` keeps #412's rule.
- **Lines are counted on the stored bytes.** `crates/deep-show/src/kinds/ladder.rs`, `lines`. The line feeds of the document plus those of the source. An entry over 200 is no row: the listing names it under `refused` with its count.
- **What an example uses is read from its bytes.** `uses`. Each distinct `kind` of its document's items, and each export its stored program imports from `lib:<interface>` that a first-party interface declares. The grade is 1 for at most 3, 2 for at most 6, 3 for at most 10 and 4 for more, and a grade written in the index is never served.
- **An installed example's assets come with it.** `crates/deep-show/src/kinds/ladder_files.rs`, `keep`. A document shown names its assets by hash; one the evidence store lacks and the installed gallery holds is put in the store first, so an example read from `deep_kinds` shows as it is.

- **Every example draws on a stage with a caption.** A light `stage` rect behind the marks and a `caption` text naming what to do, so each example reads on its own and exports as a film: the export's film.blank check refuses a film whose frames are one flat luma window, as small marks on a white page are.

## The library examples

- **One example a first-party interface, its exports called from its own source.** `logic_07` to `logic_17`; `logic_18` uses world.cells@1, a kind of the logic module the first twelve don't use, its four cells documents of their own beside it. `logic_19` calls nav.lib@1 (#5084), its graph the navlib pack's L corridor, an asset the pack already holds. `logic_20` calls bt@1 and perceive.lib@1 (#1805), its tree the behave pack's guard tree, and answers its own sight rays as clear, since it has no world to cast them in. `logic_21` calls circuit@3 (#5620): circuit@2's board, its lamps lit by the volts across them, read from the nodes' rms phasors. A library example's program imports its interface by name, `lib:<name>@<major>`, and its logic item links the library that implements it; the source is assembled into a relocatable object, kept beside it as the first examples' programs are. The mods.lib@1 and sense.lib@1 examples play their pack's own script of calls, one batch a press, since those interfaces take their tree and their plate from data assets.
- **Four reference libraries in a pack of their own.** `packs/references-1.0.0`, written by `scripts/references-pack.mjs`. physics2d.lib@1, physics2d.lib@2, fsm@1 and nn.mlp@1 shipped with fixtures and planted libraries and no library a piece could link, so no example could call them. `physics2d_ref`, `physics2d2_ref`, `fsm_ref` and `mlp_ref` follow each interface's rule in WebAssembly text and pass its fixtures; `physics2d2_ref` is the text physics2d.lib@2's pack makes its planted libraries from, with none of their faults. `packs/interfaces-1.0.0` is unchanged, since #3612 pins its check.
- **tiles.lib@1 has its own example, and logic_19 is counted again (#5662).** `logic_22_dig` calls tiles.lib@1's `fill` at init and `retile` for each cell it digs, linking `tiles.masks`; its tile table is the asset the check builds from the item's `tiles` field, so it holds no data asset of its own. It is numbered 22, since #5620 takes `logic_21`. `5632d97cda` relinked `logic_19_dash` and left `gallery.json` naming its old bytes, so the ladder refused it and counted none of its nav.lib@1 calls; its entry now names its stored bytes. Proof: `tests/acceptance/5662/`.
- **A logic item's `lanes` and `separation` are fields of the kind.** `crates/deep-logic/src/module.rs`, `PARAMS`. The logic check read both and the kind declared neither, so a document that held one was refused before the check ran.
- **A lane graph's floor paths go with the piece.** `crates/deep-logic/src/play.rs`, `piece_of`. A document's piece held its logic items only, so a lanes item's `graph.paths` named nothing; the path@1 items a lanes item names are now part of it, as their verbs and points.

## The data examples

- **Five data examples, one or more for each kind of data.** `data_01` to `data_05` (#1978): mark sets, scales and an axis over a logic array, a hex atlas board, a grid image, a vector field over two scales, and 3D axes. `deep_kinds coverage` with `part: data` counts the `kind@1` entries the data module owns; the build feature `test-data-ladder-kind` adds `data.unused@1`, which no example uses.
- **The 3D example draws on its sky, and its walker is an arrow.** `data_05_saddle` is a scene, so its stage is a `sky@1` and it has no caption. The corpus run's object-ID frame is drawn by the 2D renderer, which can't draw scene3d's point marks, so the walker is a second `vector_field@1` on the axes, one upright arrow, beside the slope's field across the plane. scene3d draws a kind as marks wherever its module sealed a marks fill, so a field on 3D axes draws without being named in the core's list of filled kinds.
- **A sources list with no fetched file lists nothing.** `data_01_harvest`'s `sources@1` names the bars, whose numbers are the game's own, so the list has no row.

## The cells examples

- **Four cells examples, each a game whose rules write the grid.** `cells_01` to `cells_04` (#1979): a dungeon run to the stairs, a Life field seeded from a slider, a snake that eats fruit and a board flooded from its corner. The cells module has one kind, `cells@1`, and each example draws it as a logic grid: one i32 a cell, glyph and roles packed in the value. `deep_kinds coverage` with `part: cells` counts it; the build feature `test-cells-ladder-kind` adds `cells.unused@1`, which no example uses.
- **What must read as a block is a background.** The hero, the stairs, the snake and the fruit fill their cells with a role, and their glyphs sit on top, so each still reads where a glyph is small.
- **The golden frame doesn't see the grid.** The corpus run's object-ID frame is drawn by the 2D renderer, which has no cell grid, so each cells example's frame holds the stage and the caption only and the four frames hash alike. The golden's deep hash carries the grid's values.

## The motion examples

- **Four motion examples, the game's occurrences starting the motion.** `motion_01` to `motion_04` (#1977): clips placed `start_on` a logic item's occurrences, eased keys and drivers, a spring, a `cues@1` opening, a ping-pong placement, an `arrange@1` set and clips whose path keys grow a stem, its leaves and a flower. `deep_kinds coverage` with `part: motion` counts motion's two `kind@1` entries, `arrange@1` and `cues@1`; the build feature `test-motion-ladder-kind` adds `motion.unused@1`, which no example uses.
- **The arrange example is a scene.** `arrange@1` places solids, items with a three-number `size`, so `motion_03_crane` draws `mark.box@1` items on a `sky@1`, with no caption. The corpus run's object-ID frame leaves out every kind the 2D renderer refuses as `module_missing`, and what hangs from those items, so a scene's golden frame holds what 2D draws.
- **A driver may call `ease` by name.** `crates/deep-canvas-motion/src/view.rs`, `steps`. Motion's own driver ops read every name as a var, so `ease(in_out_cubic, x)` was refused; a driver that calls `ease` or `table` compiles through the core's expressions.
- **A clip's path keys draw.** `crates/deep-canvas-motion/src/program.rs`, the placements' writes. A document's path channel gave its field the keys' structure and a clip's didn't, so a placed clip wrote flat points no renderer drew; a placement now gives it, and a second clip on the same path whose keys differ in points is refused as `bad_type`. A placement wrote at most four numbers of a channel, through a four-wide buffer, so a clip's path moved its first two points only; it writes the channel's whole width.

## The effects examples

- **Four effects examples, one or more for each kind of effects.** `effects_01` to `effects_04` (#1071): a `gpu.material@1` operator reading a logic array colors the forge's ingot, a `gpu.pass@1` grades the dusk frame toward night by the clock, a `paint.layer@1` folds the graffiti game's splats onto its wall, and a `gpu.compute@1` writes the aurora's band heights that a second `gpu.pass@1` reads as storage. `deep_kinds coverage` with `part: effects` counts the effects module's four `kind@1` entries; the build feature `test-effects-ladder-kind` adds `effects.unused@1`, which no example uses.
- **A material operator reads its logic array in every frame scene3d evaluates.** `crates/deep-canvas-scene3d/src/arrays.rs`, `operator_inputs`. Only the GPU layer's view filled a scene's `op_arrays`, so deep-show's frames and exports drew an array input at its default; scene evaluation now reads each `from.array` input of a material operator from the logic bake at the frame's time.
- **Paint layers draw wherever scene3d draws.** `crates/deep-scene3d-render/src/inset/paint.rs`. The fold lived in the GPU layer's proof binary, so no frame deep-show drew showed paint; it moved to the scene3d render crate beside the insets it draws as, the GPU layer's view calls it as before, and deep-show folds a document's layers over each 3D frame it evaluates (`Gpu3::paint`), opening them again when the layers or their stamps change.

## The net examples

- **Four net examples, one or more for each kind of net.** `net_01` to `net_04` (#1074): a tug of war in lockstep whose rules move the knot by each entry's player, a sprint at a rollback window of 8 that refuses a stride sooner than 6 steps after the player's last, a buzzer room of one to four players whose logic item names its `open` and `finish` arrays, and a vault hall on `net.server@1` for sixteen players whose host scopes each code to its owner. `deep_kinds coverage` with `part: net` counts the net module's two `kind@1` entries, `net@1` and `net.server@1`; the build feature `test-net-ladder-kind` adds `net.unused@1`, which no example uses.
- **A net example is proved played alone.** The corpus run, the export and the web player play the piece's logic on the bot's track as player 1, with no relay opened, as the design plays a piece alone. A match over a relay needs a person's Join, so no check plays one; the net kinds' own checks (`net.rollback`, `net.desync`, `net.budget`) are not part of the ladder's proof.
- **The other players draw apart by style.** The clean look draws `accent` as `ink` and a fill names a role, never a color, so player 1's marks are solid and the other players' are `raised` with an `ink` outline. A piece whose net item names a relay puts its caption at the top of the frame: the web player draws its Join prompt over the lower left.

## The corpus run

- **`corpus_run` is a call of `deep-show run`.** `crates/deep-show/src/kinds/corpus_run.rs`. It plays each ladder example of the gallery in use in the scenario's first document, one after another, and answers one record a example in the listing's order. A record is a `corpus_runs` entry, so the same object goes before a listing.
- **An example is shown as a whole revision of the one before.** `corpus_run.rs`. A reply lists the IDs a revision leaves out only up to its read cap, so the run names those in `removes` and shows it again until no new ID comes back; one retry left an example after one with many IDs unplayed.
- **The bot is the example's own.** The play is `deep_logic::play::play` with the entry's `bot` over its declared span, and every later part runs on the track that play recorded.
- **Seeks are read where play is.** The logic call runs the span and one checkpoint interval more, seeks to steps 150, 300 and 600 as the state after that many steps, and each seek's full-state hash at the checkpoint it reaches is held to play's at the same step.
- **A golden is two values.** Each logic item's full-state hash at the golden step, and the SHA-256 of the object-ID frame there: the frame's size, then for each pixel the ID of the item whose box holds it in draw order. No picture is compared.
- **A mode that hasn't run is BLOCKED with one ask.** `cross_machine` reads the x86_64 lane's record of the tree the call names, by the piece's bake keys, and asks for #1090 without one. `web` compares the step hashes the call gives for the example with the app's, and asks for #172 without them.

## The listing and the coverage report

- **Verified is six parts and the steps.** `crates/deep-show/src/kinds/ladder_listing.rs`, `ladder_row`. An example's last run on this module-set digest played at least its declared steps and its seek, golden, bot, logic.determinism, cross_machine and web parts read PASS. A short run reads INCONCLUSIVE with its count, and any other open part names itself in the reason.
- **Which module counts is the index's to say.** `kinds_coverage`; `ladder::module_state`. A module with a ladder part of its own is `part` with its issue, graph, vector, record and sheet are `left out`, and any other is `counted` only when `gallery.json`'s `batches` says its batch issue has closed, else `no examples`.
- **The smallest example is by line count, then by number.**

## Delivered

- Twenty-seven examples, `logic_01` to `logic_21` and `marks2d_01` to `marks2d_06`, the first six of each module the first twelve; the pack `references@1.0.0`; the planted programs `ladder_grade_as_written`, `corpus_plays_nothing`, `ladder_smallest_by_number` and `web_systems_swapped`, and the build feature `test-ladder-kind`. Proof: `tests/acceptance/945/`.
- #1977: four motion examples, `motion_01_hop` to `motion_04_bloom`, and the build feature `test-motion-ladder-kind`. Proof: `tests/acceptance/1977/`.
- #1071: four effects examples, `effects_01_forge` to `effects_04_aurora`, and the build feature `test-effects-ladder-kind`. Proof: `tests/acceptance/1071/`.
- #1074: four net examples, `net_01_tug` to `net_04_vault`, and the build feature `test-net-ladder-kind`. Proof: `tests/acceptance/1074/`.
