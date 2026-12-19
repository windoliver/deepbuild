# #6093's blind redraft a: criteria 1, 2 and 4

Written blind at base commit `6b41dfceab` as #6093's redraft a of criteria AC1 (opens and draws), AC2 (night) and AC4
(the sparkle trail), from issue #6093 (read live), the design sections it links (Builder; Sky `sky@1`; Particles
`particles@1`: trails and mesh draws; Look `look@1`: bloom; Scenes, physics and the canvas core), AGENTS.md and
ADR 0001, by a job that never saw an implementation of #6093, another worktree, branch or pull request. Criteria 3, 5
and 6 are not here.

| Criterion | File | Tests |
|---|---|---|
| AC1 `#6093.eb2fcb68` | `ac1-opens-and-draws.test.ts` | the storybook castle; its planted twin |
| AC2 `#6093.9efacc29` | `ac2-night.test.ts` | the storybook castle; its planted twin |
| AC4 `#6093.397a7779` | `ac4-sparkle-trail.test.ts` | the storybook castle; its planted twin |

## Surface

`deep-gpu run`, one JSON line in and one out, one `view3d` call per time: the document and its look as the files hold
them, `size: [1280, 800]`, `packs: [packs/composites-1.0.0]` (as the castle's suites pass it), `fps: 60`,
`from: f, frames: 1, capture: [f]` with f = round(60 t), `targets: ['final']` (and `'ids'` for AC2). A reply with a
`code` is a refused document. Times come from the document's `transport.span`: 0 s, the middle and the end. The build
is `tests/acceptance/448/helpers.ts`'s `useGpu` (cargo through `scripts/lease`). All of this exists at the base. The
app's 3D view itself (a hub, `deep show`, the app's window) is a larger surface not driven here.

## How each criterion is read

- **AC1.** Each of the three frames is answered (no refusal `code`) and nonblank: no one color covers more than 90% of
  its pixels. Twin: the castle example with every item its pack expands (`composites.*`) taken out. It still lists
  its pack, so `view3d` checks it with `document.validate` and refuses it whole.
- **AC2.** On the middle frame's final PNG, as sRGB to OKLab: the mean L of rows above height ÷ 5 is below 0.40 and
  their mean b below 0. The sky is the pixels the ids target leaves empty; there a blob is an 8-connected run of pixels
  at or above halfway between the sky's median L and its brightest; the moon is the blob holding the brightest sky
  pixel, at least 12 px in both width and height and filling at least 60% of its box, and its mean L is above every
  other blob's peak (the stars). Warm highlights are pixels with L ≥ 0.6, b ≥ 0.05 and a ≥ −0.03, at least 0.3% of
  the frame. Twin: the castle example at dusk, whose sky has no moon.
- **AC4.** The document holds a `particles@1` item; its frames at the middle of the span and 0.5 s later differ in at
  least 200 px (any RGB channel); with every `particles@1` item removed, the same two times have the same PNG and no
  pixel differs. Twin: the castle example with a `particles@1` item added; its camera orbits, so the two times still
  differ with the trail removed.
  Not held here: that the trail winds up around the central spire. That is left to the owner's picture (AC6).

## Two facts of the base the tests allow for

The suite and a probe ran on the base (`BASE-FAILURE.txt`).

- The castle example with its look draws with a notice `lights_over_budget` naming 33 of its lights (seen by the
  probe). No test reads notices, so the twins built from it fail only for what each plants.
- `view3d` skips an item of a kind it doesn't know, with no refusal and no notice. This job didn't see it on the base
  and takes it as its brief states it. So AC1's "no item refused" is read as `view3d`'s refusal, and an unknown kind
  would go unseen here.
- In a document whose items expand through its packs, such as the castle, `view3d` doesn't check an item's params
  either. The castle with a box of size `[-1, 1, 1]` draws the castle's pixel hash, so the first draft's twin was
  retired. A document that lists packs and has no item that expands is checked by `document.validate` and refused
  whole, which is what AC1's twin plants.
