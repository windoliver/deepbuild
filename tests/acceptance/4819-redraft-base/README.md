# Blind redraft for #4819, criterion 2: the check on the merge base names the rest

Written blind, from issue #4819 (its body), the design sections it links (canvas primitives: The cost model; technical
design: Numbers version 0 has to hold), AGENTS.md, the dispute's facts as the coordinator gave them, and the first
draft's folder `tests/acceptance/4819/`, at base commit `e81c9ae9e`. No implementation of #4819 was read; none is in
this tree. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## What it replaces

Only the first draft's test "on the merge base the check fails, naming each of the ten wide targets that give no
reason" (`../4819/check.test.mjs:38`). The first draft's other files and its other three tests in `check.test.mjs`
(the planted target, its 16-bit twin, the check passing the change) stand.

## Why

That test took its base from `git merge-base HEAD origin/main`, so its expectation moved with main. Since the issue was
written, #4815 (PR 4893) landed and moved motion's `VELOCITY` and `TILES` (`motion.rs:18` and `:19`) to 16-bit
formats; the issue puts motion's velocity target in #4815's scope. At any merge base holding #4815 those two lines are
no longer four-32-bit-float targets, so the test asked the check to name targets that aren't there and could never
pass. Main also gained other 32-bit-float targets after the issue; a moving base would keep changing what the check
names.

## The base, and why

This redraft pins its base to `e81c9ae9e`, the base commit the issue's work and its first draft were cut from. Its
render crates hold all twelve targets the issue lists at exactly the lines the issue and the first draft's `TWELVE` name
(each line holds `Rgba32Float` there; so it does at `705300a61`, where the issue was read). A pinned commit can't
drift when main moves, and it is the tree the criterion's "the rest" was counted on. The check under test still comes
from the tree being tested; only `crates/` is swapped for the pinned commit's.

## The tests (`base.test.mjs`)

The check is found as the first draft finds it, through `../4819/helpers.mjs`: the one node command of the lint lane in
`scripts/lanes.mjs` whose script's text names `32Float` or `32float`. Each test copies the tree (`copyTree`), swaps
its `crates/` for those of `e81c9ae9e` (`swapInBaseCrates`) and runs the check in the copy; the repository is never
edited.

- **Names the rest on the issue base**: the check exits 1 and a line of its output names each of the ten with no reason
  at its file and line: `water.rs:55`, `water.rs:59`, `shafts.rs:16`, `motion.rs:18`, `motion.rs:19`, `drawn.rs:275`,
  `tone.rs:36`, `grids.rs:120`, `docops/methods.rs:459`, `print.rs:16`. Other wide targets it also names are allowed.
- **Its planted twin**: the same base with each of the twelve lines' `Rgba32Float` changed to `Rgba16Float` (the test
  first asserts each line held `Rgba32Float`). No line of the check's output names any of the twelve lines. A check
  that names every target, whatever its width, fails it.

## Run it

```sh
node --test --test-concurrency=1 tests/acceptance/4819-redraft-base/*.test.mjs
```

Node only; nothing builds. The lane is in `lane.json`.

## Run at the base (Linux, 2026-12-06)

Both tests fail on `e81c9ae9e`, as they should with no check: the lint lane has no node command naming a 32-bit float
format; see `BASE-FAILURE.txt`. A stand-in check in a scratch worktree (never committed), added to the lint lane, that
names every `Rgba32Float` line passed both tests; a sloppy one naming `Rgba16Float` lines too passed the first and failed
the twin. So the tests read a real check's output as intended.
