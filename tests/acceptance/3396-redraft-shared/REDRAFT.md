# #3396.404547b0 blind redrafts: a shared session's quote is read at append

## What was disputed

The first draft, `tests/acceptance/3396/shared.test.ts`, runs its scenario a second time on a hub planted with
`drops-shared-quote` and expects that run to fail naming the change. Its scenario restarts the hub through
`tests/acceptance/1338/helpers.ts` `restart()`, which starts the hub again with the world's `env` alone and leaves out
the plant, so after the restart the planted run's hub runs no planted program and the planted run passes on any hub.

## The redrafts

Two fresh runs of the drafting job, each given the issue, the design sections it links, base 90f939ca9 and the
criterion, wrote `tests/acceptance/3396-redraft-shared/` and `tests/acceptance/3396-redraft-shared-2/`.

| Draft | On base 90f939ca9 | On the work |
|---|---|---|
| 3396-redraft-shared | the shared scenario passes (the base already reads a linked transcript at append, which the criterion keeps); the planted run fails on its own assertion, since the base has no `drops-shared-quote` | 2 of 2 pass |
| 3396-redraft-shared-2 | both fail: the history step on its own check (the base answers "What did you learn this week?" as a brief), and the planted run at the hub's start (no such plant) | 2 of 2 pass |

Two redrafts that pass on the work decide against the first draft's planted run (design: Dogfooding), so
`tests/acceptance/3396/shared.test.ts` runs by hand and the criterion is proven by the redrafts.

## Which redraft the lanes run

The proof lanes run `3396-redraft-shared`. Its first test fails on the planted wrong program
`propose-drops-session-quote` (a hub that drops a cited session's quote before the append), and its planted-hub test
fails on the merge base at its assertion. `3396-redraft-shared-2` runs by hand: its first test checks with plain
`throw`s, which the before lane never counts as an assertion, and its planted-hub test can fail at an assertion on no
wrong program of the base. It passed 2 of 2 on the work.
