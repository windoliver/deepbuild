# Blind redraft of #297's Oracle lane after #4841: the faces that choose the cases are the ones the clean look names

A redraft of `tests/acceptance/297-oracle/graphemes.test.ts` and `normalization.test.ts` by a fresh run of the blind
drafting job (design: Dogfooding), after a dispute: both files call `drawnBy('Inter-Regular.ttf')` to choose the cases
the body face draws, and #4841 removes the three static Inter faces (`Inter-Regular.ttf`, `Inter-Medium.ttf`,
`Inter-SemiBold.ttf`), so Inter ships only as `InterVariable.ttf` and the clean look's body font entry names that file.
With the file gone, `drawnBy` throws ENOENT before either test reaches our code. These two files run in place of the
first draft's two; the first draft's README, `helpers.ts` and `BASE-FAILURE.txt` stay as they are.

## What was read

Issue #297 (`gh issue view 297`), `node scripts/design-section.mjs --issue 297` (it printed `BLOCKED #297's linked
sections: #297 is not among the 1097 open issues read`, so no design section was read through it), AGENTS.md,
GLOSSARY.md, the first draft in `tests/acceptance/297-oracle/`, the #297 suite's `helpers.ts` and `fixtures.ts`, the
clean look `crates/deep-canvas-marks/looks/clean.json` and `crates/deep-text/src/fonts.rs`. No git history, diff, other
branch, worktree, pull request or #4841's discussion was read.

## The base

`af1cb047c`. At this commit the font folder still holds the static Inter faces beside `InterVariable.ttf` (11 faces in
`fonts.rs`'s `FACES`), and `clean.json`'s `fonts.body.file` is `Inter-Regular.ttf`; the dispute's base fact (8 faces, the
body entry naming `InterVariable.ttf`) is #4841's tree, not this commit's. The redraft reads the file name from the clean
look, so it chooses `Inter-Regular.ttf` here and `InterVariable.ttf` on #4841's tree, with no name hard-coded.

## What changed, and why

- `helpers.ts` (new) re-exports `../297-oracle/helpers.ts` and adds `cleanLookFaceFile(role)`, the file the clean look's
  `fonts.<role>.file` names, and `drawnByCleanLook(role)`, the first draft's `drawnBy` of that file. A look with no such
  entry throws, naming it.
- `graphemes.test.ts`: the faces are `drawnByCleanLook('body')` and `drawnByCleanLook('emoji')` in place of
  `drawnBy('Inter-Regular.ttf')` and `drawnBy('NotoEmoji-Regular.ttf')`. Everything else is the first draft's: the
  pinned file and its SHA-256 `e2d134d2c52919bace503ebb6a551c1855fe1a1faec18478c78fff254a1793ec`, the #297 rules, 21
  prefixes, the `cut` entry text (80 u box, `widest` "WWW", `max_bytes` 64), `DOC(31)`, the judge's own wrong-answer
  checks (a cut inside a cluster fails), at least one cut between a row's clusters, and the titles.
- `normalization.test.ts`: the body face is `drawnByCleanLook('body')` in place of `drawnBy('Inter-Regular.ttf')`.
  Everything else is the first draft's: the pinned file and its SHA-256
  `5019ffd530751a741900c849c0e010332f142a3612234639bd200b82138a87db`, the five columns' NFC answers, more than 1,000
  inputs, line 141 (e then U+0301), the judge's wrong-answer checks (bytes as typed fail on line 141, NFD forms fail),
  the `form` entry text (440 u box), `DOC(30)`, and the titles.
- Comments and doc comments are gone (AGENTS.md: no comments in test files); their content is in the first draft's
  README, which still describes these tests, and helper names now say what each does.

The case counts may differ from the first draft's (27 grapheme rows, 2,709 normalization inputs) where
`InterVariable.ttf`'s character map differs from `Inter-Regular.ttf`'s; each test prints its count.

## Run

The files are read from `<oracles>/vendor/…` as the first draft's README says (`DEEP_ORACLES`, or
`../deep-oracles/doneright/oracles` beside the checkout); a missing file fails with `BLOCKED:`.

```sh
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/297-oracle-redraft-4841 --no-file-parallelism --testTimeout=600000
```

The lane runs alone (`lane.json`). Not run by this job: no build, no vitest, and no `tsc` (this worktree has no
`node_modules`, and `npm ci` was out of scope); the requester runs them.
