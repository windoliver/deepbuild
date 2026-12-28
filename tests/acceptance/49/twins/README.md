# Twins for the 49 tests

The base has no comment, no report and no highlight, so every test fails there on a missing export or command
(`../BASE-FAILURE.txt`). That proves little about what the tests catch. These are the wrong programs the criteria
name. `../twins.json` maps each criterion's ID to its twins. AC6 (a budget) and AC8 (a taste call) have none.

Each twin is kept as its wrong lines: one file, `twins/<name>/lines.json`, in the line form
(`tests/acceptance/1832/README.md`, "The line form"). It holds exact whole-line edits, each a `find` and its `wrong`
lines, in the code under test in `packages/github/src/`, planting one fault in the real implementation. None edits a
file under `tests/` or `node_modules`.

The lane lays each `lines.json` over the change when it runs. To run one by hand: apply its edit to the file it names,
run the test file the table names, and check that file out again (`git checkout -- <file>`).

| Criterion | Twin | The one fault it plants | File it edits | Test file | Where it fails |
|---|---|---|---|---|---|
| AC1 `#49.1686f16e` | `posts-each-run` | `postComment` never edits its own comment, so each run POSTs a new one | `packages/github/src/comment.ts` | `comment.test.ts` | `the same comment after the second run` |
| AC2 `#49.eecfc4eb` | `links-evidence-by-path` | each screenshot in the report is a `file://` link to its evidence path instead of embedded | `packages/github/src/report.ts` | `report.test.ts` | `images that didn't load`, then the AC3 report test |
| AC3 `#49.e4fe5f09` | `highlight-over-frame` | each box's top and bottom edges are drawn on the frame itself; the strip and the hash stay | `packages/github/src/png.ts` | `report.test.ts` | `the frame's pixels that differ from the original` |
| AC3 `#49.e4fe5f09` | `highlight-without-hash` | the copy is encoded with no text chunk naming its original | `packages/github/src/png.ts` | `report.test.ts` | `the copy names its original by hash` |
| AC4 `#49.d8a840c4` | `screenshots-to-public` | the comment embeds each screenshot as a `data:image/png` image, whatever the repo's visibility or rule | `packages/github/src/comment.ts` | `comment.test.ts` | `what left the machine for a public repo that didn't opt in` (and AC7's cut test, as the images push a cut comment past GitHub's size limit) |
| AC5 `#49.401f5cdd` | `home-left-as-is` | the home folder is never written as `~` in the report or the comment | `packages/github/src/comment.ts` | `report.test.ts` | `what holds a path naming the user`, and in the `deep report` test `the report holds a path naming the user` |
| AC7 `#49.72d301c2` | `quotes-plain` | the page's text is quoted plain, not fenced as code: the issue's named twin | `packages/github/src/comment.ts` | `comment.test.ts` | `what the built comment would notify or link` |
| AC7 `#49.72d301c2` | `cut-silently` | the line that says what was left out and names `deep report` is dropped | `packages/github/src/comment.ts` | `comment.test.ts` | `the comment names the … items it left out` |

`deep report` through the CLI (`packages/hub/src/report-command.ts`) builds the report with `writeReport` from
`@deepbuild/github`, so `home-left-as-is` reaches it through the same edit.

These line-form twins were written without being run. Their runs are recorded elsewhere, not here.
