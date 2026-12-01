# 0040: The canvas lint reads a carried release as the package its listing audits

Status: proposed with PR 4079, for the owner's merge. It changes what a check reads, so the merge is the approval.

## The decision

A path crate whose manifest is `vendor/<its name>/Cargo.toml` and that `lint/canvas/crates.json` names is, to the canvas lint, the third-party package of that name. The lint holds it to the listed version and to one resolved version, walks on into its dependencies, which must be listed too, and does not scan its source or run clippy on it. Every other path crate joins the scope as before: one under `vendor/` with no listing, one listed and kept anywhere else, one deeper under `vendor/`.

## Why

- **The scope rule was written for our own code.** It bans what a release may do behind an audit: a build predicate, `debug_assert!`, `unsafe`, a macro. icu_segmenter 2.3.0 was listed as "no float math" before #2434 carried it for three hunks, and carrying it turned 395 lines of the release into findings and its listing into a stale one. It was swept in, not meant: the lint takes any package with no source in cargo's metadata for ours.
- **Clippy can't take the tree as a root.** The tree sits under the workspace's folder and is no member, so `cargo clippy --manifest-path` refuses it and the lint read `BLOCKED`. Excluding it would have clippy build the release alone with every feature on, for findings no one here can fix.
- **A carried tree's changes are rows.** `scripts/vendor-rebase.mjs check`, in the same lane, compares each folder under `vendor/` with its pinned release: every changed file has a row in `vendor/gpui-pre-apple/upstream/README.md`, every hunk the mark. For icu_segmenter that is one file, `src/complex/lstm/matrix.rs`, three hunks.

## What it gives up

- **A carried hunk is under no canvas rule.** What the scan and clippy would have said of it, nothing says. Its row and its mark are what a reviewer reads, and the listing's entry says the tree is carried.
- **The carried-patch check is not an audit.** It doesn't follow a link, it skips a tree's own `upstream/` and `target/`, a new file passes on one row and one mark whatever its size, and a file the release had and the tree lacks goes unnoticed. Code of ours put in a listed tree as a new marked file would be read by neither check; it would still need a row and a listing, both in a diff someone reads.
- **A tree linted with `--root` brings no carried-patch check.** There the listing alone stands for the tree.
- **Unlisted is still blocked here.** A release carried by `[patch]` with no listing joins the scope, and clippy still refuses it as a root.

## What retires it

The last listed folder under `vendor/` going, when a release makes #2434's calls through core_maths.
