# Dispute: four first-draft tests of #286 that no program can pass

This file belongs to the work, not the blind jobs.

## What the redraft jobs were told

The design's swap rule (Dogfooding) gives a redraft job the first job's inputs and the criterion, never the work, the diff or the dispute. The briefs for all six redrafts here stated the dispute below, as facts of the design and the base. They named the planted twins and said nothing else of the work. So the rule's "two that pass decide against the test with no ask" doesn't apply. `scripts/known-failures.json` lists the four tests as proposed for retirement, and the owner's merge of #286's PR decides.

## AC2: a frame of 6 passes counted as 8

`tests/acceptance/286/preskin/ac2-once-per-time.test.ts`: the twin `vertex_steps_per_pass` must count 80,000 vertices over 8 passes. The base draws that frame's item in 6: `color` writes the object IDs in its own pass, and the prepass draws the item only with ambient occlusion on. The twin counts 60,000 over 6.

## AC3 and AC9: a pose read after its clip ended

`tests/acceptance/286/eyelid/ac3-forearm-disc.test.ts` and `ac9-taste.test.ts` key the elbow's bend at 0, 1 and 2 s and read 90° at t = 2 s. A placement is active on [start, start + span), with `repeat` 1 and `extend` none by default, so at 2 s the arm stands at rest. The picture at 2 s is the picture at 0 s byte for byte.

## AC6: a walker with no operator, and a NaN the check refuses

`tests/acceptance/286/preskin/ac6-normal-invalid.test.ts`: `withOperators` gives a material only to items the document already has, so the added `walker_nan` has none, and its normals never turn. Given one, its `composed` graph bitcasts a constant NaN, which the values stage refuses with `operator.value`.

## Corrections to the redrafts after they first ran

The jobs that wrote them made each one, from base output alone. No criterion, tolerance or twin changed; one test title did, in `286-redraft2-ac6`, because the surface it reads did.

- `286-redraft2-ac3`: the lid and disc graphs declare their inputs' ranges, and the lid's `normalize` is gone. The base's values stage refuses both graphs without that.
- `286-redraft-ac6`: the physics document is presented by `deep_show` before it bakes, and an operator item no longer repeats its kind in `params`, a field no version defines.
- `286-redraft2-ac6`: whether the check admits the NaN operator is read from `check_operator`, not from a drawn frame.
