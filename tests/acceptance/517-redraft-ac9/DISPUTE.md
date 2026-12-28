# The dispute behind this redraft

The first draft's AC9 test, `tests/acceptance/517/molecule/ac9-taste.test.ts` (`#517.092ecc8d`), stops `BLOCKED` on the
work for reasons in the test, not the program. Its other seven tests pass.

**It reads the picture under a key the reply doesn't have.** Its helper `snapshot` (`tests/acceptance/517/molecule/helpers.ts`)
reads `replies[1].view.snapshot.sha256`. `deep-show run`'s `view` reply is `{snapshot: {sha256, w, h}, core, set_digest}`
(`crates/deep-show/src/input.rs`, `fn view`); in `tests/acceptance/1216/ac9-taste.test.ts`, `obj(r[1], 'view')` only labels
the object. The renderer drew the chairs and the test refused the picture it held:

```
AssertionError: BLOCKED: the renderer gave the view of chairs.png no snapshot (a GPU is needed): {"snapshot":{"sha256":"84893fb39d5fac6086befc00446f723512631ea4e719b83e45fb785237f93936","w":1920,"h":1080},"core":"core@0.0.0","set_digest":"be40cf88f141b7e26c5401fac525a2adddc41513f024ef0da71ae2384938f798"}; this is not a pass
```

Two more facts of the base would have stopped it after that, both found by running `deep-show` built at the base:

- It shows each molecule fragment as it comes. The fragment is a whole stored document naming its layer, as the tile
  map import's is at the base, and `deep show` refuses a payload that names a layer (`unknown_field`, "the layer and its
  writer come from the connection, never the payload", `crates/deep-canvas/src/show.rs`, `stamp`).
- `view` leaves out `instance@1` elements and `mesh.asset@1` meshes: for the chairs, water and benzene it gives a blank
  frame, where `eval` with `pixels: true` draws them. Filed as #5472.

This folder is a fresh run of the same blind job, with the same inputs (the issue, the design and base `850a2d2bf1`) and
AC9 alone, never the work or its diff, told those three facts of the base. The dispute goes to the owner once, with both
drafts and this output.
