# 0182: An output made from a changed input is stale

Status: accepted (#1790, part of acceptance criteria 9 to 11). The issue's Scope gives `made_from`, `derived_stale` and its fields, and that a stale entry blocks an export. The decisions below are the ones written nowhere else.

## Decisions

- **`made_from` is what the output was first listed with.** `crates/deep-show/src/verdict/closure.rs`, `closure_inputs`. The first listing that holds an output, by its name and hash, takes its input's hash from the document of that revision. Every later listing copies it from the newest listing that holds the same output, so an undo gives an old output its old input.
- **An input is the asset ID in `made_by.input`.** A `made_by` whose `input` names no asset of the document, such as a formula's source text, gives an empty `made_from` and is never stale.
- **A listing that would hold the same entries is kept,** with the `rev` that first wrote it. The Scope says a patch that changes no reference "names the same listing and writes none".
- **The marks are worked out on every read** from the entries and the hashes the document holds. `crates/deep-canvas/src/closure.rs`, `stale`. They come in the order the jobs must run. An output reached only through a stale output is marked with that output as its `input`, and its `was` and `now` are then equal.
- **A stale revision FAILs `document.closure`,** and an export of it answers `blocked` with the same issues before it opens a file.

## Not decided here

- Which call's reply carries `stale: [{entry, job}]`, what `job` holds, and what counts a job run or a started process: asked on the issue's behalf, and not built.
- Which other checks need a stale entry and so are BLOCKED. Only the export is blocked yet.
- The listings a hub has written are held in its memory. A document opened again after a restart lists its outputs anew, with the hashes held then, so an output that was stale before the restart reads fresh. That ends when `doc.patched` names the listing, which is a later part of #1790.
- A job that runs again and gives the same bytes leaves the same output, which stays stale: nothing in the document tells the two runs apart.
