# Dispute: the first draft's square grids name no precedence, which the recipe now refuses

This redraft exists because of this dispute. The first draft is `tests/acceptance/934/`, written at `850a2d2bf1`. This
file is the work's, not the blind job's: the job wrote the other files of this folder and never saw this one.

## What fails

#2385 (`5e8f4a4d36`) landed on main while #934 was built. Since then, on a square grid:

- the terrain recipe `tiles.terrain@1` wants a neighbour's terrain only where `precedence` puts it before the cell's own;
- under `corners_and_sides`, it wants a corner's neighbour only where both sides beside it keep the cell's own;
- it refuses a cell no tile fits, and a tile no cell could take.

The first draft's square grids, the 64 × 64 grids under `sides` and `corners_and_sides` and the 5 × 5 grass grid, name
no precedence. They list a tile for each of pixel@1's masks of each other terrain. On merged main the recipe refuses
each of them at check, before any library runs:

```
the terrain recipe expands over terrain 0 of square-sides: [{"check":"document.validate","code":"bad_doc",
"path":"items/floor/params/tiles/1/labels","actual":{"tile":1,"terrain":"sand","label":0},"what":"no cell could take
tile 1: its label 0 is sand, which a water cell never wants there under precedence []"}]
```

The 5 × 5 grid and the `corners_and_sides` grid fail the same way. The first draft's run on the work fails 6 of 10.
Five are refused as above: AC1's square test, AC2's planted `edited_cell_only`, AC3's two tests and AC4's planted
`counter_variants`. AC5's taste call was made on pictures from before the merge, which the work no longer draws. The
other four pass on the work and keep running: AC1's hex test, AC2's square one-cell edit and hex edit, and AC4's
reversed edits.

## How the redraft was made

The disputed criteria went to a fresh run of the suite's blind job. Its inputs were issue #934, the design, and main
at `1442390868` with the first draft cherry-picked. It never saw the work. Its brief named the disputed tests and the
base fact above, which the design states. It was asked to keep the issue's expected values and the first draft's
surfaces. It gives the square grids a precedence, `[water, sand, grass]` and `[water, grass]`. It lists only the tiles
the recipe takes. Its base run fails 8 of 8 at the missing pack, after the recipe accepts each fixture
(`BASE-FAILURE.txt`).

## The redraft on the work

`934-redraft-a` passes 7 of 8 on the work in one run through the throttle (95 s). The eighth, AC5, is `INCONCLUSIVE`
until its taste call is recorded. Its call is `TASTE.json`, made on the owner's delegation on that run's pictures,
which are listed in `docs/evidence/934/media.json`. The six first-draft tests that fail are retired in
`known-failures/acceptance-934.json`, each naming its redraft.
