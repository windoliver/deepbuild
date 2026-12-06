# 0049: What a canvas check takes from its host

Status: accepted (#2381). The canvas lint refuses state a check could carry between runs, threads and the machine's core count, and files outside a crate. Each note below is a decision #2381's groups settled by moving a value to the host, with the file and the symbol it governs. Code that moved for size starts with no comments (0001), so what its comments said is here too.

## deep-canvas

- **The document check runs on the host's pool, and starts no thread.** `crates/deep-canvas/src/document/chunks.rs`, `in_chunks`, `in_threads`, `copy_of` and `each_index`; `crates/deep-canvas/src/document/packs.rs`, `Packs::pool`. The pool is #857's `schedule::Pool`, which the check's options carry.
  - `SPLIT_FROM` is the items a document holds before its per-item work splits (#306 AC8: a 10,000-item document checks in under 50 ms). Below it, threads cost more than they save.
  - `in_chunks` splits into one chunk per thread the pool lends, its performance cores up to `MOST_CHUNKS`. With no pool it splits into `MOST_CHUNKS` chunks and runs them in turn on the caller's thread.
  - Each chunk's work is the same whatever runs it, and the results join in order, so the findings are the same for any thread count.
  - `in_threads` gives each chunk a slot of its own, which one job alone locks. A chunk the pool leaves unrun runs on the caller, so no chunk's findings go missing.
  - `copy_of` copies a document's items to lower in chunks, in their order.
  - `each_index` runs a pack field's entries (#1172's preset sweeps), a chunk of indexes per thread the pool lends, and on the caller's thread with no pool.
- **A pack field's check is lent the pack check's pool.** `crates/deep-canvas/src/document/packs/module_fields.rs`, `PackField`. It is `fn(&Value, Option<&dyn Pool>)`. `run_check` in `packs.rs` takes the pool beside `left`, and `Packs::admit` lends its own. `Ran`, the count of kit runs and field checks, sits in the same file.
- **A module's planted wrong program travels in the check's options.** `crates/deep-canvas/src/document/packs.rs`, `Planted::module`; `crates/deep-canvas/src/registry/rules.rs`, `PlantedRule`, `Registrar::planted_rule` and `Sealed::planted_rules_for`; `crates/deep-canvas/src/document/expands.rs`, `Request::module`.
  - No module keeps a switch of its own. A scenario names the program, the host puts it in the options, and the module's checks and expansions read it there.
  - `Rule` keeps its three arguments, which #2700's acceptance probe registers through. A rule that reads the program registers as a `PlantedRule`, which takes it as a fourth.
  - `Sealed::rules_for` gives every module's check over items of a kind, with its module; `planted_rules_for` gives those that read the program.
- **craft@1's table is parsed by its caller.** `crates/deep-canvas/src/craft.rs`, `checks`, `check` and `Name`. `checks` parses `craft.json` on each call, so a caller that reads the table more than once holds what it returns. A `Name` borrows from the compiled-in text, so it outlives the parsed table; a name is a plain string there, with no escapes, so its quoted spelling is the name.

- **A test keeps its own static, threads and fixtures; the rule is a proposal until the owner approves it.** `scripts/canvas-lint.mjs`, `cfgTest`, `testModules` and `inTest`. Code under `#[cfg(test)]` is compiled only into a crate's own tests and never ships in a check, so the scan lets through three findings there: a static item, the thread module, and `include_str!` or `include_bytes!` of a file outside the crate that the lint can read. Every other finding stands in a test. Test code is the block of `#[cfg(test)] mod name { … }`, a `const`, `static`, `use` or `type` item under `#[cfg(test)]`, and the file or folder of `#[cfg(test)] mod name;`. It settles scene3d's looks fixtures (`look.rs`), the pack contract's schema (`packs.rs`, `PACK_SCHEMA`), the gauge's two test gauges (`gauge.rs`) and the scheduler's pool test (`schedule/tests.rs`).

## deep-canvas-media

- **The media module's planted program has no static.** `crates/deep-canvas-media/src/module.rs`, `linked_fields`, `av_link` and `av_link_strip`; `crates/deep-canvas-media/src/cut.rs`, `plan`, `lower` and `Plants::of`. Under `av_link_compares_start_only` or `av_link_start_only` the av-link check compares `start` alone. `cut::plan` and `cut::lower` take the program from their caller, and `cut.words`'s expansion from its request. deep-show reads its own scenario for the rest of `PLANTED`.
- **A preset sweep runs on the pool it is lent.** `crates/deep-canvas-media/src/synth/mod.rs`, `presets_field_with`.

- **The heard tables are searched in place.** `crates/deep-canvas-media/src/heard/mod.rs`, `row` and `readings`; `crates/deep-canvas-media/src/heard/normalizer.rs`, where a word's British spelling is looked up. `zh_readings.tsv` and `british.tsv` were each parsed once into a static map. Both are sorted by key, byte for byte, under their `#` lines, so `row` finds a key by binary search over the compiled-in text and nothing is kept. A test finds every row of both tables by its key, so a row added out of order fails it. `readings` returns a `Vec` now, not a slice of the static.

## deep-canvas-marks

- **`object_or_empty`'s empty map declares that it holds nothing.** `crates/deep-canvas-marks/src/scene.rs`, `object_or_empty` and its `EMPTY`. 78 callers borrow a map with the document's lifetime, and `serde_json` has no constant empty map, so the one empty map stays a static. It is built once and never written, and declares `entries 0, bytes 0` under the lint's proposed rule for a declared cache.

## deep-canvas-input

- **The input track counts the same bytes on every target.** `crates/deep-canvas-input/src/track.rs`, `Track::kept_bytes` and `KEPT_BYTES`, `VEC_BYTES`, `STRING_BYTES`, `INDEX_BYTES`, `ID_BYTES`, `OTHER_BYTES`, `SAMPLE_BYTES`, `TRACK_BYTES`. #1250's reading counts a kept entry as 32 bytes, a `Vec` and a `String` as 24, an index as 4, a control's ID as 2, an entry kept whole as 104, a sample as 128 and the track itself as 144: their sizes on the 64-bit reference Macs when this was written. It is a budget reading, like the run cache's.

## deep-canvas-effects

- **The shipped step functions are built by the read that calls one.** `crates/deep-canvas-effects/src/graph.rs`, `Shipped`, `inline_with`. A read or an inlining holds them, and builds them the first time it looks one up, so an operator that calls none never builds them. `inline_with` is `inline_functions` with the functions its caller already holds.
- **chrome-fx@1's manifest is the host's input.** `crates/deep-canvas-effects/src/chrome_fx.rs`, `library`; `crates/deep-app/src/chrome_fx.rs` and `crates/deep-effects-render/src/chrome.rs`, `PACK`. The two hosts include `packs/chrome-fx-1.0.0/pack.json` where it is, and `library` takes it.

## deep-canvas-sandbox

- **The operator table is written out from the pinned parser's list.** `crates/deep-canvas-sandbox/src/operators.rs`, `classify`. It holds one arm per `@proposal Op => visit_name` entry of wasmparser 0.258.3's `for_each_operator!`, with the features the crate builds it with, so it is plain code the canvas lint reads, not a macro's expansion.
  - An operator the table doesn't list reaches the last arm, whose `unknown` proposal needs every feature and is refused by name.
  - A new pin means writing the table out again from the new list. `tests/sandbox-operators.test.mjs` holds the table to the pinned parser's list.

## deep-canvas-scene3d

- **What evaluation derives once per content key is kept in a memo the host owns.** `crates/deep-canvas-scene3d/src/memo.rs`, `Memo`; `crates/deep-canvas-scene3d/src/label.rs`, `Labels::sharing`, `Labels::memo` and `Labels::twin`.
  - The memo holds #1640's crease sets by their key (positions, triangles, angle and `border`), at most 64; IES tables by the hash of their bytes; #268's shore fields, the oldest first, at most `shore::KEPT`; and #2017's tiles by (mesh hash, tile cells, levels), the oldest first, at most 4.
  - Each entry is a pure function of its key, so an evaluation reads the same from a cold memo as from a warm one.
  - `Labels` carries the memo, since every evaluation already takes one. A host that evaluates through several `Labels` shares one memo between them with `Labels::sharing`, and `twin` gives another `Labels` over the same memo.
  - `Mesh::edge_list` derives a crease set directly, since it has no memo; `Mesh::crease_set`, which the frame calls, takes it.
- **The planted edges moved for size.** `crates/deep-canvas-scene3d/src/scene/rest.rs`, `Scene::plant_edges`. They are #420 AC6's wrong programs, reachable only through `deep-gpu --planted`: mesh-edge lines read from the unwelded mesh, or drawn over what is in front of them; and #1640's (`crease_below_angle`, `edges_derive_every_frame`, `edges_dash_other_space`). Under #1782's, a line with a hidden style reads its spans from the planted program. It takes the memo in a pair with the planted name.
- **The planted shore field takes the memo too.** `crates/deep-canvas-scene3d/src/shore.rs`, `Scene::plant_shore_from_centre` and `field`, which takes it in a pair with its planted program.

## deep-text

- **A run counts the same bytes on every target.** `crates/deep-text/src/cache.rs`, `run_bytes` and `BYTES_PER_KEY`, `BYTES_PER_RUN`, `BYTES_PER_GLYPH`, `BYTES_PER_DECORATION`. The run cache's bound (#856) counts a key as 104 bytes, a run as 112, a glyph as 96 and a decoration as 24: their sizes on the 64-bit reference Macs when this was written, as #1430 fixed a paragraph's. They are a reading for the bound, not the layout, so a run counts alike wherever it is shaped.
- **The run cache stays one static, and declares its bounds.** `crates/deep-text/src/cache.rs`, `CACHE` and `FACE_HASHES`. The owner chose the lint's rule over moving the cache to its host (#2381, group 1): about 35 places make a shaper and share the one cache, and #856's "shaped once, shared by every document" rests on that.
  - `CACHE` holds the run cache and the shape cache, each held to `ENTRIES` entries and `BOUND` bytes by `Lru::put`, so it declares `entries 2 * ENTRIES, bytes 2 * BOUND`. A run or a paragraph is a pure function of its key, so a check reads the same from a cold cache as from a warm one.
  - The shaping log a host turns on with `record` is not in that bound: the host drains it with `take_log`.
  - `FACE_HASHES` is each bundled face's hash, built once: `entries FACES.len(), bytes 8 * FACES.len()`.
  - #856's planted cache per document keys a run by its spec's `scope`, a value the host hands in (#4131); the file holds no static for it.
- **The lint's rule for a declared cache is a proposal until the owner approves it.** `scripts/canvas-lint.mjs`, `boundedCache`. A static is let through when it declares both bounds as the cache lint reads them (`cache: entries <bound>, bytes <bound>`), on its line or in the comment and attribute lines just above. A `static mut` is refused whatever it declares. The lint reads the declaration and does not check that the code holds the cache to it; `scripts/cache-lint.mjs` counts the declared caches.

- **The bundled faces declare their bound.** `crates/deep-text/src/fonts.rs`, `FACES`. It is one static so that a face's bytes have one address (the issue's group 2): a table built at compile time and never written. It declares `entries 11, bytes 15_146_600`, the eleven face files' sizes, and the test `the_faces_are_the_eleven_files_their_declared_bound_counts` holds the declaration to the files.

