# 0189: A revision is the document the record keeps

Status: accepted (#1790).

## Context

The record keeps a revision as its canonical document: a field equal to its declared default is left out, and a number is written at the width its field declares. The hub held, drew and hashed the document as its writer sent it, until a restart gave it the record's bytes. An item written at `[0, 0, 0]`, or at a place finer than an f32, then had other node keys, results, golden keys and frames than before the restart, although the revision and its hash were the same.

A restarted hub also gave the canvas core no packs until a call named one. A recorded document that pins a pack opened with `pack_missing`, and the next revision's listing left the pack out.

## Decisions

- **A revision is made canonical once, when it is admitted.** The check reads what the writer sent, so unknown fields, ranges and paths are refused as written. Then `crates/deep-show/src/hub/revise.rs`, `admit`, writes the canonical bytes and reads them back. That document is the revision: what is held, expanded, drawn, compared, exported, read and patched. The same bytes give its hash and go to the evidence store.
- **It reads the bytes back, and doesn't take the canonical value.** The bytes write 0.1 as `0.1`. The value holds it widened from an f32, 0.10000000149011612, which no reopened document holds.
- **Recipes expand from that document.** Where a document expands and its canonical form differs from what was sent, its check runs a second time, for the expansions. Comparing the instances' own inputs would not do: an input that names an item reads that item's params too, and a module's kind reads entries outside the items. So a document that holds an instance pays a second whole check for a revision that isn't sent in canonical form. One that holds none pays nothing.
- **A text that quotes its source keeps its letters as written.** The design says so of a code item's `raw`, whose tokens are byte offsets into it, and of a formula's `alt`, its source text, which a `quote` compares byte for byte. The rule goes by the field, not by what it holds: `raw` is kept in any item whose params hold `code`, a recipe instance with inputs of those names too, and `alt` in every `vector@1`, quoted or not. The canonical form composes every other string to NFC, as before. So a revision's hash changes only where one of those two fields isn't in NFC. An item whose such text isn't in NFC has its node key from its text as written, because the key's own canonical form would compose it.
- **A document with no canonical form is refused.** An integer past 2^53 that no f64 holds passes the check and has no canonical bytes. It was presented with an empty hash and never recorded. It is now refused with `out_of_range` at its path. The design's types allow more: a `seed` is a u64, and an integer key of a data row is an i64. Keeping those exactly needs another canonical form, which this decision doesn't make.
- **A patch that writes what its item already holds changes nothing,** compared in canonical form, because the item no longer shows whether the default was written. An item that a larger patch leaves as it was isn't among those the revision changed, so a patch made on an older base still rebases over it. An item that the migration of its writer's layer moved to a newer major is among them, as it is after a restart.
- **An undo puts back the parts of `at` its patch wrote, and no others,** also where `at` is left out on one side because all of it is at its default. `at` is the only object of an item that the canonical form leaves out whole and an undo puts back by its parts.
- **A patch to one part of a param left out at its default list or object starts from that default,** in an item its own earlier op created too, with or without `params`. Setting `params/target/1` of a camera without a `target` gives `[0, 5, 0]`, not an object of one key. This holds for a registered kind, whose params declare their defaults. A patch to one part of a pack recipe's input that was left out still makes an object of one key, which is refused where the input takes none. In a document held in the world file every kind gives the object, as before.
- **An arranged item sent again at the same canonical place stays arranged.** One with no place written stands at the default place. So giving it its first place breaks it out, unless that is the default place. Before, a first place never broke it out.
- **A field left out at its default reads as that default.** `crates/deep-play/src/read.rs`, `default_value`, answers `eval` and `deep_query` only when the item leaves out the whole field, never for a part missing from a value its writer gave.
- **A printed scale of classes always lists its legend.** It always draws one. The receipt used to list it only where `at` was written.
- **The hub learns of a pinned pack as it reads the recorded revisions,** then reads the world file again, only when one of them was the first to pin a pack. It waits for no pack check: an installed version is on disk with its result. A document that pins none waits for nothing (#3044).

## Consequences

- A whole revision, a patch and an undo each make one whole canonical pass and one parse, where they made two passes. A query, an export or a reopening makes none of its own. The second check above comes on top.
- `read`, diffs and history give a revision back in its canonical form from its first show, as they did after a restart. A patch's `achieved` and `undo` still name the values its writer sent.
- A recipe's input is composed to NFC like any other string, also where the recipe passes it on as the `raw` of an item it derives, unless the input is itself a `raw` beside a `code`.
- A place read after a first show is the f32 the field holds, where it was the writer's f64.
- `deep_query` of a field that was never written answers its declared default, where it answered `ref_unresolved`.
- A document held in the world file keeps the form written there. Its layer files keep that form too, so a restart rebuilds the same document, and its patches pay nothing for this.
- A document held in the world file whose raw text isn't in NFC, and whose patches were recorded before this change, was hashed with that text composed. A restart rebuilds it to another hash, and stops it at the revision before with `revision_hash_mismatch`.
