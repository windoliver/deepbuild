# Acceptance tests for #6497: a proof takes a test file for the names it imports, not for every tag in a helper's text

Drafted blind from issue #6497 as saved for this job, AGENTS.md, `docs/parallel-proof.md` section 5 ("Proof-run cost
cuts inside one run"), `docs/technical-design.md` ("Wrong programs", "Dogfooding") and the base commit
`4cd2056e925332fd60317b8968292441d1863ef2`, which has no implementation of the issue. The code read there is
`scripts/proof.mjs`, `scripts/proof-runs.mjs` (`prepareRuns`, `keepReports`, `wrongProgram`), `scripts/proof-change.mjs`
(`tagsWithImports`, `testImports`, `relativeImports`, `resolveModule`, `spans`), `show` in `scripts/proof-approvals.mjs`,
the suites of #6460 and #1832, and `tests/acceptance/18/mapping/`. The job ran none of these tests: what is said below
of the base is read from its code.

## Surface

`selection.test.mjs` runs this checkout's `node scripts/proof.mjs before` with `DEEP_PROOF_REPORTS` set in a scratch
repository and reads the lane's lines and the report files its `REPORT` lines list. The scratch tree has two suites:
`tests/acceptance/9497/helpers.mjs` declares #9497's tag constant `TAG`, a constant `DERIVED` built from it, and an
untagged function `readAnswer`; `tests/acceptance/9498/shared-tool.test.mjs` imports only `readAnswer` and holds only
#9498's tag. Eight test files of #9497 hold no tag in their own text and take `TAG` or `DERIVED` in one form each: a
named import, a renamed import, through `re-export.mjs` (`export { TAG } from './helpers.mjs'`), `DERIVED`, a
namespace import, through `export-star.mjs` (`export * from './helpers.mjs'`), a dynamic `import()`, and a `require` of
`tags.cjs`. Every test asserts that `src/answer.mjs` answers 42, which the scratch merge base's 41 fails at the
assertion, so each test of a taken file reads `PASS before: <file> › <name>: failed on the merge base at its
assertion`, the state it reads today. The lane runs once for a change that names #9497 and once for one that names
#9498.

`tree.test.mjs` reads the repository's own tree as the checkout the test runs in holds it, through `listFiles`,
`isTestFile` and `tagsWithImports(root, null, path)`, the call by which `prepareRuns` selects files at the base. It
compares that with the whole-text selection read independently: the tags in a test file's text and in every file
under the test paths it imports, near and far, read from disk and resolved as `resolveModule` resolves. For each
`test`, `it`, `describe` or `suite` call it reads the tags its name argument carries: those in its text, and those
reached from its identifiers through the file's constants, its named, renamed and namespace imports, re-exports,
`export *`, and dynamic `import()` or `require` in a constant's value. This under-reads names built in a loop or from
a table, never over-reads what the issue's rule follows. Each such test must sit in a file the lane takes for the
issue exactly when the whole-text selection takes it.

## Criteria

| ID | Test | Wrong program | On the base commit |
|---|---|---|---|
| `#6497.8d25ebb7` | `selection.test.mjs`, first | the merge base, whose selection reads the helper's whole text | fails: a report of the lane for #9497 names `tests/acceptance/9498/shared-tool.test.mjs`, count 1 or more, expected 0 |
| `#6497.ce943e70` | `selection.test.mjs`, second | the twin `follows-only-direct-named-imports` | passes; on the twin it fails listing the renamed import, the re-export and the built constant |
| `#6497.d87f1334` | `selection.test.mjs`, third | the twin `drops-unresolved-imports` | passes; on the twin it fails listing the four files |
| `#6497.fd293285` | `tree.test.mjs` | the twin `loses-a-helper-of-18` | passes; on the twin it fails naming `#18` and tests of `tests/acceptance/18/mapping/record.test.ts` and the other files that take `AC…` constants from that helper |

The first three tests share one run of the lane for #9497.

`follows-only-direct-named-imports` and `drops-unresolved-imports` replace the line
`  const files = tagged.filter((path) => !byHand.includes(path));` of `prepareRuns` with a filter on the lane's own
selection. The first keeps a file only if its own text holds a tag of the issue or it names, in a one-line
`import { X } from './…'` without `as`, an `export const X = …` whose line holds one. The second drops a file without
such a tag in its own text when it has a namespace import, a dynamic `import()` or a `require`, or imports a file that
holds an `export *`. `loses-a-helper-of-18` makes `show` read `tests/acceptance/18/mapping/helpers.ts` from the
worktree as missing, so the selection loses #18's tags that only that helper holds; the whole-text reading of the test
reads the disk itself.

## Running it

`node --test tests/acceptance/6497/selection.test.mjs tests/acceptance/6497/tree.test.mjs`, with the repository's
packages installed (`tree.mjs` imports `typescript`), on macOS or Linux with Node 24. It needs no network, GPU, hub or
cargo build. It has no `lane.json`: nothing in it is timed or shares a resource, and it ends well inside the 20-minute
cap. Each lane run removes its temporary folder.

## Not proven here

- The two `prepareRuns` twins assume the change keeps that `const files = …` line as the base has it; if it does not,
  they read `BLOCKED` as stale and the dispute goes to this job's blind redraft. The `show` twin assumes the change's
  selection reads files through `show`, and `tree.test.mjs` assumes `tagsWithImports(root, null, path)` stays the
  lane's file selection; if the change selects through another function, the test reads the old one and proves
  nothing of the new.
- A name a test builds in a loop, from a table or in a function is not read by `tree.test.mjs`, so a selection that
  loses only such a test is not caught there.
- That a taken file that cannot run still turns the proof red, and which tests of a taken file are kept, are in the
  issue's unchanged scope and in no criterion; the suites that already test that code cover them.
- The file counts for #18 and #1581 are a reading the PR records, never a criterion.
