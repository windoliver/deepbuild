# Blind redraft of #1175's acceptance tests: criterion IDs in the test names

The lanes (`node scripts/proof.mjs before`, `trace`, `scripts/proof-change.mjs`) know a criterion only by its ID:
`#1175.` followed by the first 8 hex digits of the SHA-256 of the criterion's text, trimmed, white space collapsed
(`criterionId` in `scripts/proof-change.mjs`). A test carries a criterion when its name contains that ID literally. The
tests in `tests/acceptance/1175/` are named `AC1` … `AC3` under a `#1175 ACn` describe, which name no criterion, so no
lane can see them. This folder redrafts them with the IDs, and changes nothing else.

A blind job wrote it, from these inputs only: `tests/acceptance/1175/` (the original suite), AGENTS.md,
`tests/acceptance/3065-redraft-ids/REDRAFT.md` (the shape of such a redraft), `scripts/comment-ratchet.mjs`,
`scripts/wait-ratchet.mjs` and the IDs below, handed to it already computed. It read no implementation. The original
folder is not edited or deleted; a person approves the swap.

## The IDs

| Was | Criterion (start of its text) | ID |
|---|---|---|
| `AC1` | `elements.svg` imports with the clipped rect inside its clip within 0.5 u, … | `#1175.21ce838f` |
| `AC2` | A planted importer that drops `<marker>` with only a warning presents INCONCLUSIVE, naming the element, never PASS | `#1175.865b5629` |
| `AC3` | Shown to you: screenshots of `elements.svg` drawn by the canvas beside Chrome's render, … | `#1175.0c534063` |

## What the redraft replaces

Each `describe` name changes the same way (`#1175 ACn …` → `<ID> …`); the table gives the `it` names.

| Original (path › test) | Criterion ID | Replaced by |
|---|---|---|
| `1175/import.test.ts` › AC1 the clipped rect lies inside its clip within 0.5 u | `#1175.21ce838f` | `1175-redraft-ids/import.test.ts` › #1175.21ce838f the clipped rect lies inside its clip within 0.5 u |
| `1175/import.test.ts` › AC1 the masked rect's alpha follows the mask's luminance within 2 codes | `#1175.21ce838f` | `1175-redraft-ids/import.test.ts` › #1175.21ce838f the masked rect's alpha follows the mask's luminance within 2 codes |
| `1175/import.test.ts` › AC1 the pattern is tiled at its own size | `#1175.21ce838f` | `1175-redraft-ids/import.test.ts` › #1175.21ce838f the pattern is tiled at its own size |
| `1175/import.test.ts` › AC1 the marker sits at the line's end, turned to its tangent within 1° | `#1175.21ce838f` | `1175-redraft-ids/import.test.ts` › #1175.21ce838f the marker sits at the line's end, turned to its tangent within 1° |
| `1175/import.test.ts` › AC1 the styled rect is teal: the <style> class rule beats the presentation attribute | `#1175.21ce838f` | `1175-redraft-ids/import.test.ts` › #1175.21ce838f the styled rect is teal: the <style> class rule beats the presentation attribute |
| `1175/import.test.ts` › AC1 the canvas's render is within 4 codes of Chrome's at 99% of pixels | `#1175.21ce838f` | `1175-redraft-ids/import.test.ts` › #1175.21ce838f the canvas's render is within 4 codes of Chrome's at 99% of pixels |
| `1175/verdict.test.ts` › AC2 the honest import of elements.svg drops nothing and presents PASS | `#1175.865b5629` | `1175-redraft-ids/verdict.test.ts` › #1175.865b5629 the honest import of elements.svg drops nothing and presents PASS |
| `1175/verdict.test.ts` › AC2 a planted importer that drops <marker> with only a warning presents INCONCLUSIVE, naming marker, never PASS | `#1175.865b5629` | `1175-redraft-ids/verdict.test.ts` › #1175.865b5629 a planted importer that drops <marker> with only a warning presents INCONCLUSIVE, naming marker, never PASS |
| `1175/verdict.test.ts` › AC2 it stays INCONCLUSIVE until the person accepts that issue | `#1175.865b5629` | `1175-redraft-ids/verdict.test.ts` › #1175.865b5629 it stays INCONCLUSIVE until the person accepts that issue |
| `1175/taste.test.ts` › AC3 the run writes elements.svg by the canvas beside Chrome's render and the MathJax formula with a clip, and the owner's recorded call on exactly those says they look right | `#1175.0c534063` | `1175-redraft-ids/taste.test.ts` › #1175.0c534063 the run writes elements.svg by the canvas beside Chrome's render and the MathJax formula with a clip, and the owner's recorded call on exactly those says they look right |

## What differs

In each file only three things differ from the original:

1. The test names: `#1175 ACn` (in a `describe`) and `ACn` (in an `it`) → the criterion's ID, so every `it` name holds
   its ID itself.
2. The import path: `../1175/helpers.ts` instead of `./helpers.ts`.
3. The comment lines are gone: a new suite's files hold none (`scripts/comment-ratchet.mjs`). Dropped: the header
   comment of each file (10 lines in `import.test.ts`, 7 in `verdict.test.ts`, 10 in `taste.test.ts`), three lines
   inside the last test of `import.test.ts`, three inside the second test of `verdict.test.ts`, and four in
   `taste.test.ts` (three `/** … */` lines above `SHOTS`, `TASTE` and `screenshots`, one line inside `screenshots`).
   `tests/acceptance/1175/README.md` and the original files still say what they said.

Mapping the IDs back to `#1175 ACn` / `ACn` and the import back to `./helpers.ts`, the code lines are the original's
line for line: the scenes, surfaces, assertions, messages, expected values and timeouts. The messages that print
`#1175 AC3:` and the check that `TASTE.json`'s `criterion` is `AC3` are among those, unchanged. The files hold no
timer, so no `// deadline:` line.

`tsconfig.json` is the original's with `../1175/helpers.ts` added to `include`.

## Kept as they are

- `tests/acceptance/1175/helpers.ts`, imported unchanged. It finds `fixtures/` and the checkout from its own location
  (`import.meta.url`), so from this folder the fixtures read are `tests/acceptance/1175/fixtures/elements.svg` and
  `mathjax-clip.svg`; none is copied here.
- The owner's taste call, `tests/acceptance/1175/TASTE.json`: `taste.test.ts` reads it by its path from the checkout
  root (`REPO` from the helper), as the original does, and writes the screenshots to `target/acceptance/1175/`, as the
  original does. No `TASTE.json` here.
- `tests/acceptance/1175/README.md`, which still describes these tests; read `ACn` there as the ID above.
- `tests/acceptance/1175/BASE-FAILURE.txt`, as the original's run.
- No `twins.json` here: the implementing side adds it, mapping the IDs above.

## Runs

No test, type check or build was run on these files: machine runs are queued elsewhere. Nothing here is evidence that
the redraft passes, fails as the original does at the base, or type-checks; those runs are owed.

The two ratchets were run once on the work tree at `552df8a88` plus this folder (macOS arm64), before the commit:

- `node scripts/comment-ratchet.mjs`: `PASS comments`, exit 0.
- `node scripts/wait-ratchet.mjs`: exit 1 on one finding, `packages/hub/test/inbox-pages.test.ts:80:40`, a file this
  change doesn't touch; no finding names a file of this folder.
