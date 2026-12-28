# The twins for the 4410 tests

No implementation existed when these tests were drafted, so no twin folder is here yet. A twin is the merged
implementation with exactly one rule broken, kept as its wrong lines in `twins/<name>/lines.json` (the line form,
`tests/acceptance/1832/README.md`: a map from repo path to a list of `{ "find": [lines], "wrong": [lines] }`), never as a
whole copy of a file. Its `find` lines are the fix's own, so the implementer writes them, and only them and their
`wrong` lines; `twins.json` already names both twins under `#4410.4f4e784b`, the criterion that asks for them.

Both twins edit `packages/hub/src/show.ts` and nothing else.

| Twin | The one rule it breaks | Tests it fails, and where |
|---|---|---|
| `exits-after-first-render` | With `--watch`, `deep show` runs the initial `canvas.show`, prints its line and returns its exit code, as the merge base does without `--watch`: the lines that start the watcher and keep the process alive are gone (or return straight after the first render). `--watch` is still accepted, and `--watch --claim` still exits 2 | Every test, in `expectUpdatedResult` at its first save after the initial result ("none came before deep show ended": it exited 0), or, in `malformed.test.ts`, at "the malformed save prints an error on stderr" just before. The signal tests make one save before the signal for this |
| `misses-atomic-rename` | The watcher watches the document file itself (`fs.watch(file, …)`) instead of its parent folder filtered to the file's name. Everything else is as shipped: the debounce, the reparse, the summary line, the signal handling | `watch.test.ts`'s rename test, in `expectUpdatedResultWithin` for the second rename-over-file save: "none came before deep show ended or within 10000 ms". On macOS a watch on the file follows the inode the first rename replaces, so the first atomic save may still be seen and the second never is. The in-place test, `malformed.test.ts` and `signals.test.ts` pass on it |

These were checked before handing over, not with `lines.json` (there is no fix to take `find` lines from), but with a
throwaway stand-in for the built `packages/hub/dist/show.js`: a correct watcher passed all six tests, its
exits-after-first-render mode failed all six at the line above, and its watch-the-file mode failed only the rename
test, at the second save. The stand-in was removed and the base build put back.

Readings that don't count as these twins:

- A `misses-atomic-rename` that also stops debouncing, or that re-creates the watch on every `rename` event, is either
  two rules broken or a working watcher; the twin keeps the shipped debounce and never re-arms.
- An `exits-after-first-render` that also refuses `--watch` as usage is the merge base, which `BASE-FAILURE.txt`
  already shows failing every test.
