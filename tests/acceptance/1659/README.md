# Acceptance tests for #1659: speed tables tell the truth

Written blind from issue #1659, the design sections it links (How runs become one of five verdicts; What done means,
fixed at the start) and the base commit `5a45d96cc`, through the surface the owner named for the issue's open
interface question: `checkTable(table, run)` beside `checkSpeed` in `@deepbuild/checks-numbers`
(`packages/checks-numbers/src/index.ts`), with its `StatedTable`, `RunFile` and `TableResult` shapes. The entry is
imported lazily (`helpers.ts`, `judgeTable`), so each test fails on its own at the base. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## Running

Node only: no cargo, no hub, no GPU, no network.

```sh
npx vitest run --root tests/acceptance/1659
npx tsc -p tests/acceptance/1659/tsconfig.json
```

There is no `lane.json`: `scripts/lanes-lists.mjs` puts every folder holding one in the alone block, and
`scripts/alone-lint.mjs` asks that block for a binary, timing or shared reason, none of which this pure, synchronous
suite has, so it runs in the default lane.

## What each file proves

The planted tables are built by `ratioTable` in `helpers.ts`: ten scenes, `scene-01` to `scene-10`, timed as `ours`
and `baseline` (or `other tool`), on the header's build under one settings record, three repeats a cell, each cell
stating n and its spread, and a ratio column printing median over median.

1. `planned-cells.test.ts`: the complete 10-row table passes; with `scene-07` missing from the run file it is BLOCKED,
   naming `scene-07`; printing "1.2× faster" in that row's ratio cell it is INVALID, naming `scene-07` and `speedup`.
2. `summary.test.ts`: "1.14–2.32×" over ratios 1.14 to 2.32 passes; the planted "1.4–2.3×" fails, naming `scene-01`,
   the 1.14 row.
3. `builds.test.ts`: `scene-03`'s baseline run on another build makes the table INCONCLUSIVE, naming both sha256
   hashes; the same cell marked `carried` from that build, in a plan with no ratio column, passes.
4. `projected.test.ts`: a movie time projected from 8 sampled frames × 240 in a measured column fails, naming
   `trailer` and `movie time`; in a projected column, leaving out startup, encoding and loading, it passes with a line
   reading "reading".
5. `repeats.test.ts`: n = 4 over 4 repeats passes; n = 5 over 4 fails, naming the cell; n = 0 is INVALID, naming it.
6. `quality.test.ts`: a cross-tool ratio with no quality record gives a line reading "timing only"; the planted
   "2× faster at equal quality" with the quality condition unmet on `scene-02`, `scene-05` and `scene-09` fails,
   naming all three.
7. Each planted table passes on the merge base, because the base has no table check at all: every test above fails
   there, as `BASE-FAILURE.txt` records, so every criterion fails on main before the change.

Findings are matched by the names the criteria give (row, column, hash, scene) and the two quoted phrases, never by
sentence wording.
