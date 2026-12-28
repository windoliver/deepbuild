# Dispute: #1821's first draft of criterion 2 looks the bell fixture up by a name the manifest never gives it

**The first draft's test can't pass, on the change or the base.** `tests/acceptance/1821/bell.test.ts` finds media's bell
in the `manifest` call's fixtures by `name === 'bell'`. The manifest names every fixture
`parity/<category>/<name>.<profile>` (`crates/deep-show/src/kit/manifest.rs:183`, unchanged by this issue), so the bell
is `parity/media/bell.scene`. On the change, in the `full` build:

```
× #1821.ced841a8 in the full build, scene3d in it, media registers its bell fixture with an emitter and the kit over media passes, every case on the bell passing
AssertionError: media registers its bell fixture in a build with scene3d; its fixtures are parity/media/bell.scene, parity/media/reverb.board: expected undefined to be defined
```

The first draft's file is not edited: `scripts/lanes-lists.mjs` lists it as redrafted and by hand, and this folder,
written blind from the issue, the design and base `e678f7a3c` by a job that saw neither the first draft nor this
dispute, stands in for it. No check was changed to finish.

**The redraft on the work.** On the change it passes (`full` build, kit over media, every case on the bell PASS); with
its twin `bell-never-registered` laid by hand it fails at its assertion:

```
✓ #1821.ced841a8 the full build seals scene3d and media, lists media's bell fixture, and the kit over media runs it with every case on it PASS
AssertionError: the manifest lists media's bell fixture (parity/media/bell.<profile>); media's fixtures are ["parity/media/reverb.board"]: expected [] to have a length of 1 but got +0
```

Its run on the merge base is the before lane's. No third draft was run: the redraft passed on the work.
