# Acceptance test for #1018: the audits' budgets

Written blind for the last criterion of issue #1018, `#1018.abe22ccf`: "Budgets on the reference Mac in the local
preflight, compared with the merge base: deciding whether a read is audited adds under 50 µs at p95, and at rate 0.05
the slot time audits take in the five-session sample stays under 6% of the slot time carrying saved (a target, to be
measured)". The job that wrote it saw only the issue body, the design sections it links, `AGENTS.md` and base commit
`88f72667d`, which has no audits. The implementing agent doesn't edit these files; a dispute goes to a blind redraft.

## What was read

- `AGENTS.md`, the issue body, the design sections (How runs become one of five verdicts; An agent says it's done;
  Sessions that know about each other), `docs/technical-design.md` (Numbers version 0 has to hold: measured, target,
  estimate)
- `tests/acceptance/1018-redraft-1830/` (`budgets.test.ts`, `README.md`, `tsconfig.json`): the AC6 budget's fit gate
  and judge, followed here
- `tests/acceptance/1018/redraft-ac6/helpers.ts` and `README.md`: the two sides, the merge base built beside this
  checkout, sessions, the record read through `events.read`, `figures`, `resolution`; imported, never copied
- `tests/acceptance/1018/helpers.ts`, `hub.test.ts` (the five-session sample of the issue's first criterion); the
  helpers imported, the sample's files restated in `helpers.ts`
- `tests/acceptance/1018-audits/helpers.ts`, `README.md` (`audit.rate` and `audit.seed` in the hub's `config.json`;
  `withAudit` restated here, not imported), `tests/acceptance/29/h-d.ts`, `tests/acceptance/31/helpers.ts`
- `scripts/benchmark.mjs` (`judgeLimit` with per-run `loads`, `fingerprint`, the reference Macs),
  `packages/hub/src/gate-runner.ts` (the `slot time saved by carrying across sessions` reading),
  `scripts/wait-ratchet.mjs`, `scripts/lanes-lists.mjs`

## Criterion

| Tag | Part | Test in `budgets.test.ts` |
| --- | --- | --- |
| `#1018.abe22ccf` | at rate 0.05 audits take under 6% of the slot time carrying saved in the five-session sample | `… stays under 6% of the slot time carrying saved, measured beside the same sample at rate 1` |
| `#1018.abe22ccf` | deciding whether a read is audited adds under 50 µs at p95, compared with the merge base | `… deciding whether a read is audited adds under 50 µs at p95, compared with the merge base` |

## How to run

On a fit reference Mac (mains, Low Power Mode off, thermal state nominal, one-minute load under the core count), Node 24
first on `PATH`, `origin/main` fetched so the merge base resolves:

```sh
npm ci
npm run build --workspaces
cargo build --locked -p deep-hook
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/1018-audit-budgets --no-file-parallelism --disable-console-intercept
node node_modules/typescript/bin/tsc -p tests/acceptance/1018-audit-budgets/tsconfig.json
```

It runs alone (`lane.json`, timed). The share test takes about 5 to 10 minutes; the decision test builds the merge base
under `target/acceptance-1018-ac6-base/<sha>` on its first run (the AC6 helpers' own place) and takes one to two hours.

## How each part is judged

Both tests first ask `judgeLimit` (`scripts/benchmark.mjs`) about this machine: its `fingerprint()` and the load read
now as each run's start and end. Any reason it gives (off the reference Macs, not on mains, Low Power Mode, thermal
state, the macOS build missing, the load over the core count) skips the test as INCONCLUSIVE before anything is built
or measured. A skip is never a pass.

### Deciding whether a read is audited: 50 µs a read at p95, against the merge base

One read's decision is far below what a claim's verdict time can resolve, so each measured claim makes 100 of them. On
each side (this checkout, and the merge base built from its own source) a world from the AC6 helpers gets 100 drafted
checks (`.deepbuild/checks/read-001.sh` … `read-100.sh`, each a `node --test` of one test that reads `src/cart.ts`) and
one ask whose definition holds all 100. Two sessions in two worktrees of the repo, A and B, then make pairs of claims on
the same new `src/cart.ts`: A's claim runs the 100 checks on a tree no claim had (the test waits until all 100 ended and
A reads PASS); then B's claim reads 100 results carried from A's runs, each read one audit decision. Both sides' hubs
have `{ "audit": { "rate": 1e-9, "seed": 7 } }` in `config.json`: audits on, so every read is decided, and a rate at
which no read is chosen, so no audit run lands inside the time measured. The merge base ignores the key.

A B claim's gate time is the AC6 helpers' `gateTime`: from its stop to its verdict on the hub's own clock, less its own
runs (none). Per run: this side's p95 over 100 B claims less the merge base's, over 100 reads, in µs a read; and the
noise floor, the merge base's own p95 over its even pairs less that over its odd ones, likewise per read. Ten pairs warm
up, then five runs of 100 pairs, the sides taking turns going first; each run's load is read at its start and end.

