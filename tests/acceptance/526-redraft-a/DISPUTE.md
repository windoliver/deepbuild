# Dispute: two first-draft tests of #526 that no program can pass

This file belongs to the work, not the blind jobs. The redraft jobs wrote the other files of their folders and never saw this one.

## AC11: rows compared with their wall-clock time

The disputed test is in `tests/acceptance/526/gpu/ac11-preskin.test.ts`: "the item's bounds at 20 times and its animation.loop and animation.contacts rows read byte for byte what they read under the planted vertex-stage twin" (`#526.338d5225`).

It compares each report row as whole JSON, `timing` included. Every report check row carries `timing: {check_ms}`, the wall-clock milliseconds the check took, and has since before #526 (`crates/deep-show/src/verdict.rs`, `add_timing`). So two runs of one program differ there.

On the work the rows are equal once `timing` is set aside (`animation.loop` PASS with 0° and 0 m, `animation.contacts` PASS with 300 frames and 0 slides, on both sides), and the bounds at 20 times are equal byte for byte.

## AC12: a twin the fixture can't tell apart on the joint it names

The disputed test is in `tests/acceptance/526/evaluation/ac12-unkeyed-joints.test.ts`: "planted channels_by_position maps the channel to the joint at its node index's list position and fails, naming the joint" (`#526.d5f99fad`). It requires failures naming both `bone second` and `bone third`.

The fixture's skin lists its joints as `[first, third, second]`, and its clip keys `third` (node 2) with a rotation about z. Under the twin, node 2 read as list position 2 is `second`, so `second` takes the rotation and fails at every sampled time.

`third` then keeps its rest rotation, but its offset is `(0, 0, 0.5)`, along z. A rotation about z leaves that offset where it is, so `third`'s world under the twin, `T1 T2 R T3`, equals the reference's `T1 T2 T3 R`. No twin that does what the criterion says can fail naming `third`.

## The redrafts

Two blind jobs redrafted criteria 11 and 12 from the issue, the design and the base with the first draft. They never saw the work, the diff or this dispute:

- `tests/acceptance/526-redraft-a/`
- `tests/acceptance/526-redraft-b/`

Each fails at the base for the criteria's reason: the base refuses a clip read from a mesh asset (`bad_time`, `clips/<id>/span`). Each folder's `BASE-FAILURE.txt` holds its run, and `TWINS-REFERENCE.txt` holds each twin's failure, computed in f64 on that folder's fixtures.

Both pass on the work: redraft a 7 of 7 and redraft b 3 of 3, on the Mac17,10 on 2026-12-16. Both set `timing` aside, and both key a rotation under which the twin moves the keyed joint too.

Two passing redrafts decide against the first draft's tests (design: Dogfooding). So `scripts/known-failures.json` lists both tests as retired. The rest of both files still holds their criteria.
