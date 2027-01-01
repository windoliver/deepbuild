# #5876, first criterion, sixth blind redraft

Written at the base `f5090ffbe6` by a job that saw the issue body, the design sections the issue links, the owner's
ruling on the criterion's words and facts about earlier drafts' fixtures. It read no other suite for #5876, no branch,
pull request or comment. Nothing here was run: the job ran no build and no test.

The criterion, `#5876.272b8824`:

> On a fixture whose frame is over its class because one planted pass shades every pixel eight times, the read's first
> row is that pass, and its `saves_ms` is within 25% of the measured drop once the pass is removed (drafted); a planted
> read that ranks by the estimate alone, on a fixture whose estimate and measurement disagree, fails, naming the row

## Files

| File | What it is |
|---|---|
| `frame-cost.test.mjs` | the criterion's test and its planted twin, both reading `deep_query {what: "frame_cost", of: {t: "0s"}}` from a release `deep-show run` |
| `helpers.mjs` | the fixture, the release build under `scripts/lease`, the read, and the judgments |
| `lane.json` | runs alone: it times frames on the reference Mac's GPU |

## The fixture

A `figure` (2 ms frame GPU, render scale 1 while moving) at 1600 x 900: an orthographic camera turning 1 degree over
10 s, so frames are drawn, and, when planted, one `particles@1` item of 8 full-resolution puffs 2400 px wide, so each
covers the whole frame and the particles pass shades every pixel 8 times. The bare figure is the same document without
the item. The planted pass is found as the one pass row the read with the plant has and the read without it lacks.

The twin's figure adds a 1 cm box to both documents and is read by a `deep-show run --costs` file that is the base's
`crates/deep-canvas/costs.json` with `effects.particles` priced at almost nothing (1 ns a run, 0.0001 us a MB,
0.000001 ns a covered pixel): the measurement still puts the particles pass first, the estimate puts a scene pass first.
The planted read is the real read's rows sorted by `saves_ms` alone; the judgment must fail on it, naming its first row.

## The estimate, from the base's cost model (`cost.rs` `estimate_by`, `costs.json`)

1,440,000 px. Only passes a drawn item of their module's kinds (or the look) turns on are charged; `camera@1` is a core
kind, so the main figure charges no scene3d pass.

- With the plant: `effects.particles` 25,083 ns + 17.28 MB x 0.0454 us (under its 93.5 MB step) + 0.0991 ns x 8 x
  1,440,000 = 1.168 ms. If the session's look turns on bloom (`effects.glow`, 0.260 ms) and the ground grid
  (`effects.grid`, 0.329 ms), 1.757 ms. Within 2 ms either way; GPU memory about 31 MB at most, within 256 MB.
- Without it: 0 ms, or 0.589 ms with that look.
- The twin, with the box: `scene3d.geometry` 59,789 ns + 28.8 MB x 15.2152 us (over its 14 MB step) + 24 vertices x
  24.27 ns = 0.499 ms; `scene3d.output` 20,759 ns + 17.28 MB x 29.3938 us = 0.529 ms; `scene3d.object_id` 0.014 ms;
  particles about 0. 1.042 ms, or 1.631 ms with that look.

## The measurement it expects

From the earlier drafts' readings, a bare 1920 x 1080 frame measured p95 1.60 and 2.12 ms (p50 0.91 and 1.07 ms);
scaled by pixels, about 1.11 to 1.47 ms at 1600 x 900, within 2 ms. The particles' covered-pixel rate was fitted at
1920 x 1080 over depths up to 8, so the plant should add about 1.17 ms, giving about 2.3 to 2.6 ms at p95, over 2 ms.
The test checks both from the two reads before it judges the ranking and prints the two frames' times and the limit.
The measured drop is the whole frame's GPU p50 with the plant less the whole frame's GPU p50 without it.

## Open

- If a 3D view with no scene3d item skips its own passes, the frames are lower than expected and the fixture check
  fails, printing its times; the design does not say.
- The design writes the frame as `frame: {cpu_ms, gpu_ms} (p50 and p95)`; the helper reads `gpu_ms.p95` or `p95.gpu_ms`.
- An INCONCLUSIVE read fails the test, saying so.
