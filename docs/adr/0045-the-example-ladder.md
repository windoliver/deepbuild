# 0045: The example ladder

Status: accepted (#945). The design says what the ladder is under Five ways in (the agent-tools paragraph); the decisions below are the ones written nowhere else.

## Where an example lives

- **A ladder example is a gallery example with a name.** `crates/deep-show/gallery/gallery.json`. Its entry carries `name`, `steps`, `golden`, `goal` and `bot` beside #412's fields, and its document, its logic source and the assembled program sit beside the index, the program under the source's name with `.wasm`. An entry with no `name` keeps #412's rule.
- **Lines are counted on the stored bytes.** `crates/deep-show/src/ladder.rs`, `lines`. The line feeds of the document plus those of the source. An entry over 200 is no row: the listing names it under `refused` with its count.
- **What an example uses is read from its bytes.** `uses`. Each distinct `kind` of its document's items, and each export its stored program imports from `lib:<interface>` that a first-party interface declares. The grade is 1 for at most 3, 2 for at most 6, 3 for at most 10 and 4 for more, and a grade written in the index is never served.
- **An installed example's assets come with it.** `crates/deep-show/src/kinds/ladder_files.rs`, `keep`. A document shown names its assets by hash; one the evidence store lacks and the installed gallery holds is put in the store first, so an example read from `deep_kinds` shows as it is.

## The corpus run

- **`corpus_run` is a call of `deep-show run`.** `crates/deep-show/src/corpus_run.rs`. It plays each ladder example of the gallery in use in the scenario's first document, one after another, and answers one record a example in the listing's order. A record is a `corpus_runs` entry, so the same object goes before a listing.
- **The bot is the example's own.** The play is `deep_logic::play::play` with the entry's `bot` over its declared span, and every later part runs on the track that play recorded.
- **Seeks are read where play is.** The logic call runs the span and one checkpoint interval more, seeks to steps 150, 300 and 600 as the state after that many steps, and each seek's full-state hash at the checkpoint it reaches is held to play's at the same step.
- **A golden is two values.** Each logic item's full-state hash at the golden step, and the SHA-256 of the object-ID frame there: the frame's size, then for each pixel the ID of the item whose box holds it in draw order. No picture is compared.
- **A mode that hasn't run is BLOCKED with one ask.** `cross_machine` reads the x86_64 lane's record of the tree the call names, by the piece's bake keys, and asks for #1090 without one. `web` compares the step hashes the call gives for the example with the app's, and asks for #172 without them.

## The listing and the coverage report

- **Verified is six parts and the steps.** `crates/deep-show/src/kinds/ladder_listing.rs`, `ladder_row`. An example's last run on this module-set digest played at least its declared steps and its seek, golden, bot, logic.determinism, cross_machine and web parts read PASS. A short run reads INCONCLUSIVE with its count, and any other open part names itself in the reason.
- **Which module counts is the index's to say.** `kinds_coverage`; `ladder::module_state`. A module with a ladder part of its own is `part` with its issue, graph, vector, record and sheet are `left out`, and any other is `counted` only when `gallery.json`'s `batches` says its batch issue has closed, else `no examples`.
- **The smallest example is by line count, then by number.**

## Delivered

- Twelve first examples, `logic_01` to `logic_06` and `marks2d_01` to `marks2d_06`; the planted programs `ladder_grade_as_written`, `corpus_plays_nothing`, `ladder_smallest_by_number` and `web_systems_swapped`, and the build feature `test-ladder-kind`. Proof: `tests/acceptance/945/`.
