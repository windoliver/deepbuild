# Blind redraft of #1562 AC1's guard: the thin box shows only through its coplanar top face

Written blind from issue #1562, AGENTS.md, base commit `01c5af53e` and the original blind suite
(`tests/acceptance/1562/` at `b42e5ad1f`). No implementation was read: no branch, worktree, pull request or session of
the work on #1562. It replaces one disputed test of `tests/acceptance/1562/seek-play.test.ts`; the original suite stays
as it is.

## The dispute

AC1 `#1562.841d089f`: "A thin box beside a box that moves, sought to frame 40 in a fresh process and reached by playing
frames 0 to 40, gives the same pixel hash under a look with `basis: physical`."

The original guard, "the thin box draws at frame 40 and the moving box moves between frames 0 and 40", asserted that
frame 40 played differs from frame 40 of the same document without `c_slab`. On the Spark (run i1562j) it failed at the
base and at the implementation head alike: both frames hash `c04216b0…`. The fixture explains it. `c_slab`
(0.8 × 0.02 × 0.8 m at (0.5, 0.99, 0)) lies wholly inside `b_base` (2 × 1 × 2 m at (0, 0.5, 0)); the only face of it
that can show is its top, coplanar with the base's top at y = 1, so whether it shows is the coplanar tie's outcome. At
the base (`ties.rs`, `scene3d.wgsl`) each solid takes, in ID order, the least rank no overlapping solid of an earlier ID
holds, and the later rank is pushed back. At frame 0 `a_mover` overlaps `b_base`: ranks `a_mover` 0, `b_base` 1,
`c_slab` 0, so the slab's top wins the tie and shows. From frame 3 the mover has left: `b_base` 0, `c_slab` 1, so the
base's top wins and the slab is hidden. At frame 40 no correct renderer that ranks from where the solids stand shows the
slab, so "frame 40 differs without the thin box" asks what such a renderer can't give.

## What the guard asserts now

| Test (title starts `AC1 #1562.841d089f`) | Asserts |
|---|---|
| … the thin box shows through its coplanar top at frame 0, where the moving box touches the base, and the moving box moves between frames 0 and 40 | in one play of frames 0 to 40, frames 0 and 40 differ by pixel hash; and frame 0 played differs by pixel hash from frame 0 of the same document without `c_slab` |

Frame 0 is where the ranks make the slab's top win, so the play draws the thin box there, and frame 40 is where the
ranks have swapped. Together with the unchanged planted twin (`ties_rank_on_set_change`, which keeps frame 0's ranks
and so shows the slab at frame 40, failing seek against play there), the guard shows the frame-40 equality is not
vacuous: the thin box draws in the play, the mover moves, and the tie's outcome at frame 40 depends on the ranks. A
hidden slab changes no pixel (run i1562j: frame 40 with and without it hash alike), so the frame-0 difference is the
slab's top showing. Both hold at the base (it ranks every frame) and for any renderer that ranks from where the solids
stand.

Unchanged from the original, with its scene, IDs, frames, look, seed and planted name: AC1's seek-against-play test at
frame 40 and its planted twin, and AC3's two tests (20 seeded frames, and its planted twin).

## Files

- `seek-play.test.ts`: the original file with the guard replaced.
- `helpers.ts`: the original helpers, cut to what this file calls (no deep-show, render-back or AC2/AC4 parts).
- `fixtures/look.json`, `tsconfig.json`: copied unchanged.
- `twins.json`: AC1's and AC3's planted name. `lane.json`: alone, slow `seek-play.test.ts`.

## Run them

```sh
npm ci
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  npx vitest run --root tests/acceptance/1562-redraft-ac1 --testTimeout=3600000 --no-file-parallelism
npx tsc -p tests/acceptance/1562-redraft-ac1/tsconfig.json
```

It builds `deep-gpu` once (`cargo build --locked --bin deep-gpu`, honoring `CARGO_TARGET_DIR`) and needs a GPU wgpu can
draw on; a reply naming `unsupported_platform`, `gpu_unavailable`, `no_device` or `no_gpu` fails `INCONCLUSIVE:`, and
no cargo fails `BLOCKED:`. Not run by this job: only type-checked. At the base the two planted-twin tests fail at
deep-gpu refusing the unknown name `ties_rank_on_set_change`.
