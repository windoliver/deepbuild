# Dispute: #5993's first-draft AC1 asks the car for exactly 1,000 kg

The disputed test is the first of `tests/acceptance/5993/ac1-one-hit.test.ts` (`#5993.02cafc78`). Its last expectation, "the car weighs 1,000 kg at every state", compares each value of the `mass` output with `=== 1000`.

## What is wrong

No program can pass it. The runner holds a body's mass as the inverse, in 32 bits, and its `mass` output reads that back. At the base, the fixture car written as 1,000 kg reads 999.9999389648438 kg at all 481 states of the test's own run, with no `dents` field at all. The number is off before anything is dented, so the expectation says nothing about dents.

The criterion doesn't ask for it either. It says the body's "shapes, mass and wheel rays read the same before and after".

The blind job that wrote the first draft checked this itself, on the copy of `deep-physics` named in the README, before it accepted the dispute. It wrote this folder from the criterion and has seen no implementation.

## What replaces it

- The mass at every state equals the mass at the start, to the last bit. That is the criterion's "the same before and after".
- The mass at the start is the fixture's 1,000 kg within 0.001 kg, one part in a million, which leaves room for 32-bit rounding (0.00006 kg here) and for nothing else.
- The mass at every state still equals that of the same car with no `dents`, as in the first draft.

Every other expectation of the test is kept as it was. The file's other two tests, the hit at 2.5 m/s and the twin `dent_world_down`, aren't disputed and stand in `tests/acceptance/5993/`. Nothing there was edited.
