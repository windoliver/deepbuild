# #5480 AC1, the no-wait half, drafted blind (redraft b)

A blind redraft of one disputed check of windoliver/deepbuild#5480 ("Live pictures in the app's player: a playing canvas
hands gen.ask@1 asks to the hub and records their answers"), written from the issue, the first draft in
`../5480/` and the base commit `38a7d6954914aff2f895ab8d842bec7c6d6a45d8` only. No implementation of #5480 existed
anywhere this job could read. It edits nothing outside this folder.

AC1 `#5480.1fe10cc1`: "In the app, a live piece's image slot switches from the fallback to the model's picture at the
step its answer is recorded, with no step waiting on the model". This folder redrafts only its "with no step waiting on
the model" half and that half's planted twin `live-app-ask-waits`. The slot switch and `live-app-keeps-fallback` stay
with the first draft.

## What was read

- `gh issue view 5480 --repo windoliver/deepbuild`: scope and the two criteria. `node scripts/design-section.mjs
  --issue 5480` links no section.
- AGENTS.md (Proof).
- The first draft, read only: `../5480/README.md`, `helpers.ts`, `ac1-slot-switch.test.ts`, `ac2-replay.test.ts`,
  `lane.json`, `twins.json`, `BASE-FAILURE.txt`.
- Read only, for the world and the fixture: `../1447/hub/helpers.ts` (`openLive`, `buildPiece`, `fill`, `promptOf`),
  `../1446/jobs/helpers.ts` (the loopback fixture: `calls`, `until`, `respond`), `../325/helpers.ts` (`control`,
  `run`) and `../3517/helpers.ts` (`asTheApp`).
- `packages/extension-host/src/models.ts`: installing an images@1 model sends its two qualifying prompts to the model's
  endpoint, so the fixture holds two calls before any play.

## The dispute and this reading

The first draft starts its 2 s hold once the fixture holds any call. The two qualifying calls are there from the
install on, so that wait returns at once and the hold can begin before the play reaches its ask at step 30: a play that
stops only once its ask is pending can still count enough steps in the window.

Here the hold starts only once the play's own ask has reached the model: a call at the fixture whose prompt is the
first draft's template, `A paper boat on wave {n} at dusk.`, filled with its ask's value 5480, as `live.play` fills it
(#1447's suites read a call's prompt the same way). No qualifying prompt can be that text. From then on the fixture
holds the answer (the first draft's `playInApp` holds every answer after the install until the test releases it), so
the whole window lies while the answer is pending.

## The tests (`ac1-no-wait.test.ts`)

| Test | What a wrong program does |
| --- | --- |
| `#5480.1fe10cc1 once the app play's own ask of step 30 has reached the model, the play runs on at least a quarter of 60 steps a second over the 2 s the model holds its answer` | A play that stops while its ask is pending runs under 30 steps in the window: `... a step waited on the model`. |
| `#5480.1fe10cc1 the planted live-app-ask-waits, whose app play moves no further while an answer is pending, fails it with a step waiting on the model` | Passes only when the judge's failure ends `a step waited on the model`. |

The judge is the first draft's world and surfaces: `playInApp` (the document shown with `deep show`, your click and Play
through `canvas.user`) and `live.run {panel}` read twice across the 2 s hold; fewer than a quarter of 60 steps a second
between the two readings is a step waiting on the model, the first draft's bar. A play whose own ask doesn't reach the
model within 60 s, or a `live.run` without `status: "done"` and a numeric `steps`, fails with another failure, never
that one. A hub that doesn't start with the plant fails the twin, never passes it.

`twins.json` maps `#5480.1fe10cc1` to `live-app-ask-waits` (`DEEP_HUB_PLANT`).

## How to run

```sh
npm ci --ignore-scripts
scripts/lease npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-show --bin deep-logic
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -p deep-hook
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5480-redraft-b \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Both cargo builds go to the checkout's own `target/` (no `CARGO_TARGET_DIR`), as the first draft's README says.
`lane.json` runs the folder alone: timing.

## Known limits

- The play's own ask is told apart by its exact prompt. A hub that sends the model another text for that ask fails the
  test at the 60 s wait rather than passing it.
- The base run (`BASE-FAILURE.txt`) had no deep-hook: its build got no grant, twice. So test 1 failed at the hub's
  start, before `deep show`, and the base's refusal of the live piece is unproven by this folder's run. The twin
  failed as the base must make it fail: the hub lists no `live-app-ask-waits`.
