# #4777's acceptance tests: the 10 s lab's audit, slowed since 64dbbd524

Written blind at base `a7d2b6384` (origin/main, "Merge pull request #4839 …").

## What was read

AGENTS.md; issue #4777 and its one comment; `node scripts/design-section.mjs --issue 4777` (no section linked) and the
design's "Speed claims name their baseline" bullet in `docs/technical-design.md`; `../4291-redraft2-merge-base/`
(README, `ac6-budgets.test.ts`, `lane.json`, `BASE-RUN.txt`); `../4291/helpers.ts`; the build helpers of
`../191/helpers.ts` (`prebuild`, `physicsBin`, `mergeBasePhysics`, `REPO`, `TIMEOUT`); `scripts/benchmark.mjs`'s
`judgeLimit` and its reference Macs; `git log --first-parent 64dbbd524..4746e2084`. No implementation of #4777 was read
and no other branch was looked at.

## The surface

The release `deep-physics` (`cargo build --release -p deep-physics-rapier --bin deep-physics`), one JSON line in, one
reply out. The lab is #4291's criterion-6 world, copied into `helpers.ts` as `labWorld()` from
`../4291-redraft2-merge-base/ac6-budgets.test.ts`: 400 pairs of 1 kg bars, 800 bodies and 400 joints (hinges and
sliders inside their limits), gravity over a static floor, audited for 1,200 steps at 120 Hz. A reading is one warm-up
and five runs, each the wall time of one side's audit over the other's, `idleMark()` before and `idleSince(mark)` after
each run, judged by `judgeLimit` against 1.02, the issue's "within 2%". Each commit other than this checkout is built by
`mergeBasePhysics`: `git archive` of that commit into `target/acceptance-191-base/<sha12>/`, with its own
`CARGO_TARGET_DIR` there.

## Criterion → test

| Criterion | Test | Passes when |
|---|---|---|
| `#4777.3b79559d` The commit that slowed the lab is named, from a reading of the lab's audit on each side of it. | `ac1-slowing-commit.test.ts` | Main's first-parent merges from `64dbbd524` to `4746e2084` (27 at the base) are bisected by the lab's audit over `64dbbd524`'s. `4746e2084`'s five-run median must be past 1.02. A probe is past the slowdown when its median is above the geometric middle of `4746e2084`'s (the square root of its median: 1.2494 in the base run, whose median for `4746e2084` was 1.5610 at a load of 132 to 143). The first merge past is named, and its first parent must be the last merge read before the middle, or `64dbbd524` itself. The named merge's lab over its first parent's is the judged reading, and it must read FAIL against 1.02. The test prints `the commit that slowed the lab: <sha> (<subject>)` and every reading. |
| `#4777.235d5f09` Either the audit of the 10 s lab runs within 2% of 64dbbd524's again, or the cost is kept by an owner's decision recorded in an ADR, naming what it buys. | `ac2-lab-within-2-percent.test.ts` | This checkout's lab over `64dbbd524`'s reads PASS against 1.02. |

Outcomes: FAIL fails; INCONCLUSIVE or BLOCKED throws with its reason and never passes.

### Calls made here

- **Criterion 1 is a fact of main's history, so the test reads it itself.** A PR's sentence naming a commit is an
  agent's word (invariant 1); what makes it true is a reading on each side, and the test takes those readings and names
  the commit. It does not read the PR, which doesn't exist when this is written and run. The PR's named commit is judged
  against the commit this test prints: the same commit, or the criterion isn't met. The test passes at any commit whose
  history holds the slowdown, the base included; that is the criterion, not a gap.
- **The bisect walks main's merges, first parents only,** since each is what main was between `64dbbd524` and
  `4746e2084`.
- **Probes are placed, not judged.** The judged reading is the named merge's own step over its first parent, which
  `judgeLimit` must decide FAIL. A probe only places a merge before or past the middle of the slowdown, by the median of
  its five runs, whatever the judge says of its spread or the machine's state. Two earlier drafts judged each probe, and
  both stopped at the base (`BASE-RUN.txt`). The first took a decided PASS or FAIL at 1.02, and threw INCONCLUSIVE at
  `d857e52e4` (#4750), which costs about 2% of its own (runs 1.0121 to 1.0321). The second counted a probe as past only
  on a FAIL. It placed `b7945c497` (runs 1.3726 to 1.8546, an INCONCLUSIVE on their 47% spread) as before the slowdown,
  then threw on thermal state "fair".
- **One step, the middle.** If the slowdown came in several steps, the test names the merge that carries the lab past
  the middle, and that merge's own step must still read past 2%. A slowdown spread thin over many merges names none,
  and the test fails.
- **The ADR branch of criterion 2 has no test.** Whether an ADR records an owner's decision is the owner's call, and an
  agent can write an ADR file (invariant 3: agents can't change decisions). So the only check is the timing: if the PR
  keeps the cost by an ADR, `ac2` stays FAIL and the owner decides the criterion on the ADR.
- **The baseline is the issue's commit, not the merge base.** The design's bullet makes the merge base the default; the
  criterion names `64dbbd524`, so both files read that commit.

## Planted twins

- Criterion 2: the base itself, `a7d2b6384`, is the wrong program the issue describes (about 1.36× `64dbbd524`). `ac2`
  must FAIL there; `BASE-RUN.txt` records the run.
- Criterion 1: naming any merge but the one the readings show. A merge before it sits before the middle and a merge
  after it has a first parent past it, both from the bisect's own readings, printed in the run. `d857e52e4`, the
  issue's first physics suspect, is one: it read 1.0121 to 1.0321 over `64dbbd524` with the machine quiet, before the middle. The two
  earlier probe rules above are wrong programs of the test itself; each failed to name a merge at the base.

## How to run

With cargo first on PATH (`~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin`), under a timed grant:

```
PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH NO_COLOR=1 node scripts/throttle.mjs timed --wait 120 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/4777 --no-file-parallelism --testTimeout=1200000
node node_modules/typescript/bin/tsc -p tests/acceptance/4777/tsconfig.json
```

`ac1` builds up to about eight trees (the bisect's probes, `64dbbd524` and the named merge's first parent), each its
own release build. `../4291/helpers.ts` must be present (it is on main).

## The base run

In `BASE-RUN.txt`. In the final draft's run, `ac1` named `98d8c9d0e` (#4732): its step over its first parent
`b4337603b` read 1.3379 to 1.3775 on all five runs, judged INCONCLUSIVE only because the thermal state was "fair".
`ac2` read FAIL at the base in the first run (1.3727 to 1.4137) and INCONCLUSIVE for the thermal state in the last
(1.3666 to 1.4627). Neither file passes at the base.