## The lint's other proposals

Each is a commit of its own that changes `scripts/canvas-lint.mjs` and its test alone, and is a proposal until the owner approves it.

- **The listing audits a crate at each version it resolves.** `checkList` and `readList`. An entry of `lint/canvas/crates.json` gives `versions`, two or more different versions, in place of `version` (the issue's group 6, its third choice). Two resolved versions pass only when the listing names exactly those. `embedded-io` is listed at 0.4.0 and 0.6.1: postcard names both as optional dependencies, no build here compiles either, and `cargo metadata`, which the lint reads, resolves both through postcard's weak `?/alloc` features.
- **A predicate on a feature only a test build turns on is let through.** `readScope`'s `shipped` and `testFeatures`. Every feature the predicate names is the crate's own, is named `test-…`, and is asked for by no package's normal or build dependency and by no feature outside the `test-` names, the default among them (the issue's group 5). Clippy still reads the code under it. It settles `deep-text`'s `test-fonts-next`, #140's next version of the fonts backend.
- **A crate may include a data file this repository tracks.** `versioned`. `include_str!` and `include_bytes!` of a file `git ls-files` names, by a literal path through no symlink (the issue's group 3). It settles `crates/deep-canvas-effects/src/fx.rs`, `PACK`: `fx::library()` takes no manifest, and #3799's blind suite calls it so, which is why fx@1's manifest did not move to its host as chrome-fx@1's did.

- **The lint reads a list of findings the owner accepts.** `readAccepted`, `hold` and `lint/canvas/accepted.json`. Per file, the list gives a finding, how many of it the file holds, and why. Only a static item, a target predicate, a macro definition and a raw pointer can be accepted; a clock, entropy, the file system, threads, unsafe code, a build predicate and libm outside the ops module never can. The count is exact: one finding more and every one in the file is reported, one fewer and the entry fails as stale.

## What the accepted list holds

31 lines: 25 right as the design has it, where no rule of the lint can tell, and 6 where the lint is right and an open issue moves them out:

- **The web player's faces (#172).** `crates/deep-text/src/fonts.rs` and `lib.rs`: on wasm32 a face's bytes come from the bundle through `provide`, and on native they are compiled in. That is eight target predicates, `face_bytes!` once for each target, the `PROVIDED` static, and `face_of`'s match by address before it compares bytes. Both sides shape from the same eleven files.
- **A thread's shaper.** `crates/deep-canvas-marks/src/check.rs`, `SHAPER`, and `scene.rs`, `LAYOUT_SHAPER`. A shaper holds the bundled faces and layout scratch, so any shaper shapes a spec to the same glyphs. One the host owns needs a fourth argument to `check::check`, which #2660's blind file calls with three.
- **Memos of pure functions, bounded in entries.** `story.rs`, `COMPILED`; `vector_field.rs`, `INTEGRATED` and `FOLLOWS`; `warp.rs`, `CARRIED`. None has a byte bound, so none declares the two bounds the first rule reads.
- **A host's timing reading.** `vector_field.rs`, `CLOCK`; `warp.rs`, `CLOCK` and `MAPPED`. A binary that times its frames hands the clock in and takes the tally; no frame draws from either and no check reads them.
- **The gauges' registry (#1431).** `crates/deep-canvas/src/gauge.rs`, `LISTED`: one entry for each `Gauge` static, read only by the footprint reading.
- **Two planted switches, moved to values (#4131).** #856's planted scope was the static `SCOPE` in `crates/deep-text/src/cache.rs`, and #1215's planted vertical shaper the static `PLANTED` in `vertical.rs`. The lint was right that a run could carry either on. The scope now travels in `Spec`, from the `scope` of deep-show's scheduler plants through the view to the text module's `shape` operator; it is apart from the module's planted program, so no other module reads it as a plant; the vertical shaper travels in the flow's `Columns`, from deep-marks-render's `raster` line through the marks scene. The list holds neither file.
- **#164's three statics, where the lint is right.** `crates/deep-canvas-motion/src/rows.rs`, `LATEST_SHOWN`; `crates/deep-canvas-physics/src/lib.rs`, `PLANTED_NOW`; `plot.rs`, `FRAMES_DRAWN`. Main's #164 change added them while the lint was blocked on main, so no run showed them. #4132 moves them out; until then the list holds them, so the lint can pass on #2381's settled lines.

## A blind suite's Rust file outside the scope

- **#3023's seal test is deep-logic's target.** `crates/deep-logic/Cargo.toml`, `acceptance_3023`. The lint reads only files inside a scope crate and reports a target rooted outside one. As #2382 did for #1397's, #3799's and #2662's files, the target moves to a crate outside the scope, with its name and path unchanged and no suite file edited. The suite's README still names `-p deep-canvas-test-modules`.

## The hosts

- **deep-gpu owns one memo for the run.** `crates/deep-gpu-layer/src/main.rs`, `App::memo`. Every `Labels` its calls make shares it, so a set, field or tile derived for one call is read by the next.
- **deep-show lends its hub's packs the scheduler's pool.** `crates/deep-show/src/packs.rs`, `lent`; `crates/deep-show/src/jobs.rs`, `evaluate`. A job copy's packs follow its own pool. A big document's check splits across those threads (#306 AC8).
- **deep-show reads the media module's planted program from its scenario.** `crates/deep-show/src/mixdown.rs`, `planted_of` and `export_planted`; `crates/deep-show/src/synth.rs`, `Plants::of`; `crates/deep-show/src/export/run.rs`, `Hub::export_inner`, for #502's planted normalizer and sidecar writer.
