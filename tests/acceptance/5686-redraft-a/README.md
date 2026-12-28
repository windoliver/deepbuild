# Acceptance test for #5686, redraft a: the bound still in a look deep-show takes (criterion 2)

Written blind, from issue #5686, the design and base commit `b140150ddc` with the first draft on top, by the job that
wrote the first draft and never saw an implementation. `DISPUTE.md` says why the first draft's `still.test.ts` can't
pass. The first draft's `view3d.test.ts` (criteria 1, 3 and 4) isn't disputed and stays as it is. The implementing agent
doesn't edit these files (AGENTS.md, Proof).

Read at the base: `docs/canvas-primitives.md` (Look `look@1`, the status-color rule, render-back);
`crates/deep-canvas-marks/src/look.rs`, `look/pairs.rs` and `looks/clean.json`; `crates/deep-show/src/scene3d/look.rs`
and `hub.rs`.

## Run it

```sh
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5686-redraft-a --testTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5686-redraft-a/tsconfig.json
```

It builds `deep-show` and imports the first draft's, #464's and #3968's helpers.

## What it asserts

| Criterion | Test | What it asserts |
|---|---|---|
| AC2 `#5686.c719700d` | `still.test.ts` | three bound documents in one run. Under the LUT that moves `sand`, the lamp's role, onto `running`, and under the grade that does: `status_distance` in a `code` of the reply, and no still. Under the LUT that keeps every role clear: a still |

It reads `BLOCKED:`, never a pass, when the clear look gives no still or answers `status_distance`, or when a LUT doesn't
do what its case needs. The three looks differ in their LUT or grade alone, so a clear look that draws shows that the
palette, the status map and the binding are accepted, and that a refusal of the other two comes from what moves the
role.

## The fixture

The LUTs are run first through #3968's f64 tetrahedral reference at each role, against the shipped status map. The clear
one leaves every role more than 0.12 from every status color (`slate` is the nearest, 0.148 from `stale`). The moving one
puts `sand` within 0.05 of `running` and leaves the rest clear.

As in the first draft, the code counts anywhere in the reply, and the role and state aren't asked of `deep-show`: the
issue asks them of `view3d`.
