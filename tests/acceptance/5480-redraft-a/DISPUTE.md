# Dispute: the first draft's hold starts before the play has asked

These redrafts exist because of this dispute. The first draft is `tests/acceptance/5480/`, written at `74c91e49ce`. This
file belongs to the work, not the blind job: the job wrote the other files in this folder and never saw this one.
`5480-redraft-b/` is the second blind redraft of the same check.

## What fails

The first draft's `ac1-slot-switch.test.ts` judges AC1's "with no step waiting on the model" like this. It waits for
`a.l.fixture.until((c) => c.length > 0)`, takes a `live.run {panel}` reading, holds 2 s, takes a second reading, and
asks for at least a quarter of 60 steps a second between the two.

At the base, installing an images@1 model sends its two qualifying prompts to the model's endpoint
(`packages/extension-host/src/models.ts`, `QUALIFYING`). So #1446's loopback fixture already holds two calls before any
play, the wait returns at once, and the hold starts at the play's first steps. The play's own ask comes later, at step 30.

A play that stops only once its ask is pending still runs past the bar inside the window. On the work, under the plant
`live-app-ask-waits`, a probe read:

```
first run {"status":"done","steps":5,"asks":[],"pending":[]}
second run steps 40 held ms 2026 ran 35
```

The play reached its ask, stopped at step 35 and stayed there through the rest of the hold. Without the plant, the same
window runs 85 to 130 steps. The judge counts 35, which clears its bar of 30, so the twin
`AC1 #5480.1fe10cc1 the planted live-app-ask-waits … fails it with a step waiting on the model` can't pass on any
program that asks at step 30. On the work and on the merged head, it is the first draft's only failure (4 of 5 pass).

## How the redrafts were made

Two blind jobs each redrafted that half of AC1: a test that the app's play runs on while the model holds the answer to
the play's own ask, and the twin `live-app-ask-waits`. Each job saw the issue, the design, the base commit and the first
draft, plus the fact above as a fact of the base. Neither saw the implementation.

Both judges start the 2 s hold only once a call with the play's own prompt, `A paper boat on wave 5480 at dusk.`, has
reached the model.

## Results

- **At their bases:** both fail.
  - Redraft a fails on `deep show`'s refusal of logic@1's `live` and `images`.
  - Redraft b fails at hub start: its worktree's deep-hook build got no grant.
- **On the work** (merged head `41b4bb55fd`, one run each): redraft a passes 2 of 2 and redraft b passes 2 of 2.

Under the design's Dogfooding rule, two blind redrafts that pass on the work decide against the test.
`known-failures/acceptance-5480.json` retires the first draft's twin test. The first draft's other four tests keep
running.
