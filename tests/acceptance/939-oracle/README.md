# Acceptance tests for #939, Oracle lane: rapier's one-way platform test, pinned by commit, run against our output

Written first, blind, from issue #939, its Oracle page (one upstream test, for criterion 2), the upstream file that
page pins (read once from the job's copy of `vendor/rapier-3406750a38/…` to port its setup and numbers; none is read
at run time), the #939 suite's surface (`../939/README.md`, written by the same job) and the base commit `e98333d0d`,
by a job that never saw an implementation; none existed. #136's rule applies: a linked test counts only when run
against our output, so the case runs on a library under physics2d.lib@2 through `deep-logic`, never on the engine.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## Source

| Criterion | Upstream, pinned | File (test ported) | Use | Wrong program it rejects | License |
|---|---|---|---|---|---|
| 2 `#939.ce272605` | rapier `3406750a38286a0d3c7d0f4be2f9d53153e81d90` | `crates/rapier2d/tests/issue_752_oneway_platform_normal.rs` (oneway_platform_with_custom_normal) | port | physics2d.lib@2's planted library whose one-way shape blocks from below | Apache-2.0 |

No upstream code is copied: the setup and the two assertions are re-expressed in the receiving file, which names its
upstream file, commit and license, and each assertion keeps upstream's numbers.

## How the upstream case is read

Upstream: a fixed platform of half extents 2.0 × 0.1 m at the origin that takes contact along +Y only; a ball of
radius 0.25 m at y −3 launched up at 12 m/s under −9.81 m/s²; 300 steps at the engine's default 1 ÷ 60 s; the ball's
centre must have passed y 1.0, and must end between 0.2 and 0.6 m, on the platform's top.

Ours, through `../939`'s `launch` program (one item, `box`, writing `bottom`) linked to `side2d@1` as physics2d.lib@2:
a one-way shape of the same extents, a body of half extents 0.25 m launched at 12 m/s, g = 9.81 m/s², 300 steps at
60 Hz. The two assertions read the body's centre with upstream's numbers.

**Deviations**, each forced by our interface:

- Our world's floor is the line y = 0 and a body is a box. The case is lifted 3.25 m, so the body starts standing on
  the floor where upstream's ball starts in free space, and the ball's radius is the box's half extent. The readings
  are lowered by the same 3.25 m before upstream's numbers are applied.
- Upstream chooses the platform's allowed normal through a hook and tries both collider orders; physics2d.lib@2's
  one-way shapes block along +y only, the case's normal.

What the page calls ours (our 0.5 m box, the landing step, the planted library's 1.30 m) is in `../939/`.

## Run it

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/939-oracle --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/939-oracle/tsconfig.json
```

It needs `deep-logic` and the assembler `../939/wat.ts` builds, and runs anywhere. First it runs upstream's two
assertions on runs it works itself (`../939/rules.ts`): the rule's body passes both, a platform that blocks from below
fails the first, and a platform the body isn't under fails the second.

## The test

`oneway-platform.test.ts` (1), tagged `#939.ce272605`: on `side2d@1` the body passes above the platform and rests on
its top; on the planted library of physics2d.lib@2 that fails its `one_way` fixture, linked by its own name, upstream's
first assertion fails. On the base it fails where it asks `first_party` for physics2d.lib@2 (`BASE-FAILURE.txt`).
