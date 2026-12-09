# #4236's budget criterion, blind draft `ac6b`

Written blind at base `9e044608854e` for `#4236.776c991d`: "Budgets, on the reference Mac in the local preflight: the
reading at step 0 of the 800-body world of the step budget (#2011) takes under 5 ms, and the audit's time for a 10 s lab
is within 2% of the merge base's (both figures are drafted, with no run behind them)". Nothing of #4236's implementation
was read.

## What was read

`AGENTS.md`; issue #4236's body; `node scripts/design-section.mjs --issue 4236` (the physics module, check input loop
kinds, geometry audit: scenes) and the design's "Speed claims name their baseline" bullet; `scripts/benchmark.mjs`
(`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`); `../2011/ac2-step-budget.test.ts`;
`../1921/ac6-budget-and-uploads.test.ts` and `../1921/helpers.ts` (`dropScene`, `oneByOneTwin`);
`docs/evidence/2317/README.md` (the step budget's check run on #1921's 800-body drop); `../1018-audit-budgets/`;
`../4291-redraft2-merge-base/` and `docs/evidence/4291/README.md` (the like budget of #4291, followed here);
`../191/helpers.ts` (`prebuild`, `physicsBin`, `mergeBasePhysics`, `REPO`, `TIMEOUT`, `show`).

## The world

"The 800-body world of the step budget (#2011)" is read as #1921's 800-body drop, the world `scripts/physics-budget.mjs`
(#2011's check) is run on in `../1921/ac6-budget-and-uploads.test.ts` and `docs/evidence/2317`: 400 boxes and 400 balls
over a static plane. It is taken as a plain `physics.world@1` document, `oneByOneTwin()` from `../1921/helpers.ts`, so
`deep-physics`'s `audit` call takes it on both sides. The 10 s lab is the same world audited over 1,200 steps at 120 Hz.

## Tests (`budgets.test.ts`)

| Test | What it is for |
| --- | --- |
| `#4236.776c991d the reading at step 0 of the 800-body world takes under 5 ms …` | Fifty `audit` calls with `steps: 0` in one process, on this checkout's release `deep-physics` and the merge base's. Each run: base then this build; this build's wall time over the base's, per call, floored at 0. The reading's own time is what the step-0 audit adds. |
| `#4236.776c991d the audit of a 10 s lab … takes within 2% of the merge base's` | One 1,200-step `audit` call on each side. Each run: this build's wall time over the base's, against 1.02. |

Both: one warm-up, then five runs, each with the one-minute load at its start and end and `idleSince(idleMark())` over
it, judged by `judgeLimit` with `fingerprint()`. FAIL fails. INCONCLUSIVE or BLOCKED throws `INCONCLUSIVE: …`, never
passes: off the reference Macs, on battery, Low Power Mode, thermal state not nominal, or a run with under one core idle.
Every run checks the runner exits 0 with one `physics.audit` reply per call. The merge base is read at run time as
`git merge-base HEAD origin/main` (BLOCKED when there is none) and built in its own checkout and `CARGO_TARGET_DIR` by
`mergeBasePhysics`; at this draft's base it is `9e044608854e` itself.

## Wrong programs

No planted twin: a timing budget's wrong program is a slow one. A step-0 reading that walks every pair of the 800 bodies'
shape uses by brute force with a contact query each, rather than the `query()` overlap's broad phase, would add well over
5 ms a call; an audit that reads overlaps again at every step adds to the lab's time past 2%.

## Running

On a fit reference Mac with `origin/main` fetched: `node scripts/throttle.mjs test --wait <min> -- node
node_modules/vitest/vitest.mjs run --root tests/acceptance/4236-redraft-ac6b --no-file-parallelism`. It runs alone
(`lane.json`). Nothing was run for this draft; only the type check was.
