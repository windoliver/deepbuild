# Dispute: the first draft exports a document that has no revision

Criterion 3 of #5685, `#5685.136db695`, its web half. The first draft is the second test of
`tests/acceptance/5685/web.test.ts`.

## What the first draft asks

One `deep-show run` holds two scenes as stored documents (`docs.<id>.document`), one whose LUT isn't in the store and one
whose LUT has a NaN in it, and exports each for the web. The export has to answer the intake's code and write no page.

## Why no right program can pass it

`docs.<id>.document` seeds a shared document (`seeds`, `crates/deep-show/src/shared/minted.rs`). `export` reads the
document's current revision among the hub's own rows (`export_run` through `Hub::current`,
`crates/deep-show/src/export/run.rs`), and a seeded document has none. So the export answers `no_revision` before it
reads a look. #5685 asks nothing of that order, so a program that meets criterion 3 still answers `no_revision` here.

## What changed

- Each scene is presented by `deep_show` first, which files the revision the export reads. A LUT that can't be admitted is
  an issue of the scene's frame, not of its check (design: a look that can't be resolved is an issue at `look/asset` with
  no snapshot), so the revision is current all the same.
- A `revisions` call comes between the two. Unless its newest row is `current`, the test reads `BLOCKED:`.
- A third scene, the same but for a LUT the store holds and can read, is exported in the same run. Unless it is exported
  and its page written, the test reads `BLOCKED:`. So the two refusals can only come from their LUTs.

The look, the scene, the two LUTs, the codes and what is asserted of them are the first draft's.

## What the base does with it

It passes there. The first draft's `BASE-FAILURE.txt` said, from reading the source, that the base exports both scenes;
that was wrong. This folder's `BASE-FAILURE.txt` has the run and the reason.
