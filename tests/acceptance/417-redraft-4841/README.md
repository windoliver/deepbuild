# Blind redraft of #417's fonts and fallback tests after #4841

A redraft, by a fresh run of the blind acceptance-test job (design: Dogfooding), of two disputed files of the
first draft in `tests/acceptance/417/`: `fonts.test.ts` (AC4, AC8) and `fallback.test.ts` (AC6). These two files
run in place of the first draft's two; the first draft's other files and its helpers and fixtures stand.

## What was read

Issue #417 (`gh issue view 417`: its AC4, AC6 and AC8 lines and the fonts, fallback and `math` role fields;
`node scripts/design-section.mjs --issue 417` answers BLOCKED, since #417 is closed and the script reads open
issues only, so the design sections are the ones the first draft's README cites), AGENTS.md,
GLOSSARY.md, the first draft in `tests/acceptance/417/` (its two disputed files, `helpers.ts`, `README.md`,
`BASE-FAILURE.txt`, `tsconfig.json`), `crates/deep-text/fonts/` and the shipped looks in
`crates/deep-canvas-marks/looks/`. No implementation diff, history, branch or PR was read.

## The base and the dispute

Base: `af1cb047c` ("Merge pull request #4852"). At this commit `crates/deep-text/fonts` still holds 11 faces,
the three static Inter faces among them, beside `InterVariable.ttf`, and the shipped looks still name
`Inter-Regular.ttf` for their body font. Issue #4841 removes the three static Inter faces
(`Inter-Regular.ttf`, `Inter-Medium.ttf`, `Inter-SemiBold.ttf`); Inter then ships only as `InterVariable.ttf`,
which `deep-text fonts` lists with family "Inter", and the shipped looks name it for their body font. The first
draft's oracle tests read `crates/deep-text/fonts/Inter-Regular.ttf` from disk, so once that file is gone they
throw ENOENT before judging anything. Each now reads Inter as `crates/deep-text/fonts/InterVariable.ttf`, which
is bundled both before and after #4841.

## What changed from the first draft

- `fonts.test.ts`, "AC4 the licence oracle refuses what it should: ...": the Inter face it plants is
  `InterVariable.ttf`, not `Inter-Regular.ttf`. Same licence file, same five verdicts.
- `fonts.test.ts`, "AC8 the math-face oracle tells a text face from a math face: Inter carries no MATH table":
  reads `InterVariable.ttf` (tables: no `MATH`, has `cmap`). Same two expectations.
- `fallback.test.ts`, "AC6 the oracle catches a face that lacks a grapheme and a Han run not shaped as zh-Hans":
  the planted wrong program draws every grapheme from `InterVariable.ttf` as `en`. Same expectations: Inter maps
  A, has no 面, and the oracle names 面 as lacking U+9762 and a Han run not shaped as zh-Hans.
- Every other test in both files: unchanged in title, surface and expected values. The files import the first
  draft's helpers and fixtures from `../417/`. The first draft's comments are gone (AGENTS.md: no comments), the
  explanatory one in the AC6 drawing test now sits in its assertion message, and the first draft's `mapped`
  helper is named `codePointsAFaceMustMap`.

## Run them

Both files build cargo binaries, so the folder runs alone (`lane.json`).

```sh
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/417-redraft-4841 --no-file-parallelism --testTimeout=600000
npx tsc -p tests/acceptance/417-redraft-4841/tsconfig.json
```
