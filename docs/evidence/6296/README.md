# #6296 evidence: a race on the canvas

The pictures and films are `deep-show`'s own exports of two documents, each with #5990's race library, oval and cars (`tests/acceptance/5990/fixtures.ts`): one lone car (`LONE(0.8)`), and the field of seven (`FIELD_GRID`). The road is swept along the same curve item the race names as its line, and each car and wheel stands where the world puts it.

- `before-after.png`: main at `0f03ae920f` beside this change. Main draws neither document, so its side holds the app's reply in words. The captions stand outside the app's frames.
- `one-car.png`, `one-car.mp4`: the lone car at 2 s, and its 4 s.
- `race.mp4`: the seven cars' first 12 s at real speed. They pull apart by skill, 0.8 in front and 0.5 last.
- `web-page-race.mp4`, `web-page-race-6s.png`: the same seven cars as an exported web page in headless Chrome, with main's web player at `0f880034dd` on the left and this change's, built at `37d8ba1a71`, on the right. With main's player `along` stays 0, no car steers, all seven leave the track, and the page shows no notice.
- `web-page-rebuilt.png`: the pages exported by the app built with the web player at `110ce27580`, rebuilt after main at `8cc4bb8877` was merged: the lone car at 2 s, and the seven at 2, 6 and 12 s. At 2 s the seven cars' `along` is 43.97, 43.97, 35.90, 35.90, 27.83, 27.83 and 19.77 m, and the lone car's is 3.97 m, the app's own numbers.

## The same documents on both builds

| Build | `deep_show` | Still at 2 s | `rivals.along` at 2 s |
|---|---|---|---|
| main at `0f03ae920f`, one car | refused: `logic_refused` at `rivals`, "logic.step can't evaluate this" | `no_revision` | none |
| main at `0f03ae920f`, seven cars | the same | `no_revision` | none |
| this change, one car | presented, no issue | exported | 3.97 m, the car 4.00 m up the straight |
| this change, seven cars | presented, no issue | exported | 43.97, 43.97, 35.90, 35.90, 27.83, 27.83, 19.77 m |

A logic step reads the last place its car reached before the step's own time, so `along` trails the drawn car by about one step's travel, 0.03 m here.

`deep-logic check` on the piece as main's canvas builds it, without the document's line, on both builds:

```
race.line names line, no curve@1 item of the document
```

## An item a logic output drives, in a document with a world

A kart whose logic drives it, and a post whose place a driver takes from that logic's output, with no race in the document:

| Build | Without the driver | With it |
|---|---|---|
| main at `0f03ae920f` | presented | refused: `physics_refused` at `worlds/track`, `ref_unresolved` at `drivers/paces/vars/a` |
| this change | presented | presented |