- `judgeLimit({ limit: 50, runs, fingerprint, loads })` on the five figures (a negative one counted as 0 µs) is the judge.
- FAIL fails, naming the figures, the loads and the machine.
- INCONCLUSIVE or BLOCKED skips as INCONCLUSIVE with its reason.
- PASS passes only when the runs' resolution (the AC6 helpers' `resolution` of the five floors) is at most 50/3 µs a
  read; otherwise it skips as INCONCLUSIVE: the measurement couldn't tell 50 µs.
- Every pair must measure what it says: this side's B claim must PASS with no run of its own (all 100 reads carried,
  none chosen), else the test fails; the merge base's B claim must too, else BLOCKED, since the sides wouldn't compare.

What this reads as "adds": the whole difference a carried read's path makes against the merge base, the decision and
anything audits put on that path, divided over the claim's 100 reads. A p95 of claims over 100 reads is the reading of
"p95" here; a read's own time isn't on any surface the issue names.

### Audits' slot time: under 6% of the slot time carrying saved, at rate 0.05 (a target, to be measured)

The five-session sample is the issue's first criterion's: five sessions in five worktrees cut from one `main` commit
each claim a fix, all at once, whose base run of `.deepbuild/checks/cart-discount.sh` takes 60 s; their own
`src/cart.ts` differ, so only the base runs share a key. It runs on this checkout alone (the merge base has no audits,
so its share is 0 by construction and nothing there is measured). The readings come from the record's
`reading.recorded` events: the sum of `value` over those whose `source` begins `slot time saved by carrying across
sessions`, and over those beginning `slot time audits took` (ms); `audits run` is printed beside them.

- **The control, at `audit.rate: 1`, `audit.seed: 7`.** Every carried read is audited, so the record must hold
  `slot time audits took` above 0 ms. Without it the share at rate 0.05 is missing, not 0%, and the test fails there.
  The sample must also record some slot time saved, else BLOCKED: there is no share to take.
- **The sample, at `audit.rate: 0.05`, `audit.seed: 7`.** The share is audits' slot time over the slot time saved. It
  passes under 6% and fails at or over it, naming the share, the sums and the claims.

**How "a target, to be measured" reads here (this job's judgement).** In the design a number is measured, a target or an
estimate; this one is a target nobody has measured yet. So the test measures it and holds it to the bound the criterion
states, "stays under 6%": a share under 6% passes, one at or over fails, and a share that can't be read (no audit
readings when every read is audited) fails as missing, never passes as 0%. The target isn't a timing on a loaded
machine, so no load or resolution rule softens it. One consequence the owner should know: a read is audited when a hash
of its key and the seed falls under the rate, so all reads of one key are audited or none. In this sample the four
carried reads share the base run's key, so the share is near 0% or near 100%, settled by the hash of that key with seed
7, not by an average. A FAIL here means the seed picks the sample's key, and moving the target or the sample is an
approved proposal's call, not this test's.

## Wrong programs

No plant or twin: a timed budget needs none (brief), and the base itself is one wrong program, a hub with no audit
readings. What must fail:

| Wrong program | Part | Fails at |
| --- | --- | --- |
| No audits, or audits that record no `slot time audits took` (the base) | 6% | the control's `expect`: no audit slot time at rate 1 |
| Audits that ignore the rate and audit every carried read | 6% | the sample's `expect`: the share near 100% |
| A decision that reads files or re-hashes the read set's contents on each read (instead of hashing the key it already has with the seed) | 50 µs | `judgeLimit` FAIL: a file read and hash of a check's read set costs well over 50 µs, so 100 of them add milliseconds a claim |
| A decision that runs an audit regardless of the rate | 50 µs | the pair check: this side's B claim runs checks of its own at rate 1e-9 |

## Expected at the base commit (`88f72667d`, no audits)

| Test | Expected |
| --- | --- |
| share under 6% | Off a fit reference Mac: skipped INCONCLUSIVE at the gate. On one: FAIL at the control's `expect`, no `slot time audits took` reading at `audit.rate: 1` (0 ms) |
| 50 µs a read | Off a fit reference Mac: skipped INCONCLUSIVE at the gate. On one, run at the base itself, the merge base is the same commit, so the two sides compare the base with itself: PASS or INCONCLUSIVE (resolution), proving nothing about audits; on a branch with audits it compares them with main |

These are expectations; this job had no machine slot and ran nothing.

## Open, for the owner

- The decision is timed at `audit.rate: 1e-9`, not 0.05: at 0.05 about five of a claim's 100 reads would be audited and
  their runs would sit inside the time measured. A rate that low is read as audits on (only 0 is off); an implementation
  that treats it otherwise makes the pair check fail.
- The 6% part's one-key-decides behaviour (above) can make it fail on a correct implementation, depending on the key's
  hash with seed 7 on this machine's tool versions.
