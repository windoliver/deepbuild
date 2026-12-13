# Dispute: #3979 criterion 2, the first draft's records after a trap

This redraft exists because of this dispute. The first draft is `tests/acceptance/3979/ac2-trap-past-max.test.ts`, from
the blind suite's commit `6a6e7ea52` (written blind on base `ec3024330e`).

**What fails.** The first draft runs `deep-show run`'s `logic` call for 30 steps over two items that call
`physics.query_sync@1` one time past their `max_per_step` at step 20, and requires a record for every step 0 to 29
(`showSteps(ran, 30)`). #548's README defines that call for every item ("`logic`'s `track` and `trap`"): "When an item
traps, the replay stops there: `steps` holds the records of steps 0 through the trap's step and none after", and its ac4
test holds the call to it. The same conflict sent #213's criterion 3 to `tests/acceptance/213-redraft-ac3/`. With the
work, the call stops at step 20 as #548 requires, so the first draft reads 21 records where it wants 30, before it
reaches the trap or the arrays:

```
AssertionError: the flooders: steps 0 … 29: expected [ Array(21) ] to deeply equal [ Array(30) ]
```

Both can't hold for one call over one trapping item; #548's is on main.

**How the redraft was made.** One job, given only the issue, the design and commit `6a6e7ea52` (the base with the first
suite), and the base fact that the replay stops at a trap, never the work or the diff, wrote this folder from criterion 2
alone. It reads the trap and each step's arrays through deep_query's logic read (#548), which bakes past the trap.

**What runs.** `scripts/lanes-lists.mjs` runs this folder alone (its `lane.json`) and keeps the first draft's file by
hand. No test was edited.
