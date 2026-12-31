# 0182: An output made from a changed input is stale

Status: accepted (#1790, part of acceptance criteria 9 to 11). The issue's Scope gives `made_from`, `derived_stale` and its fields, and that a stale entry blocks an export. The decisions below are the ones written nowhere else.

## Decisions

- **`made_from` is what the output entered the document with.** `crates/deep-show/src/verdict/closure.rs`, `closure_enter`. The hub keeps, for each document, the input each output had when it first held them both, by the output's hash and by what its `made_by` names. It reads the current revision before and after each show, presented or not, and the first time it needs them it reads every earlier revision it holds, oldest first. A hub that restarts opens a document with those revisions, so it finds each output's first input again. An undo gives an old output its old input, and an output under a new asset ID keeps what it was made from.
- **An input is what `made_by.input` names:** an asset ID, or a hash, alone or in the map a hub job writes, whose values are a hash or a list of them. A hash is entered under the asset ID that holds those bytes then. Anything else, such as a formula's source text, names no input.
- **A listing that would hold the same entries is kept,** with the `rev` that first wrote it. The Scope says a patch that changes no reference "names the same listing and writes none".
- **The marks are worked out on every read** from each asset record, so two outputs of the same bytes are judged apart though the listing holds them as one entry. `crates/deep-canvas/src/closure.rs`, `stale`. They come in the order the jobs must run; outputs that need each other, and those after them, come last in the order of the asset records. An output reached only through a stale output is marked with that output as its `input`, and its `was` and `now` are then equal.
- **A stale revision FAILs `document.closure`,** since the mark is what that check looks for. An export or a saved still of it answers with the same issues before it opens a file. Every other check of a claim on it is not run: it reads BLOCKED with those issues, so no question is recorded as asked before a person can see it. The exceptions are `document.validate` and `document.changes`, which read the document's own fields and never an output's contents. A brief on such a claim is one BLOCKED row.

- **An output whose first input can't be established is BLOCKED `made_from_unknown`,** neither fresh nor `derived_stale`. This is an output that the oldest readable revision already holds, in a document whose earlier revisions' bytes are gone, with its input named by asset ID. `document.closure`, the other checks and exports read BLOCKED until its job has run again and its output is entered as the job's reply gives it, and the listing gives that output no `made_from` for the input.

## Deviation from the Scope

The Scope blocks each check "that needs a stale entry". Here one stale or unknown output blocks every check of a claim on its document but the three above, so a check that never reaches the output is blocked too: a text layout beside an unused stale mesh, or a check of another deliverable of the same claim. What a check reaches (an item's parents, lights, looks and packs) is not worked out anywhere yet, and a narrower block that missed one would pass what it shouldn't.

## Not decided here

- Which call's reply carries `stale: [{entry, job}]`, what `job` holds, and what counts a job run or a started process: asked for the issue, and not built.
- An input the document no longer holds. The Scope marks an output when the revision holds its input under another hash, so an output whose input is gone, or whose `made_by` was changed to name another asset, isn't marked. Nor is one whose `made_by` gives a hash no asset held when it entered.
- An old output put back after a restart, when the only revisions that held it are gone. It reads as entering then, since nothing readable shows it is older. That ends when `doc.patched` names the listing, a later part of #1790.
- An input named by a hash that no readable revision holds. The output gets no `made_from` for it and isn't marked. Either the source was swapped in a revision that is gone, or the hash is of a file that never was an asset of the document, as an imported picture's is, and nothing tells the two apart.
- A history the hub's own list starts late, as for revisions recorded before #1721. The first one listed reads as the document's first.
- Which asset was read when two hold the same bytes and `made_by` gives the hash. The first other record that holds them is taken, so a change to it marks the output while the second still holds the bytes, and a change to the second marks nothing.
- A job that runs again and gives the same bytes. When its record names the input by asset ID, nothing in the document tells the two runs apart and the output stays stale. When it names the input by hash, the new hash clears the mark.
- Two outputs that name each other by asset ID. Making one again marks the other, so once stale they stay so until their first input is put back.
