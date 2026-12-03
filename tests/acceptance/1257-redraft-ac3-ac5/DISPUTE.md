# The dispute behind this redraft

Two tests of the first draft fail on the work for reasons in the tests, not the program.

**`tests/acceptance/1257/ac03-distance-switch.test.ts`, its reduced-motion test (`#1257.fd3e2779`).** It sends the
switch to close at 4.000 s and counts frame 240 as after it, because that frame's `t` is 4.000 s. A frame's `t` is when
it is shown (its vsync), but it takes the inputs current at its latch, 2 ms before its vsync (design: the frame clock's
lead). Frame 240 latches at 3.998 s, before the switch, so it still shows mid. The next frame shows close, in one frame.

```
frame 240 (t = 4.0000 s): under reduced motion the camera is 13.85641 m from its target after the switch, want close's 5.19615 m from the first frame on
```

**`tests/acceptance/1257/ac05-hashes.test.ts` (`#1257.839013b1`).** Its export stops at `film.blank` before any hash is
compared. The fixture's frame is about 98% one grey ground. An export never runs follow code, and the same session
fails the same way on a deep-show built at the base `513165b9d`:

```
('failed', 'export.frames', '[{"check": "film.blank", "code": "film.blank", "severity": "error", "kind": "flat", "first": 0, "last": 35, ...')
```

This folder is a fresh run of the same blind job, with the same inputs (the issue, the design and base `513165b9d`) and
the two criteria, never the work or its diff. On the work it passes 3 of 3. Its runs showed three faults in the work,
all fixed: a viewer press with value `1` was refused rather than following the picked entity; a click picked a driven
entity where the document placed it rather than where it was drawn; and a follow press took no gesture serial, so the
slider's later entries carried other serials than in the session without follow, and the track's hash differed. AC5
also stopped once at `film.blank`, the same flat-frame fault as the first draft, and the job gave its own fixture a
ground that fills the frame. The dispute goes to the owner once, with both drafts and this output.
