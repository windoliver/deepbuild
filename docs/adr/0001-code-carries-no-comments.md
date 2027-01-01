# 0001: Code carries no comments

Status: accepted (#3454). What happens to a comment that says what a name means is ruled under Decisions (#3456).

## The rule

Hand-written code says what it does through its names, and a decision about it is recorded here, in `docs/adr/`, where it is reviewed. A comment is neither: nothing checks it against the code beside it, and nobody reviews a decision kept in one.

The lint lane holds the rule with a ratchet, `scripts/comment-ratchet.mjs`. `scripts/comment-ceilings.json` lists each hand-written `.ts`, `.mts`, `.cts`, `.tsx`, `.js`, `.mjs`, `.cjs`, `.jsx`, `.rs` and `.wgsl` file that still holds comments, with its count of comment lines. A line counts when any part of a comment is on it. A file of a package, crate, extension, app or spike has its entry in that folder's own `comment-ceilings.json` instead (#3937); the ratchet reads them all as one list.

- A count may drop, and its ceiling drops with it in the same change: `node scripts/comment-ratchet.mjs --write` lowers the ceilings and drops the entry of a file with none left.
- A count never rises above its ceiling, and a ceiling never rises above the merge base's with `origin/main`, by hand or by `--write`. Until the merge base holds a ceilings file, as on the change that lands the ratchet, there is nothing to compare with and `--write` writes the counts as they are.
- A file the merge base doesn't list starts at zero, so new code is written without comments.

Comments are found by token: the TypeScript parser for scripts, `scripts/rust-source.mjs` for Rust, and WGSL's two comment forms. A `//` or `/*` inside a string, a regular expression or a template is none.

## What is not counted

- A marker another lint reads, with its reason, in a file that lint reads: `// deadline:` in a test file, `// cache:` with a bound (`entries` or `bytes`) and `// fixed:` with what fills the holder once, in a crate's Rust, `// wide-target:` in the Rust of a render crate, `crates/deep-*-render`, `// copy-exception:`, `// size-literal-exception:` and `// blocking call:` in the Rust of `crates/deep-app/src`, and `// color-literal-exception:` there and in the panel scripts of `crates/deep-app/panels`. The marker without a reason counts, and so does the marker anywhere else. Each is read in the form its lint reads: the two literal exceptions only where they end a line of code. The ratchet doesn't ask whether the lint finds something beside the marker; that stays the lint's.
- A license notice: a comment that holds `Copyright` and its holder or year, `Licensed under the`, or `SPDX-License-Identifier:` (AGENTS.md: ported code keeps its notice in the receiving file).
- With either, the comment-only lines next to it.

Out of scope: generated files (a `@generated`, "auto-generated" or "do not edit" marker in their first five lines), `vendor/`, a file under a `twins/` folder in `tests/acceptance/`, which copies our own code at a base, and a suite's file the merge base holds, which no change may edit (#3455). A new suite's own file is judged in the change that adds it, from zero like any new file, and never gets a ceiling, so a drafted suite holds no comments.

## Where a comment's content goes

A pass over a folder reads each comment against the code it sits on:

| The comment | What happens |
|---|---|
| repeats what the code beside it says | deleted |
| is stale | deleted |
| explains why the code does less than an open criterion asks | deleted; the criterion's issue holds the gap |
| records a decision the design or the package's README card already states | deleted |
| records a decision written nowhere else | moved to a page here, then deleted |
| says only what a name means: a unit, a default, an invariant | deleted, once the name, the type or a test carries what it said (Decisions, #3456) |

`scripts/comment-only.mjs <path>` says whether the files changed under a path hold the code their merge base does, comments and white space aside, so a pass can show it removed nothing else. The steps of a pass are the skill `.claude/skills/comment-pass/SKILL.md`.

## Decisions

- **A comment that says only what a name means goes (#3456).** The unit, the default or the invariant it gives is carried by the code: a unit by the name or the type, a default where the value is read and by a test that reads it absent, an invariant by a test. Then the comment is deleted, like one that repeats the code. A doc comment (`///`, `//!`, `/** */`) is no exception: the ratchet and the lint lane count it like any other comment, so a file's ceiling falls as a pass carries such comments out, and a new file holds none. The maintainer ruled it on 2026-12-16, choosing among the three answers the issue named (left as doc comments the ratchet no longer counts, deleted, or moved to a page per module): "B: they go (Recommended)". Why: a name, a type or a test is checked by the compiler or a test run, and a comment never is; and leaving doc comments uncounted would have hidden about 61,000 of the 91,000 comment lines the ratchet counts (67%, and 78% in `crates/`) from a ratchet that can't tell a unit from a decision or an excuse written as one.

## Pages

One page per module topic. Each decision names the file and the symbol it governs, so a reader of the code finds it by searching `docs/adr/` for the symbol, and a change to the symbol changes the page in the same pull request.

- [0002](0002-gate-git-store-and-snapshots.md): the gate's git, its object store and a claim's snapshot
- [0003](0003-gate-checkouts-and-base-runs.md): the gate's temporary checkouts and base runs
- [0004](0004-gate-lanes-holds-and-slots.md): the gate's lanes, holds and slots
- [0005](0005-gate-floor-verdict-and-measures.md): the gate's floor, a claim's verdict record, price and size
- [0006](0006-web-export-set-ceilings.md): the web-export task's set ceilings
- [0007](0007-kept-pack-checks.md): a pack check's result kept in the store, what a taken row gives a core, and its counts
- [0008](0008-scene-relations.md): the `scene.relations` check kind
- [0009](0009-panel-import-check.md): the panel import check, what it reads and how it lexes a script
- [0010](0010-lane-lists-reasons.md): the lane lists in `scripts/lanes-lists.mjs`: why each entry runs alone, slow, timed or by hand
- [0011](0011-circuit-2-pack.md): the circuit@2 pack, its reference library and the script that writes it
- [0012](0012-replica-shell-replay-and-spike-3031.md): a shell's replay in the replica, and spike #3031's readers
- [0013](0013-hub-proof-and-host-packages.md): the hub's paseo readings and table record, the shell journeys check and the Lean runner's flag
- [0014](0014-proof-lane-scripts.md): the kit ledger lint, a vendored file with no row, and a taste criterion's file
- [0015](0015-table-import-and-launchd-benchmark.md): the table import tool and the launchd hub benchmark
- [0016](0016-scene-renderer-shared-targets.md): the scene renderer's shared depth and resolved image
- [0017](0017-logic-circuit-and-shell.md): the logic module's circuit judge and its course shell
- [0018](0018-moved-for-size-canvas.md): what the canvas code moved for size said in comments: deep-show, deep-canvas, deep-gpu-layer and deep-scene3d-render
- [0019](0019-store-marks-its-page-inline.md): a store's page mark with no call where the bitmap is one word, and its planted rewrite
- [0020](0020-mcp-without-handshake.md): deep's MCP servers and the hub's lister on the revision without a handshake
- [0021](0021-a-budgets-work.md): the work a budget's run reports
- [0022](0022-drawn-passes-moved.md): what the drawn passes said in comments, moved to deep-effects-render for the app's 3D view
- [0023](0023-app-3d-view.md): what the app's 3D view draws, what the hub hands it, and the count of what it refuses
- [0024](0024-line-cap-empty-search-and-fetch-moves.md): the hook's line cap, an empty search's note, and where the asset fetch moved
- [0025](0025-gpui-paths-are-outlines.md): how the app's crates hand a mesh, a stroke and a large glyph to GPUI's outline paths
- [0026](0026-moved-for-size-hub.md): what the hub code moved for size said in comments
- [0027](0027-a-hubs-collector-is-given-at-launch.md): who gives a hub its collector's flag, and what setup records for Codex
- [0028](0028-commandk-lookup.md): ⌘K's lookup, what a reference names and words find, and a replica's copy of it
- [0029](0029-terrain-plate-cover.md): a terrain plate's cover: what a sample holds, the cover's buffer on the GPU, its maps, and what moved for size
- [0030](0030-a-sandboxed-packages-process.md): how a sandboxed package's process starts and stops, when it sleeps and how it starts again
- [0031](0031-the-hosts-tally.md): what the extension host's tally counts for each loaded package, and what it leaves to #1788
- [0032](0032-a-restore-keeps-the-record-it-replaces.md): what a restore keeps of the record it replaces, the sentence you confirm, and a restore cut off midway
- [0033](0033-moved-for-size-app-hook-packages.md): what the code moved for size said in comments: deep-app, deep-hook's tests, the extension host's routes and an ask's thread check
- [0034](0034-annotations-on-a-path.md): how `around`, `angle` and `at.fit` are built: a brace's depth, where two paths cross, which way an arc turns, and what a fit scales about
- [0036](0036-sound-in-the-web-player.md): sound in the web player: the Opus decoder, the one decode at export, the sound module and the worklet's clock
- [0036](0036-spawn-grid-lines-ends-and-air.md): a logic row's offset, a Spawn's grid lines and its ends, and a voice's air: what the design leaves open
- [0037](0037-the-actions-control.md): the actions control: its one machine, repeats and steps, a stick with no `outer`, the code table, rebinding, prompts and what the hosts keep
- [0038](0038-cycles-on-instancers.md): how an instancer plays a mesh sequence per element: where its frames live, how a frame is picked on the GPU, what a cycle column raises, and what a proxy band draws
- [0039](0039-slices-link-onward.md): what a slice links and its line, how links share the cap, what an ask and a run read as, and what a link delivers
- [0040](0040-relay-bounds-and-a-copys-limits.md): the shipped relay's one thread and what a connection may cost it, a copy under its relay's limits, and each peer's lag
- [0041](0041-a-carried-release-is-the-listed-package.md): the canvas lint reads a listed release carried under `vendor/` as the package its listing audits, not as source in scope
- [0042](0042-a-reading-lens-on-text-in-an-inset.md): a reading lens on text in an inset: its blocks, the block under the pointer, the live form's `lens` member, the lens pass and the card
- [0043](0043-measured-physics-labs.md): what a measured physics lab's change decides: a press re-bakes the session's worlds, a launch from an anchor is a cut, a spring's half kicks, a logic item's rows of a world's list, balances, and a hit's sound by its contact material's tag.
- [0044](0044-mech-1-pack.md): the mech@1 pack: its provider's meshes, what a pack kind hands to drivers and rules, the cam's rules, and how the audit reads a built mesh and a pair that moves uniformly
- [0045](0045-step-blocks.md): step blocks: what `budget.fuel` bounds, the verdict the build reads, how S is kept, the two forms, runners on other threads and an operator's fixed blocks
- [0046](0046-a-packs-graph-layouts.md): where a pack's graph layout runs, how its kit is judged, the form every view reads it in, and the list a bare name is matched against
- [0047](0047-leases-on-paths.md): leases on paths: a star inside a name, what a call writes and when that is known, when the leased files are read and compared, and the one ask and the holder's notice
- [0048](0048-held-actions-and-lock-end.md): a release's value and the chord's last key, the lock end on Esc, a key let go in another panel, and the kit's release and lock end
- [0049](0049-canvas-check-boundary.md): what a canvas check takes from its host: the pool, a module's planted program, read-only tables and scene3d's memo
- [0050](0050-document-changes.md): the `document.changes` check kind: which entries it reads, where `since` comes from and what a row says
- [0051](0051-goto-edge-pan-and-mouse-look.md): the camera's goto and edge pan in the scope, the router's pointer lock apart from a look's step sums, what releases a lock, and the four game kinds in `control@1`
- [0052](0052-h264-encodes-only-on-the-hardware-encoder.md): an H.264 or HEVC session requires the hardware encoder and waits for one to come free rather than fall back to the software encoder; ProRes 4444 is left to the platform
- [0053](0053-the-example-ladder.md): where a ladder example lives, how its lines, uses and grade are read, what a corpus run plays and records, and how the listing and the coverage report read it.
- [0054](0054-flow-diagrams.md): flow diagrams: what the sankey provider decides, where a band is drawn at each frame, what reaches a derived graph, and how flow@1's rules read a graph
- [0055](0055-a-recess-in-a-part-and-anchored-text-overlays.md): a recess cut into a part's mesh, an inset's `proxy: auto` density and schema, one placement for frame, text and controls overlays, a text overlay's roles, runs, wrapping and `below`, and a leader's dashes and arrow
- [0057](0057-an-answered-cards-receipt-keeps-its-page-ten-seconds.md): an answered card's receipt keeps its page 10 s while another ask is open, then the next ask opens; Undo drops the timer, and with no other ask open by then the receipt stays.
- [0058](0058-device-classes-and-bridges.md): device classes as integer layouts whose bytes ride on the entry, the read region's packing, the class kit at the seal and at install, a bridge's stamping and focus, the device kind's fallback, and the pointer lock parts
- [0059](0059-recipe-steps-and-break-out.md): a recipe kind expands only under the `recipe` op; a false condition, an `at` with no `pos`, and a spacing along a curve at check; what a break-out expands against and copies.
- [0061](0061-panel-copies-and-stopped-plays.md): an installed view's panel copy is keyed by package and name; a check a stopped play never ran reads INCONCLUSIVE.
- [0062](0062-uploads-stage-through-wgpu-and-cache-keys-are-interned.md): uploads stage through wgpu's `write_buffer_with` rather than a persistent belt; a newer upload cuts what it covers out of pending ones; cache keys are interned so `retire` clones no string.
- [0063](0063-camera-follow.md): the camera follow's shared step, the entity's sighting from its drawn boxes, the spring, the per-latch step, clearance along the view line, what ends it, and the camera-paths reading of followed frames
- [0064](0064-glyph-atlas-uploads-eviction-and-zoom.md): a reader behind the glyph atlas's ring takes tile strips, shelves in 8 px steps, eviction by glyph with the last 2 ticks pinned, the 2D atlas tick, `raster_size`'s table, and zooming text from outlines.
- [0065](0065-config-eval-cases.md): config-eval's tool cases: their model, repeats and runs at once, which edits run every case, a case that isn't one, a merged case the change rewrites, the case's agent and what it must have read, the answering server's tunnels, and the hosted refusal
- [0066](0066-remote-starts-root-plan-folders-and-followers.md): a remote start and its read-back take turns on the runs folder's lock, a start with no state is read from its unit, a root plan's folder is root's alone and its run is handed back to the sudo user's own group with its shell's PID, and one follower per run is stopped by its PID and start time
- [0067](0067-film-motion-readings.md): the `film.motion` check kind: what a reading samples and projects, a stretch by flicks, the net beside the sampled peak
- [0069](0069-access-game-reads-data.md): the `access.game` check kind: the replica reports and the plug-in judges, which run judges what, the look it reads, the color, size and tier thresholds, text sizes, captions, reduced motion's flashes and shakes, and its frames as evidence
- [0078](0078-flow-ribbons.md): flow ribbons: what a 3D flow expands into, where its width and dashes are read, and why items keep anchors
- [0108](0108-a-plan-sheet-read-from-a-pdf-page.md): a plan sheet read from a PDF page: the crate's own reader, what it refuses, the same raster everywhere, and the dpi setting only the raster's size
- [0180](0180-what-you-held-ends-as-input-leaves-the-piece.md): what you held ends as input leaves the piece: one call for every cause, the card's own moment, the two causes an entry names, whose serial each end carries, and the kit's rule
