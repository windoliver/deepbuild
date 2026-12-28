# Blind redraft of #925's criterion 4: the budgeted path under the item's fuel ceiling

Criterion `#925.fa52b980`: "A `path` call with a budget of 500 nodes on a 10,000-node grid finishes within 20 steps with
the same route as one unbudgeted call, and no step passes the logic item's fuel ceiling; a planted library that ignores
the budget passes the ceiling and fails with `over_budget`, naming the step".

Written blind on main at `ef3f30b63` with the first blind suite (`../925/`, from base `d80cb4477`) on top, by a job that
saw only the issue, the design sections it links and that tree. No implementation, branch, pull request or other
worktree was read. Nothing in `../925/` is edited; this folder replaces one test there.

## What it replaces, and why

It replaces the first test of `../925/ac4-budget.test.ts`, which the implementer disputed. That test asked
`{"call": "budget", ..., "on": ["app", "web"]}` for `verdict: "PASS"`. The base can't give that to any library:
`crates/deep-logic/src/budget.rs` (`budget`, its loop over `on`) adds every host other than `app` to `blocked` with the
ask "logic.budget on web plays the bake in the web player in headless Chrome on the reference Mac; it hasn't run",
unless the planted `budget_web_passes_from_fuel` is set, so with nothing failed the verdict is `BLOCKED`. The same loop
does judge every step's fuel against the item's ceiling on each host in `on` (rule `ceiling`), from the bake's fuel
alone, and the reply's `report.items.<item>` carries the busiest step's `fuel` and the item's `ceiling` for each host.

## How the criterion is proven here

Design (Logic: work across steps): the step ceiling is `{budget class → {app: fuel, web: fuel}}`, and "logic.budget
fails a step past it on each host it names". So "no step passes the logic item's fuel ceiling" is logic.budget with
`on: [app, web]` and no failure, read from the bake's fuel on both hosts. The busiest step's fuel is also shown to be
measured (above 0) and at or under both ceilings, so an empty failure list can't come from an unmeasured item. What the
base hasn't run is the web player's timed run, which isn't the criterion's fuel ceiling: the test expects
logic.budget's verdict to stay `BLOCKED` for `web` alone, never `PASS` (invariant 2). The rest of the first draft's
intent is kept: the search ends by step 19 with the unbudgeted call's node list and cost.

Its planted twin: `nav_ignores_budget`, linked by its own name in the same item with the same budget, is put through the
same logic.budget call and must fail it with a `ceiling` failure naming the item and a step, as the criterion says the
planted library "passes the ceiling". The first draft's second test (the `over_budget` claim refusal) stays in
`../925/` unchanged.

## Surface

Everything is `../925/`'s (its README: The surface): `navlib()`, `plantedLink`, `bakeOne`, `pairsItem`, `pairsPiece`,
`foundAt`, the open grid of `graphs.ts`, and #190's `onHost`. Nothing new is invented here beyond reading
logic.budget's base reply (`ok`, `kind`, `verdict`, `failures`, `blocked`, `report.items`).

## Run it

```sh
npm ci                                                      # once, in a fresh worktree
export PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 DEEP_LEASE_WAIT=120 node scripts/throttle.mjs build --wait 120 -- \
  sh scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/925-redraft-ac4 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/925-redraft-ac4/tsconfig.json
```

`BASE-FAILURE.txt` holds the base run: both tests fail at `navlib()`'s first assertion, since no first-party pack
declares `nav.lib@1` at the base.
