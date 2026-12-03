# Dispute: the first draft's hash of the table includes the bits of a NaN

This redraft exists because of this dispute. The first draft is the first test of
`tests/acceptance/1997/ac3-arch-lint.test.mjs`. This file is the work's, not the blind job's: the job wrote the other
files of this folder and never saw this one.

`#1997.8a4b28f2`: "The table's results hash the same on arm64, x86_64 and wasm32." The first draft hashes the table
probe's whole JSON line, which holds the planted twins' rows beside the table's. On the work:

```
the table on x86_64 hashes 4752ee723fd7182507d1a21bf4a9c951e9b7ba5f2ef3b12cee88141b859f12f4, on arm64 744f4fdc57b3d634d56a47611b7cd865e18e28b27cc8918e6f5d17ee73d50fd5
```

The two lines differ in three values only, all in `planted[0]`, the planted normalize that divides the zero vector by
its zero length:

```
/planted[0]/out[0] 7ff8000000000000 (arm64) fff8000000000000 (x86_64)
/planted[0]/out[1] 7ff8000000000000 (arm64) fff8000000000000 (x86_64)
/planted[0]/out[2] 7ff8000000000000 (arm64) fff8000000000000 (x86_64)
```

0/0 is NaN on both; IEEE 754 leaves its sign to the hardware, and x86's default NaN has the sign bit set. Every row of
the table itself (the decodes, normalizes and slerps) and every other planted row is bit for bit the same on arm64 and
x86_64, and the wasm32 line equals arm64's in every value. The planted row is what the twin is for: it fails its own
test as the criterion asks. It is not one of the table's results.
