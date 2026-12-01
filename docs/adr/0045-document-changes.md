# 0045: The document.changes check kind

Status: accepted (#3224). The issue's Scope gives the check's input, its result, its code and its fix, and the design states them under Check input: `document.changes` and in the Decided row What an agent's revision may change. The suite's README, `tests/acceptance/3224/README.md`, gives the row's fields. The decisions below are the ones written nowhere else.

## What is read

- **The working agent's entries are those in its layers.** `crates/deep-canvas/src/changes.rs`, `layers_written_by` and `held_in`; `crates/deep-show/src/verdict/changes.rs`, `changes_read`. The claim's session gives the writer, and a layer is the agent's when its `writer` is that writer's text, read on each side from that side's own `layers`. An item is read when its `layer` is one of them. An entry of another map is read by the owners the hub holds for the document: a stored document's own, and for a `deep_show` document that more than one layer writes, what #96 holds of it, brought up to its newest revision for the read (`Hub::as_shared`). A `deep_show` document with one layer has one writer, so every such entry is its writer's and nothing more is brought up.
- **Equal JSON is unchanged, and the rest is compared in canonical form.** `crates/deep-canvas/src/changes.rs`, `changes_since` and `canonical_entry`. An entry whose value equals its value at `since` is unchanged with nothing more read. Any other is brought to its canonical form alone, as `{map: {id: entry}}` under the document shape of the build's kinds, which is the form the revision hash writes, so key order, a param at its default and a float's digits never read as a change.
- **The first path that differs is read on the canonical values.** `crates/deep-canvas/src/changes.rs`, `first_difference`. Members are walked by code point and list elements by index, to the first value that differs. Two lists of different lengths differ at the list's own path, and a member only one side holds differs at that member.
- **A collection in `within` is read at `since`.** `crates/deep-canvas/src/changes.rs`, `named_at`. A name that is a collection at `since` brings its `members` as they were then, and the collection's own entry is inside the bound. Members the working agent adds later widen nothing.
- **A created ID that `within` names is inside the bound,** under `created: refuse` too. `crates/deep-canvas/src/changes.rs`, `changes_since`.

## Where `since` comes from

- **A revision is found by its hash.** `crates/deep-show/src/verdict/changes.rs`, `revision_hashed`. A `deep_show` document's rows are searched, less the refused ones, and the row's own document is the base, with the owners #96 holds at that revision when several layers write it; a stored document's revisions are rebuilt as its history rebuilds them. Each deliverable whose history holds the hash is read.
- **A base that can't be rebuilt is BLOCKED `asset_missing`.** The row names the hash under `revision`, and under `rev` the number the record lists it at when its bytes are gone from the evidence store. A hash no revision of any deliverable carries reads the same way, with no `rev`.
- **A session the hub doesn't know is BLOCKED `no_session`,** since no layer can then be read as the working agent's.

## What a row says

- **The lists are on the row,** `changed`, `created`, `removed` and `unchanged`, with `results` holding `{doc, id, path}` for each changed ID. `crates/deep-show/src/verdict/changes.rs`, `document_changes_row`.
- **One issue per ID.** Its `path` is the first path that differs, or the entry's own path for one removed or created, and its `actual` is `changed`, `removed` or `created`.
- **The fix is ops that put the whole entry back.** `crates/deep-canvas/src/changes.rs`, `put_back` and `set_back`. A changed item gets one `set` per top-level field that differs: `params` and `at` whole, `lod`, and the item's own fields a patch sets. A field the item lacked at `since` gets an `unset` where a patch unsets it. When one differing field has no such op, as `kind`, `modifiers` and a `material` the item lacked have none, the fix is a `delete` of the item and a `create` of it as it was, in one patch, since a part fix would leave the entry changed. A removed item gets a `create` and a created one a `delete` with `cascade: false`. No patch op writes an entry outside `items`, so its fix is text.
- **A bound the working agent's session wrote is INVALID `bound_edited`.** `crates/deep-show/src/verdict/changes.rs`, `parse`. The check input says so with `by: "agent"`, as #3263's need and #184's bot do, and the row names `within`. The hub's lock on a definition's hash is what refuses an edited definition on a real claim; this is the same refusal where a scenario states the input.
- **An input the check can't read is INVALID `bad_input`,** naming `since`, `within` or `created`. `created` has no default.
- **`timing.check_ms` is the whole row's time:** reading the input, finding `since` and the comparison.
- **The code is not in the core's catalog list.** `crates/deep-canvas/src/document/mod.rs`, `CORE_CODES`. The kit asks each code there for a planted fixture of one document, and this code needs two revisions, so it is raised as `geometry.attribute` is, by its check alone.
