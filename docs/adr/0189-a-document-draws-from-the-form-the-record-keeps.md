# 0189: A revision is the document the record keeps

Status: accepted (#1790).

## Context

The record keeps a revision as its canonical document: a field equal to its declared default is left out, and a number is written at the width its field declares. The hub held, drew and hashed the document as its writer sent it, until a restart gave it the record's bytes. An item written at `[0, 0, 0]`, or at a place finer than an f32, then had other node keys, results, golden keys and frames than before the restart, although the revision and its hash were the same.

A restarted hub also gave the canvas core no packs until a call named one. A recorded document that pins a pack opened with `pack_missing`, and the next revision's listing left the pack out.

## Decisions

- **A revision is made canonical once, when it is admitted.** The check reads what the writer sent, so unknown fields, ranges and paths are refused as written. Then `crates/deep-show/src/hub/revise.rs`, `admit`, writes the canonical bytes and reads them back. That document is the revision: what is held, expanded, drawn, compared, exported, read and patched. The same bytes give its hash and go to the evidence store.
- **It reads the bytes back, and doesn't take the canonical value.** The bytes write 0.1 as `0.1`. The value holds it widened from an f32, 0.10000000149011612, which no reopened document holds.
- **Recipes expand from that document.** Where a document expands and its canonical form differs from what was sent, its check runs again for the expansions.
- **A document with no canonical form is refused.** A seed past 2^53 that no f64 holds passes the check and has no canonical bytes. It was presented with an empty hash and never recorded. It is now refused with `out_of_range` at its path.
- **A patch that writes what its item already holds changes nothing,** compared in canonical form, because the item no longer shows whether the default was written.
- **A patch to one part of a list or object left out at its default starts from that default.** Setting `params/target/1` of a camera without a `target` gives `[0, 5, 0]`, not an object of one key.
- **An arranged item sent again at the same canonical place stays arranged.** One with no place written stands at the default place, so giving it another breaks it out.
- **A field left out at its default reads as that default.** `crates/deep-play/src/read.rs`, `default_value`, answers `eval` and `deep_query` only when the item leaves out the whole field, never for a part missing from a value its writer gave.
- **A printed scale of classes always lists its legend.** It always draws one. The receipt used to list it only where `at` was written.
- **The hub learns of a pinned pack as it reads the recorded revisions,** then reads the world file again, only when one of them was the first to pin a pack. It waits for no pack check: an installed version is on disk with its result. A document that pins none waits for nothing (#3044).

## Consequences

- A whole revision, a patch and an undo each make one whole canonical pass and one parse, where they made two passes. A query, an export or a reopening makes none of its own.
- `read`, diffs and history give a revision back in its canonical form from its first show, as they did after a restart. A patch's `achieved` and `undo` still name the values its writer sent.
- A place read after a first show is the f32 the field holds, where it was the writer's f64.
- `deep_query` of a field that was never written answers its declared default, where it answered `ref_unresolved`.
- A document held in the world file keeps the form written there. Its layer files keep that form too, so a restart rebuilds the same document, and its patches pay nothing for this.
