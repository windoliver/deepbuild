# Dispute: the first draft's envelope scene is refused before a frame is drawn

This redraft and `../477-redraft-ac1b/` exist because of this dispute. The first draft is
`tests/acceptance/477/ac1-envelope.test.ts` and `ac1-totals.timed.test.ts`. This file is the work's, not a blind job's:
neither job saw it.

## What fails

The first draft's every-pass scene holds a material operator whose declared cost at the envelope's size is 386 ms a
frame. The document's validator, which the work doesn't touch, holds a showpiece's operators to 4 ms, so the envelope
refuses the scene:

```
the combined envelope is answered, not refused: {"code":"refused","issues":[{"code":"over_budget","severity":"error",
"ids":["op"],"path":"budget","actual":{"operator_ms":386.0352,"cap_ms":4,...
```

No frame is drawn and no pass is timed, so the work can't make the test pass. The suite's `BASE-FAILURE.txt` says no
document of it had been read by the renderer when it was delivered.

## How the redrafts were made

Two fresh runs of the blind job each got the issue, the design, the base `590cd351f8` and criterion 1. Neither was told
of the dispute, of the other or of the work. After their first drafts, both were given names that this suite's other
criteria already fix: the pass `scene3d.rays_build`, the planted program `ray_rebuild_untimed` and the shape of
`docs/evidence/477/envelope.json`. The second was also given the names of the frame log's fields, which are the first
redraft's own. Each says so in its README.

## What is decided

The base column is read from the base program's own answers to each suite's calls; neither suite ran there under vitest.

| Test | On the base | On the work |
|---|---|---|
| `477-redraft-ac1/ac1-top-level.test.ts`: the frame time counts the rebuild, and its planted twin | fails | both pass |
| `477-redraft-ac1b/ac1-rebuild.test.ts`: the same, and its planted twin | fails | both pass |
| Both redrafts' record of an M1 and an M3 | fails | open: neither Mac is at hand (#6134) |
| Both redrafts' timed totals | not run | see `docs/evidence/477/envelope.json` and the PR |

Two redrafts that pass decide against the first draft with no ask (design: Dogfooding), so the lanes run
`477-redraft-ac1` in its place. The totals and the two other Macs are not decided by this: they stay open.
