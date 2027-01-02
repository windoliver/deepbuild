# 0186: A revision is recorded once its files are synced, after the reply

Status: accepted (#1790, acceptance criteria 3 and 4; neither is proven by this record). It changes one sentence of [0182](0182-a-revisions-event-names-its-listing.md).

## Context

The Scope asks that every file a revision adds is synced with its folder before any sync of the record that can make its `doc.patched` event durable, and that a patch's reply waits for no sync. The hub appended the event before it replied. It synced nothing first, and while storing the document again it synced once inside the reply. What the canvas core refuses when a file can't be kept is [0188](0188-a-revision-whose-files-cannot-be-kept-is-refused.md).

## Decisions

- **The reply goes first, then the sync, then the event.** `packages/hub/src/hub-canvas.ts`, `recordBehind`. The app is handed the revision before the reply, as before. Revisions are recorded one at a time, in the canvas core's order.
- **Appending first and syncing before the record's next sync was rejected.** SQLite can sync its log by itself in any later commit, when it checkpoints, and nothing can wait there for other files.
- **What is synced is the document, its listing and each entry the listing names.** The store skips what it has already synced.
- **After the reply the document isn't written again.** The core wrote it before the reply, under its hash. The hub tells the store the file is in place (`inPlace`). The store reads it, and when its bytes match the hash it indexes and syncs that file (`packages/evidence/src/index.ts`, `save`). Every other `put` writes its copy and syncs it before it replaces a file, as before (#1410). So no write of the document can fail once the revision is answered. A file a crash left torn doesn't match, and is replaced, by the store and by the core's own `put` (`crates/deep-show/src/evidence.rs`).
- **A read of the log waits for the revisions still being recorded,** and so does every query of the record for `doc.patched` in the hub but one, a stop's size reading. One that names a document waits for that document's alone (`saving`), so the first show of another document waits for no sync. A play, an ask's figures and the retention pass wait for all (`revisionsRead`). A stop of the hub waits for them too. A hook waits for none: a stop's size and scope are read from what is recorded by then, so an item of a revision still being saved can be missing from that reading, which never decides a verdict. A stop is held for its checks, and a document check waits for its own document's revision. An open taste card's pin is no query: it moves to a new revision when the event lands.
- **A verdict that took over an earlier claim's result names the revision that result read,** so a new revision makes it stale too. `packages/hub/src/doc-checks.ts`, `revisionsCounted`. A document check takes over no result of another revision, though no file in the repo changed (`packages/hub/src/gate-runner.ts`, `carriedFrom`).

## Consequences

- A hub killed between the reply and the event loses a revision it had answered. Before, only a power cut did.
- When a sync or the append fails after the reply, the revision isn't recorded, though the core holds it and the screen shows it until the hub starts again. The hub's log says so, and the session that showed it is told, the way it is told when the app can't draw a revision (`tellUnsaved`). A document check of it, a played one too, reads `BLOCKED`, `revision_unrecorded`, so no claim passes on it. Until a later revision is saved it is the one a claim's check is asked of, so a claim doesn't take over the result of the revision before. That holds also after the canvas core alone starts again and opens the document at its last saved revision: the check asks the record for the revision it names before it asks the core (`documentCheck`). A verdict already given on that one stays, and names it. The hub doesn't try again by itself: showing the document again saves it, as the next revision. The lost revision is missing from the history, and after a restart an undo of the later one goes back to the revision before both.
- A revision shown by a person with `deep show`, which no session made, has only the log line.
- An event of the same session can land in the log before the revision's own. The revision's `ts` is the time of its reply.
