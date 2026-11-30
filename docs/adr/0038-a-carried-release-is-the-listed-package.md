# 0038: The canvas lint reads a carried release as the package its listing audits

Status: accepted (#2434's carry of icu_segmenter, which left the lint blocked on main).

## The decision

A path crate under `vendor/` that `lint/canvas/crates.json` names is, to the canvas lint, the third-party package of that name. The lint holds it to the listed version and to one resolved version, walks on into its dependencies, and does not scan its source or run clippy on it. Every other path crate joins the scope as before, a crate under `vendor/` with no listing included.

## Why

- **A carried tree is a release with rows.** `scripts/vendor-rebase.mjs check`, in the same lane, compares each folder under `vendor/` with its pinned release: every changed file has a row, every hunk the mark. So what the listing audited, the release at that version, is still what the tree holds, and what differs is named in `vendor/gpui-pre-apple/upstream/README.md`.
- **The scope rule was written for our own code.** It bans what a release may do behind an audit: a build predicate, `debug_assert!`, `unsafe`, a macro. icu_segmenter 2.3.0 was listed as "no float math" before #2434 carried it, and carrying it turned 395 lines of the release into findings and one stale listing.
- **Clippy can't take the tree as a root.** The tree sits under the workspace's folder and is no member, so `cargo clippy --manifest-path` refuses it, and the lint read `BLOCKED`. Excluding it would have clippy build the release alone with every feature on, for findings no one here can fix.
- **Unlisted, nothing changes.** A tree with no listing has no audit to stand on, so the scan reads it.

## What retires it

The last listed folder under `vendor/` going, when a release makes #2434's calls through core_maths.
