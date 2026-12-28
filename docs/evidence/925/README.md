# #925: nav.lib@1 pictures and video

The pictures and the video live on `refs/evidence/925`, listed in `media.json` (#4075); `pictures/` holds the two scripts that draw them from real outputs:
- deep-logic bakes of logic items that call `nav.lib@1` through the shipped `nav.astar@1.0.0`, a planted library, or the library as it stood at 94c7613ed3, before the corner fix;
- deep-physics `nav.reach` replies to those bakes.

No app surface draws a nav graph or a logic item's arrays, so these are drawings of the outputs, not app screens. The levels and pairs are the blind suite's: #183's 12 × 12 m level, #271's three-block level, 50 seeded pairs each.

| File | Shows |
| --- | --- |
| `ac2-rooms.png` | 50 funnelled routes on #183's level: nav.reach PASS, 0 crossings, busiest step 8,579,065 fuel of 10,000,000; beside them the planted `nav_funnel_skips_corner`: FAIL, 21 crossings, each naming its array, step and segment |
| `ac2-blocks.png` | 50 funnelled routes on the three-block level: PASS, 0 crossings; beside them the library as of 94c7613ed3: FAIL, 2 crossings at `block_wall` and `block_drop` |
| `ac2-fix.png` | close-ups (3 × 3 m) of the four pairs the library crossed before the corner fix (16 crossings on #183's level, 2 on the three-block level), before and after, with the 0.3 m capsule round each waypoint |
| `ac2-corridor.png` | the L corridor: 3 waypoints, the middle one (4.282842712474619, 0, 1.7171572875253809), 0.400000000 m from the inner corner (4, 2) |
| `ac3-arrive.png` | speed against distance along a straight 10 m route: 2.000000000 m/s at 0.5 m from the goal, stopped at x = 10 and never past it; the planted `nav_follow_never_slows` passes the goal at step 150 (x = 10.067) |
| `ac6-ac8-follow.png` | AC6: off_route per step, pushed 1.0 m at step 60 (true), 0.5 m (false on every step), the planted never-reports (false); AC7: false at 0.79 m and true at 0.81 m, the planted next-waypoint true at 0.5 m; AC8: pushed to (5, 2), velocity +z 4.000, the planted one −4.000 |
| `ac4-budget.png` | fuel per step of a budget-500 search on a 10,000-node grid: 1,477,589 in step 0, at most 443,696 after, done at step 19, under the app's 10,000,000 and the web's 7,672,634; logic.budget BLOCKED only for the web's timed run; the planted `nav_ignores_budget` FAIL, 9,300,892 at step 0 over the web ceiling |
| `ac9-clamp.png` | clamp on the 0.2 m strip: a move 1 m outside stops at (1.2, 0, 5.375), one inside returns `to`, one across the cut row stops at its near edge z = 6.0; the planted `nav_clamp_end_only` returns (0.6, 0, 8.0) past the row |
| `walk.mp4` | a unit (4 m/s, arrival 1 m) following pair 5's funnelled route through #183's level with `follow`, one bake step a frame: 20.99 m in 405 steps, off_route false on every step. It turns inside `arrival` of each waypoint, so its centre crosses the end of `wall_east_north` near step 117: #5118 |

Before these were judged, the video showed `off_route` reading true on 55 of the 405 steps while the unit walked its own route: `follow` measured off_route only from the leg after the waypoint it had moved on to, while the unit was still rounding that waypoint inside `arrival`. This PR fixes that (the pack's follow fixture holds a probe for it, which the library before the fix fails). The pictures are drawn after the fix.

The library before the corner fix is read from 94c7613ed3 by `git show`, so `scenes.ts` needs this repository's history. Rendering opens the pages through `tests/acceptance/49/browser.ts` and needs `ffmpeg` on the PATH.

`render.mjs` writes each file into its output folder; `node scripts/evidence-media.mjs push 925 <file>...` puts a redrawn one on the ref. To redraw them, copy `pictures/scenes.ts` to `target/evidence-925/gen.test.ts` and run it, then render:

```bash
node node_modules/vitest/vitest.mjs run --root target/evidence-925
node docs/evidence/925/pictures/render.mjs target/evidence-925/scenes.json "$PWD/target/evidence-925/png"
```
