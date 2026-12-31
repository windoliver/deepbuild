# 0184: A recorded revision keeps the files it names

Status: accepted (#1790, the part of acceptance criteria 5 and 6 that is the evidence store's own pass; neither is proven by it).

## Context

The evidence store's retention pass removes a file 30 days after it was last stored unless something cites it. A `doc.patched` event didn't count, so a document nobody had touched for 30 days lost its newest revision and its assets, and after a restart every call on it was refused with `asset_missing`. The design (Evidence) already says the pass keeps what a current revision, or one an undo step can still return to, lists; the pass didn't.

## Decision

The pass keeps every file a `doc.patched` event lists as evidence, and the files reached from one: a stored file that starts as JSON is read for hashes, and each file those name is kept and read the same way. That finds an asset a document names, and a take named only by a sound record or a page named only by a shell.

Every recorded revision counts, not only the current one. An undo can return to any revision in the document's count, and nothing yet says how long undo steps are kept.

A pass that can't tell keeps. If a revision, or a stored JSON file one reaches, can't be read whole, the pass removes nothing that no other rule keeps, and the hub's log names the file. If the record's own read fails, the pass stops before it removes anything. Two kinds of file count as holding no names: one the store's index doesn't hold and the disk doesn't have, as a revision that left before this rule or a hash that never was a stored file, and a sealed one, which the canvas can't read either.

## Consequences

- Superseded revisions and the assets only they name now stay for good. Nothing bounds that growth: each revision adds its whole document, and each replaced asset its bytes. The design's record size doesn't count evidence, so no number there covers it. Letting them go waits for a limit on undo steps.
- Whenever the store lists a file as due that no other rule keeps, each pass reads every recorded revision and every stored JSON file reached from one, whole, and the start of each other file they name. A series batch is listed at any age and a document from 29 days, so a hub with a series source or a document that old does this at every start, before the hub is ready. One reading, no budget: a pass over 1,000 revisions naming 100 assets took 0.7 s with documents of 20 KiB and 1.3 s with documents of 200 KiB, on the Linux test machine at a load near 6.
- A file named only inside a stored file that isn't JSON, such as an SVG or a program, isn't found.
- An asset only a pack's manifest names isn't found from the document, which names the pack by its version. It is found from the closure listing the revision's event names ([0182](0182-a-revisions-event-names-its-listing.md)), and so kept. An event that names no listing, as every one before 0182, leaves it unfound, so the design's rule, which covers it, is met in part. The hub doesn't fetch such an asset again by itself: it fetches a pack's asset when a whole document naming it by hash is shown, or when a job asks for it.
- What left before this rule doesn't come back.
- While one revision's file is damaged, or its bytes are gone though the index holds it, this pass keeps all that is due to leave, transcripts included. Nothing in the product repairs a damaged revision, and a lost one comes back only if the same bytes are stored again, so this can last. A hub that stopped between removing a revision's file and noting it, before this rule, starts in that state. The only sign is the line in the hub's log.
- A file that isn't JSON is read only at its start, so a stored JSON file damaged at its first byte is taken for one.
- A file due to leave that a patch first names while the pass runs can still be removed.

## Not decided here

Saves, held checkpoints and goldens as roots, the pack store's sweep, the cache manifest, and when a superseded revision may leave.
