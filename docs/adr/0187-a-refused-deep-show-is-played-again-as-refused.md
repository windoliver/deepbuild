# 0187: A refused deep_show is played again as refused

Status: accepted (#1790; it proves none of the issue's acceptance criteria).

## Context

The canvas core keeps the calls it has played and plays them again, on a fresh hub, when its world changes in a way the old one can't take. A refused call was kept with the others and judged again. A refusal can rest on what has changed since: a file that wasn't in the evidence store, a writer's quota. Judged again the call could apply, though its agent was told no, and the revisions after it were no longer the recorded ones.

## Decisions

- **A `deep_show` or `deep show` call that was refused is played again as refused, whatever its reason.** `crates/deep-show/src/canvas_side.rs`, `keep_refused`. It marks the kept call; a show and a patch so marked end as refused.
- **It isn't dropped,** because a refused whole revision of a minted document takes a number (#1721), and the patch after it keeps the number the record has for it.
- **What counts is the document's current revision, not the reply.** A call in a diagnostic mode, or one whose 3D frame holds numbers that aren't finite, can answer `refused` after its document became current. Its revision is there, so the call is kept and judged again as any other.
- **A refused show leaves the look as it was,** when it is first played and when it is played again. `crates/deep-show/src/hub/dry_run.rs`, `show_or_dry_run`. A document that names no look is drawn in the last look taken, and a revision that never became current must not choose it.
- **A refused dry run of a whole revision, and a call refused without a revision number, are dropped.** They left no revision and took no number.
- **Other calls are judged again as before:** a pack installed or uninstalled, a claim, a play, an input, and a `deep_show` that was applied. This record doesn't cover them.

## Consequences

- This changes a first play too. Before this record, a document that names no look was drawn in the look of whichever document had been refused before it.
- An agent whose call was refused sends it again once the cause is gone. Nothing applies by itself.
- The design says a patch refused with `not_your_layer` leaves a suggestion on your item, which only your gesture applies. Nothing in the canvas core keeps such a suggestion yet. One that does has to keep it apart from the played calls.
