# 0182: An output made from a changed input is stale

Status: accepted (#1790, part of acceptance criteria 9 to 11). The issue's Scope gives `made_from`, `derived_stale` and its fields, and that a stale entry blocks an export. The decisions below are the ones written nowhere else.

## Decisions

- **`made_from` is what the output entered the document with.** `crates/deep-show/src/verdict/closure.rs`, `closure_enter`. The hub keeps, for each document, the input each output had when it first held them both, by the output's hash and by what its `made_by` names. It reads the current revision before and after each show, presented or not. An undo gives an old output its old input, and an output under a new asset ID keeps what it was made from.
- **An input is what `made_by.input` names:** an asset ID, or a hash, alone or in the map of hashes a hub job writes. A hash is entered under the asset ID that holds those bytes then. Anything else, such as a formula's source text, names no input.
- **A listing that would hold the same entries is kept,** with the `rev` that first wrote it. The Scope says a patch that changes no reference "names the same listing and writes none".
- **The marks are worked out on every read** from each asset record, so two outputs of the same bytes are judged apart though the listing holds them as one entry. `crates/deep-canvas/src/closure.rs`, `stale`. They come in the order the jobs must run; outputs that need each other come last, by asset ID. An output reached only through a stale output is marked with that output as its `input`, and its `was` and `now` are then equal.
- **A stale revision FAILs `document.closure`,** since the mark is what that check looks for. An export or a saved still of it answers with the same issues before it opens a file.

## Not decided here

- Which call's reply carries `stale: [{entry, job}]`, what `job` holds, and what counts a job run or a started process: asked for the issue, and not built.
- Which other checks need a stale entry and so are BLOCKED. Only exports and saved stills are blocked yet.
- An input the document no longer holds. The Scope marks an output when the revision holds its input under another hash, so an output whose input is gone, or whose `made_by` was changed to name another asset, isn't marked. Nor is one whose `made_by` gives a hash no asset held when it entered.
- What the hub keeps is in its memory. A document opened again after a restart enters its outputs anew, with the hashes held then, so one that names its input by asset ID and was stale before the restart reads fresh. That ends when `doc.patched` names the listing, a later part of #1790.
- A job that runs again and gives the same bytes leaves the same output, which stays stale: nothing in the document tells the two runs apart.
