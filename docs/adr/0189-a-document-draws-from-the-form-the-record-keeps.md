# 0189: A document draws from the form the record keeps

Status: accepted (#1790).

## Context

The record keeps a revision as its canonical document: a field equal to its declared default is left out, and a number is written at the width its field declares. A first show evaluated the document as its writer sent it. After a restart the same revision evaluated from the record's bytes. An item written at `[0, 0, 0]`, or at a place finer than an f32, then had other node keys and results than before the restart, although the revision and its hash were the same.

A restarted hub also gave the canvas core no packs until a call named one. A recorded document that pins a pack opened with `pack_missing`, and the next revision's listing left the pack out.

## Decisions

- **Every drawn form is the canonical one, read back.** `crates/deep-show/src/hub/revise.rs`, `drawn_form`, serves the check, a minted document's patches, `deep_query` and exports. It takes the whole form, with each instance's derived items, because a derived item copies its instance's place and visibility.
- **It reads the canonical bytes back, and doesn't take the canonical value.** The bytes write 0.1 as `0.1`. The value holds it widened from an f32, 0.10000000149011612, which no reopened document evaluates.
- **A field left out at its default reads as that default.** `crates/deep-play/src/read.rs`, `default_value`, answers `eval` and `deep_query` for a field the form doesn't hold and its kind declares. A canonical document can't say whether its writer wrote the default, so the answer can't depend on it.
- **A printed scale of classes always lists its legend.** It always draws one. The receipt used to list it only where `at` was written.
- **The hub learns of a pinned pack as it reads the recorded revisions,** then reads the world file again before the canvas core opens them. It waits for no pack check: an installed version is on disk with its result. A document that pins none still waits for nothing (#3044).

## Consequences

- A first show and each patch of a minted document make one more whole canonical pass and one parse. A patch already made two such passes, for its hash and for the record. A document held in the world file is patched without this pass, so the 2 ms apply budget of shared boards doesn't pay it. Each `deep_query` and export of a revision pays it once.
- A place read after a first show is the f32 the field holds, where it was the writer's f64.
- `deep_query` of a field that was never written answers its declared default, where it answered `ref_unresolved`.
- Left open: the golden key of a bake (`golden_key`) hashes the item's text as held, so it still differs after a restart. An instance's inputs are expanded from the document as written, so an input finer than its field can still differ. A document held in the world file evaluates as it is written there.
