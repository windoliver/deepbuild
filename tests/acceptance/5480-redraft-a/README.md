# #5480 AC1, drafted blind (redraft a): no step waits on the model in the app

A blind redraft of the "with no step waiting on the model" half of windoliver/deepbuild#5480's first criterion, written
from the issue, the base commit `74c91e49ce8393c83b0788c52a074dc4849f3146` and the first draft's suite
(`../5480/`) only. No implementation of #5480 existed anywhere this job could read. The slot-switch half and the
`live-app-keeps-fallback` twin stay with the first draft.

## Criterion

AC1 `#5480.1fe10cc1`: "In the app, a live piece's image slot switches from the fallback to the model's picture at the
step its answer is recorded, with no step waiting on the model". The ID is `#5480.` and the first 8 hex of SHA-256 of
the checkbox's text, trimmed and whitespace collapsed (`scripts/proof-change.mjs`'s `criterionId`), recomputed from the
issue as it reads now.

## The dispute

At the base, installing an images@1 model sends two qualifying prompts to the model's endpoint
(`packages/extension-host/src/models.ts`, `QUALIFYING` and `qualifyImage`), so #1446's loopback fixture already holds two
calls before any play. The first draft's `judgeSwitch` waits for `fixture.until((c) => c.length > 0)`, which returns at
once, so its 2 s hold can start before the play reaches its ask at step 30, and a play that stops only once its ask is
pending can still count enough steps in the window. This redraft starts its hold only once the play's own ask has
reached the model: a call whose prompt is the first draft's template filled with its ask's value,
`A paper boat on wave 5480 at dusk.`. Neither qualifying prompt is that text.

## What was read

AGENTS.md; the issue's body (`node scripts/design-section.mjs --issue 5480`: the issue links no design section); the
first draft's `README.md`, `BASE-FAILURE.txt`, `helpers.ts`, `ac1-slot-switch.test.ts`, `twins.json`, `lane.json`;
`../1447/hub/helpers.ts` (`fill`, `promptOf`, `openLive`), `../1446/jobs/helpers.ts` (the fixture: `calls`, `until`,
`respond`, each call's `prompt`, `end` and `status`), `../325/helpers.ts`, `../3517/helpers.ts`, `../1447/hub/` tests
(how they find a play's call by its filled prompt), `../1447-redraft-a/` (layout), `packages/extension-host/src/models.ts`
(the qualifying prompts). Imported read only: `../5480/helpers.ts` (`playInApp`, `liveRun`, `ASK_STEP`, `PANEL`,
`sleep`, `none`, `failsNaming`) and `../1447/hub/helpers.ts` (`promptOf`).

## Tests

| File | Test | Base |
| --- | --- | --- |
| `ac1-no-wait.test.ts` | `#5480.1fe10cc1 a live piece shown with deep show and played from the app runs on at least a quarter of 60 steps a second over a 2000 ms hold that starts once its own ask of step 30 has reached the model` | fails |
| `ac1-no-wait.test.ts` | `#5480.1fe10cc1 the planted live-app-ask-waits, whose app play moves no further while an answer is pending, fails it with a step waiting on the model` | fails |

The judge plays the first draft's document in the app with `playInApp` (its fixture holds every answer from Play on),
waits up to 60 s for a call whose prompt is `A paper boat on wave 5480 at dusk.`, then takes two `live.run {panel}`
readings 2 s apart. It fails when the held call ended within the hold, when either reading gives no numeric `steps`,
or when the play ran fewer than a quarter of 60 steps a second over the time between the readings; that last failure
ends `a step waited on the model`.

`twins.json` maps `#5480.1fe10cc1` to `live-app-ask-waits` (`DEEP_HUB_PLANT`). The twin's test runs the same judge on a
hub started with the plant and passes only when a failure ends `a step waited on the model`; a hub that can't start
with the plant fails it, never passes it.

## How to run

```sh
npm ci --ignore-scripts
scripts/lease npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-show --bin deep-logic
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -p deep-hook
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5480-redraft-a \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Both cargo builds go to the checkout's own `target/` (no `CARGO_TARGET_DIR`): the hub finds `deep-show`, `deep-logic`
and `deep-hook` only there. It runs alone (`lane.json`: timing).

## Known limits

- The prompt the hub sends for the play's ask is taken to be the filled template, as `live.play` sends it in #1447's
  suite. A hub that sends other text for it fails the first test, naming the prompts the model got.
- A play whose ask takes more than 60 s of wall clock to reach the model fails rather than passes.
