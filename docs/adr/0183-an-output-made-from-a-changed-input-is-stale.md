# 0183: An output made from a changed input is stale

Status: accepted (#1790, part of acceptance criteria 9 to 11). The issue's Scope gives `made_from`, `derived_stale` and its fields, and that a stale entry blocks an export. The decisions below are the ones written nowhere else.

## Decisions

- **`made_from` is what the output entered the document with.** `crates/deep-show/src/verdict/closure.rs`, `closure_enter`. The hub keeps, by the output's hash, the inputs it had when the document first held them both. It reads the current revision before and after each show, presented or not. An undo gives an old output its old input, and an output under a new asset ID keeps what it was made from.
- **A restarted hub takes it from the listings its events name** (ADR 0182), oldest first. `closure_history`. It reads a revision's own document only when the event names no one readable listing, so the bytes of the revision that first held the output may be gone.
- **An input is what `made_by.input` names:** an asset ID, or a hash, alone or in the map a hub job writes, whose values are a hash or a list of them. A hash is entered under the asset ID that holds those bytes then. Anything else, such as a formula's source text, names no input.
- **What the history can't show is BLOCKED `made_from_unknown`,** neither fresh nor `derived_stale`. A revision whose event names no listing, several, or one that can't be read makes every output it held unknown. Events before ADR 0182 are such. When that revision's document is gone too, every output that any readable revision holds is unknown, whether before it or after. No other revision's listing, earlier or later, makes such an output known again: `document.closure`, the other checks and exports read BLOCKED until its job has run again and given other bytes.
- **An unknown output that names its input by hash is judged by its own record.** While the document holds that hash the output is fresh. Once it doesn't, the output is unknown if any readable revision held the hash or any revision has neither its listing nor its document. Otherwise the hash never was an asset, as an imported picture's source file, and is no input.
- **The marks are worked out on every read** from each asset record, so two outputs of the same bytes are judged apart though the listing holds them as one entry. `crates/deep-canvas/src/closure.rs`, `stale`. They come in the order the jobs must run; outputs that need each other, and those after them, come last in the order of the asset records. An output reached only through a stale output is marked with that output as its `input`, and its `was` and `now` are then equal.
- **A stale revision FAILs `document.closure`,** since the mark is what that check looks for. An export or a saved still of it answers with the same issues before it opens a file. Every other check of a claim on it is not run: it reads BLOCKED with those issues, so no question is recorded as asked before a person can see it. A malformed requirement reads BLOCKED there too, and INVALID once nothing is stale. The exceptions are `document.validate` and `document.changes`, which read the document's own fields and never an output's contents. A brief on such a claim is one BLOCKED row.

## Deviations from the Scope

The Scope works the mark out "from the listing on every read". The hub works it out from the first inputs it keeps, which each revision's own listing gives too. When a check names another `listing`, that one is compared by role and hash alone, so a missing or wrong `made_from` in it isn't raised.

The Scope blocks each check "that needs a stale entry". Here one stale or unknown output blocks every check of a claim on its document but the three above, so a check that never reaches the output is blocked too: a text layout beside an unused stale mesh, or a check of another deliverable of the same claim. What a check reaches (an item's parents, lights, looks and packs) is not worked out anywhere yet, and a narrower block that missed one would pass what it shouldn't.

## Not decided here

- Which call's reply carries `stale: [{entry, job}]`, what `job` holds, and what counts a job run or a started process: asked for the issue, and not built.
- An input the document no longer holds. The Scope marks an output when the revision holds its input under another hash, so an output whose input is gone, or whose `made_by` was changed to name another asset, isn't marked. Nor is one whose `made_by` gives a hash no asset held when it entered, as an imported picture's source file.
- A job that finishes after its input was swapped. If its record names the input by asset ID, the output enters with the content held then, which it wasn't made from; if by hash, with no input. Neither is marked.
- An imported picture whose source file never was an asset, or any output that names its input by asset ID, in a document with a revision that has neither a readable listing nor its document. It reads BLOCKED after every restart, also when it entered after that revision, and importing the same file again gives the same bytes and clears nothing.
- An old output put back after a restart, when no readable revision held it. It reads as entering then, since nothing readable shows it is older.
- Which asset was read when two hold the same bytes and `made_by` gives the hash. The first other record that holds them is taken, so a change to it marks the output while the second still holds the bytes, and a change to the second marks nothing.
- A job that runs again and gives the same bytes. When its record names the input by asset ID, nothing in the document tells the two runs apart and the output stays stale, or unknown. When it names the input by hash, the new hash clears it.
- Two outputs of the same bytes made from one asset ID at different times. The inputs are kept by the output's hash, so the second is given what the first was made from. It is the same content either way, unless two tools gave it.
- Two outputs that name each other by asset ID. Making one again marks the other, so once stale they stay so until their first input is put back.
