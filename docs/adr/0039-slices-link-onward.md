# 0039: Slices link onward

Status: accepted (#1030). The design says what a slice links and how links count toward the cap under Reading by reference (Slices link onward); the decisions below are the ones written nowhere else.

## What a slice links

- **Four sources carry links.** `packages/reading/src/links.ts`, `linksOf`. A session, an ask, a run and a decision, the four the design names. A slice of one message, of an evidence file or of a wiki claim carries none: the design names no reference from them.
- **A session's links, in this order: its asks, its runs, its decisions, its evidence.** `ofSession`. The asks raised under it (`asks.session_id`); the runs whose claim it made (`runs.claim_id`, then `claims.session_id`); the decisions a `decision.applied` event applied to one of its asks; and the evidence its `claim.made` events cite. Each group is in the record's order. A decision your answer saved is the ask's link, one read further.
- **An ask, a run and a decision.** `ofAsk`, `ofRun`, `ofDecision`. An ask links its session, the decision saved from its answer (`decisions.ask_id`) and each decision applied to it. A run links the session of the claim it judged and the evidence its finish lists. A decision links the ask whose answer saved it and each ask it was applied to.
- **A session is matched by its letters and digits.** A handle holds a session's ID so, while the row its hooks made keeps the hyphens.
- **Every query starts from a table it can narrow.** The applied decisions are found from the `decision.applied` events by their kind's index, and a claim's cited evidence from the session's claims, so no read scans the event log.

## A link's line

- **From the record's columns, never from a transcript.** `askLink`, `runLink`, `decisionLink`, `sessionLinks`, `evidenceLinks`. An ask's kind, status and question; a run's check and outcome; a decision's state and answer; a session's agent, branch and status; an evidence file's kind, type and size.
- **One line of at most 120 characters.** `oneLine`. Each run of whitespace is one space, and a longer line is cut to 119 characters and `…`, never inside a surrogate pair.

## Links and the cap

- **Links come first, and take at most half a slice's room.** `packages/reading/src/slices.ts`, `carried`. At most 20, counted as JSON writes them, within half of what the cap leaves after the handle and the envelope; the text fills the rest, so a slice with links still holds text.
- **Every slice of a source carries its first links.** A continuation of a session's transcript carries them as its first slice does.
- **The cursor that lists the rest is `l<n>`.** `LINKS_CURSOR`. `deep read <handle> --slice l20` is a slice with no text and the links from the twenty-first, 20 at a time, each saying how many are left; a cursor at or past the last link names no slice.
- **`links_left_out` and `links_next` are absent when nothing was left out, and `links` when the source refers to nothing.** A slice with no links is a `reading.slice@1` as before; one with links is a `reading.slice@2`.

## What can be read

- **An ask and a run read as their rows.** `recordText`. An ask: its kind and status, its question, its options' labels and its answer. A run: its check and outcome, its tests run and passed, and its assertion, expected, actual, step and what it points to, each on a line when the record holds one. A quote is at such a handle when it is in that text.
- **A decision reads as before.** Only a decision in force resolves, to its answer. A link to one since revoked still carries its line.

## Delivered

- **A handle a reply linked is delivered from then on.** `packages/reading/src/index.ts`, `serve`. The job's `read` adds each link of the slice it returns to what that job was delivered, so the job may read it and cite it, and a linked session's messages with it. A handle no reply named stays refused.
- **The read tool's words stay.** `packages/reading/src/tools.mts`. #2897 and #2898 hold each tool's name, description and input schema to their bytes, so the tool's description still names the first four handle kinds and `reading.slice@1`; the job's prompt says what `links` are.

## `deep read` without `--json`

- **The links follow the text, one a line.** `readCommand`. `<handle>  <kind>  <line>`, then `<n> more links: deep read <handle> --slice l<n>` when some were left out, then the line that continues the text, last as before.
