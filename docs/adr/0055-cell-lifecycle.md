# 0055: a cell's colliders, probes, emitters and props, attached while it stands

Status: accepted (#3970). The design states it under Logic: world pages (`docs/canvas-primitives.md`), and the suite's surface is in `tests/acceptance/3970/README.md`. This builds on [0047](0047-world-cells.md); the decisions below are the ones written nowhere else.

## What a cell holds

- **A cell's document is JSON with four lists, `colliders`, `probes`, `emitters` and `props`, each of objects with an `id`.** `crates/deep-logic/src/pages/cells.rs`, `lists`. A document that isn't JSON, or a list that is missing, holds nothing, and the cell still stands with its `doc` and `bytes`. The lists are read once when the document is read and kept beside its bytes.
- **The logic module holds the lists; no physics world is run.** `deep-logic` has no physics backend. The cells item's step row is what a physics, light or audio module attaches from, so the counts of colliders and probes the meters give are the row's.
- **Each list is in cell order, then ID order, with `cell` put first and then the document's fields in its order.** `cells.rs`, `Standing::listed`, `lists`.
- **The row's full-state hash covers `active` and the four lists.** `cells.rs`, `Standing::row`. It is the first 16 hex digits of the SHA-256 of `{active, colliders, probes, emitters, props}` as JSON.

## Props and world pages

- **A prop moves by a track entry, `{t, prop: {cell, id, <field>: value}}`, kept under `:prop`.** `crates/deep-logic/src/track.rs`, `Entry::parse`; `cells.rs`, `before_step`, `Standing::moved`. It sets only the fields the prop already has, of a prop in a cell that stands when its step runs. One naming a cell that doesn't stand changes nothing. The anchor's item reads the entries at its step, after the set is taken, with its own cursor.
- **A cell that leaves keeps its props in the item's world pages only when they differ from the document.** `cells.rs`, `Standing::settle`, `Standing.pages`. A cell that enters takes its props from there, or else from its document. The world pages here are the anchor item's carried state, beside the set that stands, not the 64 KiB page map of a `pages` item: a cells item rides an item that may declare no pages.
- **All of it is in every checkpoint of the anchor's item.** `crates/deep-logic/src/world.rs`, `Live.standing`, `Stored.standing`. A restore, a seek, a rewind and a fork take the resident lists, the props and the kept world pages with the set. A save still refuses a cells item (0047).
- **A bake's seek answers `resident`, each cells item's row at the step it seeks to.** `crates/deep-logic/src/lib.rs`, `seek`; `cells.rs`, `resident`.

## Meters and planted programs

- **`cells.resident`, `cells.colliders_resident` and `cells.probes_resident` are the last step's counts.** `cells.rs`, `World::meters`, `Standing.counts`.
- **`cells_unload_keeps_colliders` keeps a cell's colliders listed after it leaves, until it enters again; `cells_unload_discards_props` drops its props as it leaves.** `crates/deep-logic/src/planted.rs`; `cells.rs`, `Standing::settle`.
