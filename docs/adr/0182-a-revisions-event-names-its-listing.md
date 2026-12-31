# 0182: A revision's doc.patched event names its listing

Status: accepted (#1790, a part of its Scope and of acceptance criterion 4). The Scope says the listing is "named by the revision's `doc.patched` event" and that a patch that changes no reference names the same listing and writes none. It doesn't say in which field.

## Decisions

- **The listing's hash is in the event's `evidence`, after the revision's own hash.** `packages/hub/src/hub-canvas.ts`, `recordRevision`. The schema already takes any number of hashes there, so `doc.patched@2` is unchanged and older events still read. When the core can't write the listing, the revision is recorded and its event names none.
- **A new field of `data` was rejected.** `doc.patched@2` is frozen and is never edited in place (`packages/contracts/README.md`), and the acceptance tests of #96 take versions 1 and 2 alone.
- **A reader knows the listing by its bytes.** `crates/deep-show/src/verdict/closure.rs`, `closure_named`. It leaves the event's own `data.hash` out, then takes a hash whose bytes hash to it, read as one whole listing and name this document. The `rev` isn't compared, since a kept listing holds an older one. An event that names none, or more than one, names nothing: it is never guessed.
- **A kept listing keeps the `rev` that first wrote it.** `closure_listing`. The revision's entries are compared with those of the last listing named. When they are equal the hash is named again and nothing is written. After a restart the last one is the newest recorded event's.
- **A scenario's `state` folder holds a copy of the listing beside its layer files.** `closure_beside_layers`, for events `deep-show run` writes. The acceptance tests of #96 hold that each hash such an event names is a file of that folder. `restore` tells the listing from a layer file by the same reading. Such an event names its layer files, never the revision's hash, so the listing comes last. If the copy is gone or damaged the document stops there, as for any file the event names (#1412): at the first revision that names it, which can be long before the last.

## Not decided here

- **A named listing can be gone.** The listing isn't synced before its event (criterion 3). The hub doesn't put it in the evidence store's index, and the retention pass removes only indexed files, so nothing removes a listing today, one no revision names included. When this was decided an indexed listing would have left after 30 days; since [0184](0184-a-recorded-revision-keeps-the-files-it-names.md) the pass keeps each file a `doc.patched` event names, so criterion 5 can index it. That pass reads a named listing as it reads a revision: a lost one holds no names, since the index doesn't hold it, and while a damaged one lies there the pass removes nothing that no other rule keeps. Once criterion 5 indexes listings, a lost one stops the pass too, as a lost revision does. An unreadable one is not named again: the next revision writes its own.
- **What a restarted hub learns from the listing about a job output's first inputs** is criteria 9 to 11.
