# 0187: A refused deep_show is played again as refused

Status: accepted (#1790; it proves none of the issue's acceptance criteria).

## Context

The canvas core keeps the calls it has played and plays them again, on a fresh hub, when its world changes in a way the old one can't take. A refused call was kept with the others and judged again. A refusal can rest on what has changed since: a file that wasn't in the evidence store, a writer's quota. Judged again the call could apply, though its agent was told no, and the revisions after it were no longer the recorded ones.

## Decisions

- **A `deep_show` or `deep show` call that was refused is played again as refused, whatever its reason.** `crates/deep-show/src/canvas_side.rs`, `keep_refused`. It marks the kept call; a show and a patch so marked end as refused.
- **It isn't dropped,** because a refused whole revision of a minted document takes a number (#1721), and the patch after it keeps the number the record has for it.
- **One refused without a revision number is dropped:** it left nothing behind.
- **Other calls are judged again as before:** a pack installed or uninstalled, a claim, a play, an input. This record doesn't cover them.

## Consequences

- An agent whose call was refused sends it again once the cause is gone. Nothing applies by itself.
- The design says a patch refused with `not_your_layer` leaves a suggestion on your item, which only your gesture applies. Nothing in the canvas core keeps such a suggestion yet. One that does has to keep it apart from the played calls.
