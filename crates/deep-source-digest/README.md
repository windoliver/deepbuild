# deep-source-digest

## What it is for

A build script's fingerprint of the build it is in (#579). `source_digest(manifest_dir)` is the SHA-256 over the crate's sources and those of every workspace crate it names by `path = "../<crate>"`, transitively, plus the workspace's `.gitignore` and `Cargo.lock`. Each file counts by its path and its bytes. It skips hidden entries and whatever the `.gitignore` names, and it prints `cargo:rerun-if-changed` for each file it reads. `fingerprint(manifest_dir)` folds that digest together with `rustc -V`, the target triple and the names of the enabled features. That makes it the environment fingerprint that a cache entry's build mark names: `deep-physics-rapier` and `deep-logic` reject an entry their own build didn't write.

## Where new code goes

- Everything is in `src/lib.rs`. Only build scripts call it, as a build-dependency.

## What it may import

Build support. Only `sha2` and `ignore`, at the versions `deep-show`'s build script already uses. It never imports another workspace crate.

## Deviations

- `src/lib.rs` copies `source_digest` from deep-show's build script, which keeps its own (#1901, #3299): the #3299 suite plants twins on that script's lines, so it doesn't call this crate.
