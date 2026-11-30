# Twins for the 1890 tests

The fix may edit `packages/hub/test/background.test.ts`, a file under the test paths. The `before` lane lays the
change's test files over the merge base, so no wrong program can live in that file. So each wrong program here edits a
file outside the test paths, and `../twins.json` names it for its criterion.

Each twin is kept as its wrong lines (#1832; `tests/acceptance/1832/README.md`, The line form): one `lines.json` in its
folder, which the lane applies to the file as the change holds it. As first written, at `81a5a9b2f`, each twin was a
whole copied file. By `b6c77e74f` the hub's `plant.ts` had gained an export the copy of it lacked, `plantedKeeps`,
which two of the hub's files import, so the copy no longer fits the hub. The reissue keeps what each twin plants and
drops the copies.

| Criterion | Twin | Edits | What it plants | Why it is the criterion's wrong program |
|---|---|---|---|---|
| `#1890.e77cd011` (AC1) and `#1890.75952fb4` (AC2) | `drops-job-failure` | `packages/hub/src/plant.ts` | `plantOf` and `activePlant` answer `drops-job-failure` whatever `DEEP_HUB_PLANT` says, so every hub the build starts is the planted hub that keeps no job's failure | AC1: the hub that `background.test.ts` starts is planted too, so the test fails in the checkout and the first of the three runs fails. AC2: the test fails there and the list doesn't name it |
| `#1890.75952fb4` (AC2) | `listed-after-fix` | `scripts/known-failures.json` | The change's list with the background test still on it, `(#1890, added 2026-11-12)` | The test passes and its entry outlives the fix, which the design's rule ("the fix takes a failure off the list") forbids |

## The lines

`drops-job-failure` holds two edits of `plant.ts`:

- **`plantOf`**, found by its signature and the line under it, `  if (!value) return undefined;`. That line becomes
  two, which answer the plant's name for every value but the name itself. The name is held as a `string`, so the lines
  type-check where `Plant` doesn't list it yet, as on the base. Given the name itself, `plantOf` goes on as written and
  answers it where `PLANTS` lists it.
- **`activePlant`**, found by its one line, which then answers the name.

The fix has no reason to touch either place: by the README's Surface choice 1 it adds the name to `Plant` and `PLANTS`
and adds no export. The planted behaviour itself is the fix's. On a fix that leaves it out, the twin's hub drops
nothing, and the tests pass on it.

`listed-after-fix` holds one edit of `known-failures.json`: the line that opens the list, `  "failures": {`, with the
entry added under it. That line stays whatever main adds to the list or takes off it. The entry is keyed by the test's
ID, which is the same at both bases. AC2 reads any entry for a test of the file as stale once the file passes, so the
entry fits whatever the fix names its test. The entry ends in a comma, so the list must hold another failure under it;
the base's holds 19. Over an empty list the file would no longer be JSON, AC2 would fail before its assertion, and the
twin would need a redraft.

A twin whose lines match nowhere, or at two places, reads BLOCKED in the lane, which names the twin and the file and
lays none of it.

## What was checked

At `b6c77e74f`, by a script of the drafting job's that places lines as the line form says (the README's "What the
drafting job ran" has the runs):

- Every `find` matches at exactly one place in the base's file, and in `plant.ts` with a throwaway fix's two additions.
- `drops-job-failure` over the base's `plant.ts` type-checks with the hub (`tsc -p packages/hub/tsconfig.json --noEmit`,
  exit 0), and over the throwaway fix's it builds. Both tests then fail at their assertions: AC1 on run 1, AC2 at
  "lists it".
- `listed-after-fix` over the base's list is JSON. On the throwaway fix, AC2 then fails at "lists none of its tests".

`node scripts/twins-lint.mjs` prints no line for this folder. The lane's own `twinOverlay` was not run on these twins.
