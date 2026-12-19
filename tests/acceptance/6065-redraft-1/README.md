# Acceptance tests for #6065, redraft 1: an item's own at.scale grows a text, an axis, a series and a point set

Written blind from issue #6065 and base commit `38361284cf7b87a9c1d7d24496b3cd317ed627ca`, the head of PR #6032, by a job that saw no implementation, branch or pull request for the issue and not the earlier `tests/acceptance/6065/` folder. Style and the reading of pictures follow `tests/acceptance/5949/`, whose helpers this suite imports.

| ID | Checked by | Planted twin |
|---|---|---|
| `AC1 #6065.9f0ef49f` | One test for `film2d` and one for the live view: a chart of the four kinds, each at its own position (`at.pos`), drawn with no scale and with `at.scale: [2, 2, 1]`. Every part of the second must lie at twice its distance from its item's position and have twice its size, within 0.5 px, of the first. Fails at the base by its assertion. | An untagged row: the unscaled picture checked against itself fails every kind by distance and by size. |
| `AC2 #6065.c6ffc928` | For each path, the chart with no `at.scale` and with `[1, 1, 1]` has the pixel hash recorded at the base. | `twins/half-pixel-shift`: every item drawn half a pixel right. |

## Numbers

From the issue: scale `[2, 2, 1]`, twice the size, 0.5 px, and the base's own bytes. This job's choice: a 640 × 400 page, the item positions (marks 20,20; axis 200,20; series 380,20; text 420,200.5) and local coordinates small enough that the doubled chart stays on the page. The axis line sits at local y 40.875, so it is at 60.875 at scale 1 and 101.75 at scale 2, the fractional places 5949 uses. These were not drawn: no Metal device was available when this was written.

## Not yet recorded

`base-pixels.json` holds empty hashes. Until a Mac round fills them from the base, criterion 2's tests fail as `INCONCLUSIVE`, never a pass. The round also writes `BASE-FAILURE.txt`.

## Running it

```sh
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/6065-redraft-1 --testTimeout=600000 --reporter=verbose --silent=false
```
