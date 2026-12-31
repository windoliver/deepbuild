# Acceptance tests for #6588: a twin without files is listed by the twins lint

Drafted blind from issue #6588, `docs/technical-design.md` (Wrong programs), AGENTS.md and base commit `9be67cf7e9`.

Run them with Node 24 after `npm ci`: `node --test 'tests/acceptance/6588/*.test.mjs'`.

| Criterion | Surface | Expected | Wrong program |
|---|---|---|---|
| `#6588.155c0e85` (`lint.test.mjs`) | `node scripts/twins-lint.mjs --root <fixture>` | the one FAIL line `...twins/gone: has no files`, its Fix line once, nothing naming `kept`, no `PASS twins`, exit 1 | the merge base (prints `PASS twins`); twin `drops-twins-without-files` |
| `#6588.06e2a454` (`listed.test.mjs`) | the same with `--listed`, `scripts/twins-without-files.json` at the head and at the fixture's merge base | both lists: exit 0, `  twins without files: 1 left, ...` after the `PASS twins` line; neither: the FAIL line, exit 1; head only: the FAIL line ending `; ... a twin is never added to the list`, exit 1 | the merge base; twin `passes-added-entry` |
| `#6588.f4a915b9` (`stale.test.mjs`) | the same with `--listed` | an entry holding a file (`kept`) and one its suite's `twins.json` does not name (`unnamed`; by the owner's reading on the issue, an entry whose suite has no `twins.json` is not judged, and no test here plants one) each print the one stale FAIL line naming it and the stale Fix line once, exit 1 | the merge base; twin `passes-stale-entry` |
| `#6588.8f6e40b8` (`lane.test.mjs`) | `node scripts/proof.mjs before` with `DEEP_PROOF_ISSUES` on a scratch repository, then the lint on it | the lane prints `its planted wrong program gone has no files` and proves the `kept` test on `kept`; the lint lists exactly the twins the lane refuses so, `gone` | the merge base (lists none); twin `drops-twins-without-files` |
| `#6588.c3c76836` (`checkout.test.mjs`) | the lint on this checkout, with and without `--listed`, beside the merge base's `scripts/` run with `--root` at this checkout | `--listed` exits 0 and prints the merge base's lines plus one `twins without files` line; without it, the folders listed as having no files are exactly the list's, and every other line is the merge base's | the merge base (no list, no line); twin `whole-file-line-differs` |

Each twin is kept as lines of `scripts/twins-lint.mjs` that the base holds once and that the issue keeps character for character: the line that prints the findings, and the line that words a whole-file finding. A twin of the first kind filters the findings of one kind out before they print, so it reads as a lint without that rule only when the change keeps its findings in that list.
