# 0186: A revision is recorded once its files are synced, after the reply

Status: accepted (#1790, acceptance criteria 3 and 4; neither is proven by this record). It changes one sentence of [0182](0182-a-revisions-event-names-its-listing.md).

## Context

The Scope asks that every file a revision adds is synced with its folder before any sync of the record that can make its `doc.patched` event durable, and that a patch's reply waits for no sync. The hub appended the event before it replied. It synced nothing first, and while storing the document again it synced once inside the reply. A document or listing that couldn't be written was still answered as `presented`.

## Decisions

- **The reply goes first, then the sync, then the event.** `packages/hub/src/hub-canvas.ts`, `recordBehind`. The app is handed the revision before the reply, as before. Revisions are recorded one at a time, in the canvas core's order.
- **Appending first and syncing before the record's next sync was rejected.** SQLite can sync its log by itself in any later commit, when it checkpoints, and nothing can wait there for other files.
- **What is synced is the document, its listing and each entry the listing names.** The store skips what it has already synced.
- **After the reply the document isn't written again.** The core wrote it before the reply, under its hash. The hub tells the store the file is in place (`inPlace`). The store reads it, and when its bytes match the hash it indexes and syncs that file (`packages/evidence/src/index.ts`, `save`). Every other `put` writes its copy and syncs it before it replaces a file, as before (#1410). So no write of the document can fail once the revision is answered. A file a crash left torn doesn't match, and is replaced, by the store and by the core's own `put` (`crates/deep-show/src/evidence.rs`).
- **A read of the log waits for the revisions still being recorded,** and so does every query of the record for `doc.patched` in the hub. One that names a document waits for that document's alone (`saving`), so the first show of another document waits for no sync. A claim's size and scope, a play, an ask's figures and the retention pass wait for all (`revisionsRead`). A stop of the hub waits for them too. A hook waits for none. An open taste card's pin is no query: it moves to a new revision when the event lands.
- **A document or listing that can't be written is refused, `evidence_unwritable`.** `crates/deep-show/src/canvas_side.rs`, `taken_back`. The core lets go of the call and of the hub that played it, and plays the kept calls again, so the revision before it is current.
- **A revision that newly names a file the store lacks is refused, `asset_missing`, at the path that names it.** `crates/deep-show/src/evidence.rs`, `newly_missing`. It follows the design's rule for a revision: only an issue the last good one didn't have refuses it. So a document's first revision, and a file that was already gone, are answered as before. A file counts when an item, a shot, a strip or a spoken line names it, by its hash or by its record's name: a record under `assets` that none of them names refuses nothing. A file that was already gone may move to another item.
- **A refused `deep_show` is played again as refused, whatever its reason.** `canvas_side.rs`, `keep_refused`. The core plays its kept calls again when its world changes, and a refusal can rest on what has changed since: a file, a pack, a session. Judged anew it could apply, though its agent was told no, and the revisions after it would no longer be the recorded ones. The call isn't dropped, because a refused whole revision takes a number (#1721). One that took none, such as a call on a document no panel holds, is let go.

## Consequences

- A hub killed between the reply and the event loses a revision it had answered. Before, only a power cut did.
- When a sync or the append fails after the reply, the revision isn't recorded, though the core holds it and the screen shows it until the hub starts again. The hub's log says so, and the session that showed it is told, the way it is told when the app can't draw a revision (`tellUnsaved`). A document check of it reads `BLOCKED`, `revision_unrecorded`, so no claim passes on it. The hub doesn't try again by itself: showing the document again saves it, as the next revision. The lost revision is missing from the history, and after a restart an undo of the later one goes back to the revision before both.
- A revision shown by a person with `deep show`, which no session made, has only the log line.
- An event of the same session can land in the log before the revision's own. The revision's `ts` is the time of its reply.
- After a failed write the next call pays for playing the kept calls again.
