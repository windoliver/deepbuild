# 0182: A revision's doc.patched event names its listing

Status: accepted (#1790, a part of its Scope and of acceptance criterion 4). The Scope says the listing is "named by the revision's `doc.patched` event" and that a patch that changes no reference names the same listing and writes none. It doesn't say in which field.

## Decisions

- **The listing's hash is in the event's `evidence`, after the revision's own hash.** `packages/hub/src/hub-canvas.ts`, `recordRevision`. The schema already takes any number of hashes there, so `doc.patched@2` is unchanged and older events still read. The hub also keeps the listing in the evidence store's index, as `canvas.closure`, when the name changes.
- **A new field of `data` was rejected.** `doc.patched@2` is frozen and is never edited in place (`packages/contracts/README.md`), and the acceptance tests of #96 take versions 1 and 2 alone.
- **A reader knows the listing by its bytes.** `crates/deep-show/src/verdict/closure.rs`, `closure_named`. It leaves the event's own `data.hash` out, then takes a hash whose bytes hash to it, read as one whole listing and name this document. The `rev` isn't compared, since a kept listing holds an older one. An event that names none, or more than one, names nothing: it is never guessed.
- **A kept listing keeps the `rev` that first wrote it.** `closure_listed`. The revision's entries are compared with those of the last listing named. When they are equal the hash is named again and nothing is written. After a restart the last one is the newest recorded event's.

## Not decided here

- **A document opened from a scenario's `state` folder names no listing.** Its events are written by `deep-show run` alone, never by the hub, and `restore` and the acceptance tests of #96 read every hash in their `evidence` as a layer file of that folder.
- **A named listing can be gone.** The listing isn't synced before its event (criterion 3), and no retention rule keeps it yet (criterion 5). An unreadable one is not named again: the next revision writes its own.
- **What a restarted hub learns from the listing about a job output's first inputs** is criteria 9 to 11.
