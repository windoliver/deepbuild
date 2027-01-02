# 0188: A revision whose files can't be kept is refused

Status: accepted (#1790, acceptance criterion 3; it isn't proven by this record).

## Context

A document or a listing the canvas core couldn't write was still answered as `presented` or `applied`, and the hub then recorded a revision whose files weren't there. A revision that newly named a file the evidence store lacks was answered the same way. A document a crash had left torn was taken as stored, because a file with its name was there.

## Decisions

- **A document or listing that can't be written is refused, `evidence_unwritable`.** `crates/deep-show/src/canvas_side.rs`, `taken_back`. The core lets go of the call and of the hub that played it, and plays the kept calls again, so the revision before it is current. The refused call took no number: sent again, it gets the number it would have had.
- **A revision is refused, `asset_missing`, when it names a file that the revision before it didn't name and that the store lacks or holds torn.** `crates/deep-show/src/evidence.rs`, `newly_missing`. It takes the files from `files_that_must_be_stored`, which reads the same fields as the listing ([0182](0182-a-revisions-event-names-its-listing.md)) but takes fewer: the listing also names hashes in capitals or with a prefix, a pack's inputs by their type, and columns only a variant makes pictures. Those can be missing from a document that is drawn, so they refuse nothing. The issue names the first path, or each asset record that holds the hash and is drawn.
- **A record under `assets` that nothing draws from refuses nothing,** though the listing names it. A record counts when its name or its hash stands anywhere the walk reads, except in words, in a pack's input that isn't an `asset`, and as a `kind`, a `layer`, an `order`, a `parent`, a `profile` or a `role`. Another field that holds the record's name without meaning it, such as a `material` that is an item's ID, still counts: a missing record called like that item is refused though nothing draws it.
- **A hash given to a pack's input refuses only where the pack declares the input as an `asset`.** `crates/deep-show/src/extended.rs`, `is_given_as_words`. In an input of any other type it is words, whatever the input's name and however deep in it the hash stands, also where a variant sets it on an item the document holds, whose kind is read as the document gives it. An input set by a path into an item the same variant creates is read by its name, and one a variant's own change of kind makes an `asset` is still words. This check says nothing of a file a recipe draws from such an input: a row of `records`, or an `asset` inside the recipe an input of type `recipe` takes. An input whose pack can't be resolved is read by its name, as any other field. The packs are looked up only once something is missing, so a hash the revision before gave only as words counts as named there: given to an `asset` input next, it refuses nothing, though its file is missing.
- **A file that was already gone refuses nothing,** and may move to another item. That is the design's rule for a revision: only an issue the last good one didn't have refuses it. A document's first revision has none before it, so it is answered as before. The design doesn't say so for a first revision outright; the question is with the owner.
- **This check speaks after the others.** It runs only when no other error refuses the revision. A world whose shape names a missing file is refused by the physics module first, as `physics_refused` at the world, with the field inside. The module reads a missing ragdoll profile as one that sets no limits, so where each bone has its own, this check alone refuses it.
- **Only a new call to the canvas side is held to this.** `deep-show run`, which plays a scenario from its start, isn't. A call played again was answered when its files were there; refusing it now would take back a revision the record has. An undo may go back to a revision whose file is gone, as it may to any issue that revision had.
- **A pack's own files stay with the pack's check.** An image a stored mesh holds, and a look the program ships, are there, though the store has no file of their own for them yet.
- **A file with a hash's name is stored only when its bytes are the ones to keep.** `crates/deep-show/src/evidence.rs`, `put`. A torn one is replaced.

## Consequences

- Each newly named file is read whole once, by the revision that first names it.
- A `deep_show` in a diagnostic mode that is refused after its document became current ([0187](0187-a-refused-deep-show-is-played-again-as-refused.md)) is neither presented nor recorded, and a failed write of its listing isn't noticed. That was so before.
- This check says nothing of a file named only inside another file, such as a look's texture or a file of a document this one shows, and its message says so. The listing names those of a look and of a document (ADR 0182), and still they refuse nothing.
- Files reached only through a pack's version, and documents the world gives with their stored text, aren't checked here.
- A call that also asks for a picture of the window (`out`) is answered by a second hub, which isn't held to this: it can be answered as presented and kept as refused. The product's hub sends no such call.
- An image found in a mesh is put in the store even when the call is a dry run or is refused for something else.
- After a failed write the next call pays for playing the kept calls again.
- Each put of a file that is already there reads it.
- A call refused with `asset_missing` is played again as refused ([0187](0187-a-refused-deep-show-is-played-again-as-refused.md)), also once its file is there. Its agent sends it again.
