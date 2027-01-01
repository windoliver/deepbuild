# 0188: A revision whose files can't be kept is refused

Status: accepted (#1790, acceptance criterion 3; it isn't proven by this record).

## Context

A document or a listing the canvas core couldn't write was still answered as `presented` or `applied`, and the hub then recorded a revision whose files weren't there. A revision that newly named a file the evidence store lacks was answered the same way. A document a crash had left torn was taken as stored, because a file with its name was there.

## Decisions

- **A document or listing that can't be written is refused, `evidence_unwritable`.** `crates/deep-show/src/canvas_side.rs`, `taken_back`. The core lets go of the call and of the hub that played it, and plays the kept calls again, so the revision before it is current. The refused call took no number: sent again, it gets the number it would have had.
- **A revision that newly names a file the store lacks is refused, `asset_missing`, at the path that names it.** `crates/deep-show/src/evidence.rs`, `newly_missing`. It follows the design's rule for a revision: only an issue the last good one didn't have refuses it. So a document's first revision, and a file that was already gone, are answered as before. A file counts when an item, a shot, a strip or a spoken line names it, by its hash or by its record's name: a record under `assets` that none of them names refuses nothing. A file that was already gone may move to another item.
- **A file with a hash's name is stored only when its bytes are the ones to keep.** `crates/deep-show/src/evidence.rs`, `put`. A torn one is replaced.

## Consequences

- After a failed write the next call pays for playing the kept calls again.
- Each put of a file that is already there reads it.
- A call refused with `asset_missing` is played again as refused ([0187](0187-a-refused-deep-show-is-played-again-as-refused.md)), also once its file is there. Its agent sends it again.
