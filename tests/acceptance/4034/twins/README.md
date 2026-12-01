# Twins for the 4034 tests

No implementation existed when these tests were drafted, so no twin folder is here yet. A twin is the merged
implementation with exactly one rule broken as below, and nothing else changed. A twin changes product files only, never
a file under `tests/`, and is kept as its wrong lines in `twins/<name>/lines.json` (the line form,
`tests/acceptance/1832/README.md`), never as a whole copy of a file. "Replaces" names the files its lines change; the
implementer names the real ones.

| Criteria | Twin | Replaces | The one rule it breaks | Tests it fails, and where |
|---|---|---|---|---|
| `#4034.31adedf3`, `#4034.b401eb12` | `sweeps-by-mtime` | the file that holds the evidence sweep `hub.maintain` runs (the implementer's; on the base the nearest is `packages/hub/src/retention.ts`) | The sweep deletes every evidence file whose mtime, as `stat` gives it, is more than 30 days before the hub's clock, and reads no citation: not a decision's, a claim's or an open ask's, nor anything the store's own retention keeps. Everything else, the compaction included, is as shipped | `sweep.test.ts` and `mtime.test.ts`, each at its first cited file: `the evidence file <sha256> a decision cites, … is gone after the sweep`. In `sweep.test.ts` every file's mtime is the day it was stored, 31 days before the sweep; in `mtime.test.ts` the cited files' mtimes are 431 days before it |

The criterion `#4034.b401eb12` is itself this plant: "a sweeper that deletes evidence solely by mtime without checking
decision/claim references fails criterion 2". Its tagged test, `mtime.test.ts`, is criterion 2's assertion on the
decision- and claim-cited files the plant names, with their mtimes far past retention so that age by mtime alone
condemns them; it passes on the shipped sweep and fails on `sweeps-by-mtime`, as `sweep.test.ts` does.

The merge base fails all four tests earlier, at the missing `hub.maintain` and the record's missing `storage()` and
`compact()` (`../BASE-FAILURE.txt`). On the base, the hub's retention pass at start already removes the claim- and
ask-cited files of `sweep.test.ts` (it keeps what decisions and verdicts cite, not what claims or asks cite), so the
shipped change must keep them on every path that deletes evidence, not only in the new sweep.

`#4034.b97c1d62` and `#4034.7894c2d7` (compaction) have no twin here: their wrong program is the merge base, which has
no compaction. A compaction that only checkpoints (no `VACUUM`) was planted in a throwaway stand-in and failed
`compaction.test.ts` at its shrink assertion (`../README.md`, How the tests were checked); the implementer may add it as
a twin.
