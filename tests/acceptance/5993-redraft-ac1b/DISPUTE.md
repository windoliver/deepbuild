# Dispute: #5993's first criterion compares a 32-bit mass with exactly 1000

The disputed test is the first of `tests/acceptance/5993/ac1-one-hit.test.ts` (`#5993.02cafc78`). It ends by asking that every value of the `mass` output is `=== 1000`. The claim was that no program can pass that, since the base reads 999.9999389648438 kg.

## The claim, checked

It holds. A built copy of the base's debug `deep-physics` baked the first draft's own car with no `dents` field: 10 m/s into the wall, launched again at step 240, 480 steps. The `mass` output is 999.9999389648438 at all 481 states, before and after both hits.

- The reading is Rapier's `RigidBody::mass()`, which is 1 ÷ the inverse mass, both 32-bit. The 32-bit number nearest to 1/1000 reads back as 999.9999389648438 and the one below it as 1000.0000610351562. None reads back as 1000.
- So only a program that changes how the base reads every body's mass could pass. The criterion doesn't ask for that. It asks that the mass "read the same before and after".

## The redraft

Everything else the first test expects stays. In place of `=== 1000`:

- every state's mass is exactly the first state's, which comes before any hit;
- the first state's mass is within 1 g of the fixture car's 1,000 kg. A step of a 32-bit number there is 0.06 g.

The mass of the car with `dents` must still equal, to the last bit, that of the car without at every state, as in the first draft.

The other two tests of the first draft's file don't read the mass and aren't disputed.
