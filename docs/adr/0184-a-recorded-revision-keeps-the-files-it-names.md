# 0184: A recorded revision keeps the files it names

Status: accepted (#1790, the part of acceptance criteria 5 and 6 that is the evidence store's own pass; neither is proven by it).

## Context

The evidence store's retention pass removes a file 30 days after it was last stored unless something cites it. A `doc.patched` event didn't count, so a document nobody had touched for 30 days lost its newest revision and its assets, and after a restart every call on it was refused with `asset_missing`.

## Decision

The pass keeps every file a `doc.patched` event lists as evidence, and every file reached from one: a stored file that starts as JSON is read for hashes, and each file those name is kept and read the same way. That finds an asset a document names, and a take named only by a sound record or a page named only by a shell.

Every recorded revision counts, not only the current one. An undo can return to any revision in the document's count, and nothing yet says how long undo steps are kept.

A revision whose document has already left names nothing, and doesn't stop the pass.

## Consequences

- Superseded revisions and the assets only they name now stay for good, so the store grows with a document's history. Letting them go waits for a limit on undo steps.
- When any file is due to leave and nothing else cites it, each pass reads every recorded revision, at the hub's start too. That time isn't measured here.
- A file named only inside a stored file that isn't JSON, such as an SVG or a program, isn't found.
- What left before this rule doesn't come back.
- A file due to leave that a patch first names while the pass runs can still be removed.

## Not decided here

Saves, held checkpoints and goldens as roots, the pack store's sweep, the cache manifest, and when a superseded revision may leave.
