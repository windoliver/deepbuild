# Dispute: three first-draft tests of #527 that no program can pass

This file belongs to the work, not the blind jobs. The redraft jobs wrote the other files of their folders and never saw this one.

## AC4: two fixture checks the first draft's own fixture fails

The disputed tests are in `tests/acceptance/527/placements/ac4-walk-then-stop.test.ts` (`#527.cb360e42`). Both stop in their own fixture checks, before they ask the program anything.

"keep the item's arc length within 1 mm of the clips' summed root travel at 500 sampled times and bring it to rest within 1 cm of the curve's end" checks that the walk and the stop travel 6 m in all to 9 decimal places (`toBeCloseTo(6, 9)`, so within 5e-10 m). It computes that travel from the glTF file's keys, and glTF stores them as float32, so the sum reads 5.9999999985 m:

```
AssertionError: the fixture: the walk and the stop travel 6 m in all: expected 5.9999999985 to be close to 6, received difference is 1.5000001241105565e-9, but expected 5e-10
```

The criterion asks for 1 mm and 1 cm; the fixture asks its own file for 0.5 nm.

"animation.contacts at 5 cm/s passes the walk and the stop across the handoff, while the same stop at a constant speed of 1.4 m/s fails it naming the planted foot foot_r" checks that its own reference, run at 1.4 m/s, first slides `foot_r` after the handoff. Its reference slides `foot_l` first:

```
AssertionError: the fixture: at a constant 1.4 m/s the stop first slides foot_r, planted at the handoff: expected 'foot_l' to be 'foot_r' // Object.is equality
```

The criterion says only "naming the planted foot".

A copy of the file with just those two checks taken out passes on the work, 2 of 2. The program's own answers meet every number the criterion names, and the constant stop's row is FAIL with an `animation.contacts` issue naming `foot_r`.

## AC6: a clip whose span ends at the time the test reads

The disputed test is in `tests/acceptance/527/skeleton/ac6-skeleton-arm.test.ts`: "in skeleton mode at 1 s the two-bone arm's wrist joint reads (0.30, 0.25, 0) m within 1e-6 and is drawn there, and the planted skeleton_draws_bind_pose reads (0.55, 0, 0) m and fails naming the joint" (`#527.d62eae45`).

Its `bend` clip keys the elbow at 0° at 0 s and 90° at 1 s, and ends there. A `from_asset` clip's span is its animation's duration, so the placement spans [0 s, 1 s). The design makes that span half-open ("Active on [start, start + span)"), and #527's own AC14 proves it ("at 1 s and one flick after it reads 90°" from the placement that starts at 1 s, while the one that ends there gives way; `tests/acceptance/527/placements/ac14-half-open-span.test.ts` passes on the work). At exactly 1 s no placement plays, so the arm stands in its bind pose:

```
arm#wrist: in skeleton mode at 1 s the joint reads (0.55, 0, 0), not (0.3, 0.25, 0) m within 0.000001
```

A copy of the suite whose clip holds 90° to 2 s passes on the work, 2 of 2, and the evidence run's skeleton shots at 0 s, 0.5 s and 1 s show the elbow at 0°, 45° and 90°.

## The redrafts

Two blind jobs redrafted criteria 4 and 6 from the issue, the design and the base, given the two base facts the dispute turns on (glTF keys are float32; a placement is active on [start, start + span)). They never saw the work, the diff, the first draft or this dispute:

- `tests/acceptance/527-redraft-a/`
- `tests/acceptance/527-redraft-b/`

Both pass on the work, 4 of 4 each, on the Mac17,10 on 2026-12-18. Both compute the root travel from the file's float32 keys at the criterion's tolerances, and both key the elbow to 90° by 1 s and hold it to 2 s.

Neither redraft has run at the base. Each job's 60-minute wait got no test grant (each folder's `BASE-FAILURE.txt`), and the work's own base run of both, in redraft a's tree at 2f549b7ecb, was stopped by PID after nearly four hours of building `deep-show` on a loaded machine, past the hour a test may take: that run is INCONCLUSIVE. Each redraft still fails on a wrong program inside its passing run: under `planted: skeleton_draws_bind_pose` the wrist reads (0.55, 0, 0) m and the check fails naming `arm#wrist`, and the stop given a constant 1.4 m/s reads FAIL with an `animation.contacts` issue naming `foot_r` (redraft a also runs its arc-length judge on that twin and sees it fail).

Two passing redrafts decide against the first draft's tests (design: Dogfooding). So `scripts/known-failures.json` lists the three tests as retired. The rest of both files still holds their criteria.
