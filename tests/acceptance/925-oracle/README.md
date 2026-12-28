# Acceptance tests for #925, Oracle lane: an upstream engine's A* least-cost tests run against nav.lib@1's path

Written first, blind, from issue #925, its Oracle page (as handed to this job), the #925 suite's surface
(`../925/README.md`, written by the same job) and base commit `d80cb4477`, by a job that never saw an implementation;
none existed. #136's rule applies: a linked test counts only when run against our output, so the upstream values are
asserted against what `deep-logic` bakes with navlib's reference library through `nav.lib@1`. The implementing agent
doesn't edit these files (AGENTS.md, Proof).

Scope: criterion 1, the one the page links an upstream test to. The rest of criterion 1 and criteria 2 to 9 stay with
`../925/`.

## Source

| Criterion | Upstream, pinned | Lines | Use |
|---|---|---|---|
| 1 | an upstream engine's A* tests at commit `ed1daf0bf001b61586d9930840f2f1394092c079`, `tests/core/math/test_astar.cpp` | 38-85 | port |

Ported as data from the page's description of the two cases, ABC path and ABCX path: an edge A→C costing 1000
against 100 for the others, requiring the route A→B→C, and X→A→B→C from X. The vendored file itself wasn't read; no
upstream code is copied.

## The port

A hand-written nav.graph@1 (`../925/graphs.ts`'s `writeGraph`) of four nodes on 1 m cells, A (1, 0), B (2, 1), C (3, 0)
and X (0, 0), indices 0 to 3, with links both ways A–B 100, B–C 100, A–C 1000 and X–A 100, so the straight line, a few
metres, stays under every cost. `../925/`'s pairs program calls `path` from A's centre to C's and from X's to C's
with no budget; the route must be nodes [0, 1, 2] at cost 200 and [3, 0, 1, 2] at cost 300.

## Run

```sh
npm ci
export PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 DEEP_LEASE_WAIT=120 node scripts/throttle.mjs build --wait 120 -- \
  sh scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/925-oracle --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/925-oracle/tsconfig.json
```

It builds what `../925/` builds (`deep-logic`, #416's assembler). Nothing depends on time, load, Docker or Chrome.
Without a runner the lane is BLOCKED, never PASS. It fails on the base at its own assertion (`BASE-FAILURE.txt`).
