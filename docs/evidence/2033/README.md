# Hand e2e for #2033

The real `deep-gpu` draws the local-light scenes of `tests/acceptance/2033/helpers.ts` under a shadowed spot light and
a shadowed point light at 1, 4 and 16 m: AC4's wall (0.5 m thick on a plane) and AC3's sphere (subdivision 4) and box.
It draws each scene with main's binary (78ec768d5) and with this branch's (0435da980), each built in a fresh clone on
Mac18,1 (macOS 27.2, Node 24.22, 2026-12-02).

`e2e.ts` casts CPU rays as the suite does. For the wall it picks the plane pixels whose ray to the light runs at least
0.25 m inside the wall; one the shadowed frame lights more than 4 codes above the light-off frame is a leak. For the
sphere and the box it picks the pixels the rays call lit, 0.25 m from a shadow edge (AC3's reading); one more than
4 codes off the `shadow: false` frame is a stripe. Either is painted magenta.

| Scene | Light at 16 m | Judged px | Main | This branch |
|---|---|---|---|---|
| wall, leaks | spot | 29,837 | 488 | 0 |
| wall, leaks | point | 29,837 | 392 | 0 |

Every other scene and distance reads 0 on both sides (`e2e.txt`).

- `wall.png`, `sphere4.png`, `box.png`: each scene's six frames, rows spot 1, 4, 16 m then point 1, 4, 16 m, columns
  main then this branch, marks in magenta. With the spot 1 m from the wall's far face, everything it lights is hidden
  by the wall, so that frame is black on both sides.
- `e2e.txt`: the run's transcript.
- `e2e.sh` and `e2e.ts`: the run. Usage: `bash docs/evidence/2033/e2e.sh <main deep-gpu> <branch deep-gpu> <out dir>`.

Checked by eye: main's leak runs along the shadow edge cast by the wall's near vertical end (16 m rows), and this
branch's frames have none. No stripes or acne on the plane, the sphere, the box or the wall's lit faces on either
side. The stair-stepped far edges at 4 m and 16 m are the 512 px map's texels and look the same on both sides. This
branch's penumbrae at 16 m are a little crisper, as the change intends: the filter's one-texel floor now blurs only
toward the lit side.
