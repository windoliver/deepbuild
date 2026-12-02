# Twins for the 49 tests

The base has no comment, no report and no highlight, so every test fails there on a missing export or command
(`../BASE-FAILURE.txt`). That proves little about what the tests catch. These are the wrong programs the criteria
name. `../twins.json` maps each criterion's ID to its twins. AC6 (a budget) and AC8 (a taste call) have none.

No implementation existed when they were written, so none copies one. Each is one file,
`twins/<name>/subject.ts`, laid over `../subject.ts`, which is exactly one line re-exporting the surface from
`packages/github/src/index.ts`. The twin re-exports the real surface and wraps one function, so the real one runs and
one behavior is changed on its way out. A twin is chosen by being laid over that file and by nothing else.

To run one: copy `twins/<name>/subject.ts` over `tests/acceptance/49/subject.ts`, run the test file the table names, and
put `subject.ts` back. `tsconfig.json` excludes `twins/`, since each twin's imports are written for its place once laid.

| Criterion | Twin | The one fault it plants | Test file | Where it fails |
|---|---|---|---|---|
| AC1 `#49.1686f16e` | `posts-each-run` | `postComment` POSTs a new comment each run, never reading or editing its own | `comment.test.ts` | `the same comment after the second run` |
| AC2 `#49.eecfc4eb` | `links-evidence-by-path` | each embedded file in the report is replaced by a `file://` link to its evidence path | `report.test.ts` | `images that didn't load`, then the AC3 and AC5 report tests |
| AC3 `#49.e4fe5f09` | `highlight-over-frame` | each box's top and bottom edges are drawn on the frame itself; the strip and the hash stay | `report.test.ts` | `the frame's pixels that differ from the original` |
| AC3 `#49.e4fe5f09` | `highlight-without-hash` | the copy is re-encoded with no text chunk, so it names no original | `report.test.ts` | `the copy names its original by hash` |
| AC4 `#49.d8a840c4` | `screenshots-to-public` | after the real post, the comment is edited to embed each screenshot as a `data:image/png` image, whatever the repo's visibility or rule | `comment.test.ts` | `what left the machine for a public repo that didn't opt in` (and AC1, AC7, as the edit doubles the writes) |
| AC5 `#49.401f5cdd` | `home-left-as-is` | every `~/` in the report and the comment is written back as the home folder | `report.test.ts` | `what holds a path naming the user` |
| AC7 `#49.72d301c2` | `quotes-plain` | the comment's code spans, fences and `<code>`/`<pre>` are stripped, so the page's text is quoted plain: the issue's named twin | `comment.test.ts` | `what the built comment would notify or link` |
| AC7 `#49.72d301c2` | `cut-silently` | every line that says what was left out, or names `deep report`, is dropped | `comment.test.ts` | `the comment names the … items it left out` |

Each was run by the blind job against a throwaway right implementation of its own, which isn't kept: a
`packages/github/src/report.ts` exporting the surface and a `deep report` branch in `packages/cli/src/main.ts`, both
removed after. With it the suite passed (AC6 INCONCLUSIVE off a reference Mac, AC8 INCONCLUSIVE with no taste call).
With each twin laid over `subject.ts`, the test files above failed with the messages quoted, and no other twin's
criterion failed but those the table names.

`deep report` through the CLI isn't wrapped by a twin: the CLI imports `@deepbuild/github` itself. AC5's library test
covers the same fault through `writeReport`; if the implementation's CLI builds the report another way, plant the
fault where it does and name the file here.
