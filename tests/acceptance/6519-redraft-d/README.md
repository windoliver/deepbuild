# Acceptance test for #6519 Q6: two entries on one slot (blind redraft d)

Drafted blind from issue #6519 as it read on 2026-12-31, AGENTS.md and the base commit `1b173c8cb6`. The issue links
no design section. Run with `npx vitest run tests/acceptance/6519-redraft-d/`; it builds `deep-show` with cargo.

| ID | Criterion | Test | Wrong program |
|---|---|---|---|
| `#6519.3314d455` | Q6. Two entries at one step on the same slot: the first reads `replaced` and the second applied, never swapped | `one-slot.test.ts` (two: gas 3 then 7, gas 7 then 3) | twin `first-entry-reads-the-last` |

## Surface

`deep-show run`: a scenario presents a scene whose world `yard` holds a floating puck under the uniform force
`push`, whose `strength` the `set` input `throttle` sets from the slider `gas` on each entry. Two `input` calls give
`gas` two values within step 30, the `track` call names the track, and two `deep_query what: input` calls read entry
`{step: 30, seq: 0}` and `{step: 30, seq: 1}`. Per the issue's definition, `seq` is the entry's position within its step
in track order, worked out here from the track's flicks, not read from the track's own `seq` field.

## Expected

The first entry's rows on `push` from `throttle` are all `applied: false` with `not_applied {why: replaced}`; the
second entry's are all `applied: true`. The second order rules out a reader that picks the winner by value.

## Wrong program

`twins/first-entry-reads-the-last`: `entry_at` in `crates/deep-show/src/query/input_read.rs` counts a step's entries
from its last, so `seq: 0` reads the second entry and `seq: 1` the first: the two verdicts are swapped.

## Not proven here

By reading the code at the base, I expect main to pass this plain case (a set the physics replaces in track order).
The issue says main "can swap them" without naming the case, and I found none in which main's read swaps two entries of
distinct values, so the merge base may not fail this test; the twin is its wrong program.
