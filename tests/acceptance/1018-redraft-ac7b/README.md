# Blind redraft of #1018 `#1018.735c36dc`: audits are chosen by the seed

The criterion: "Audits are chosen by the seed. With `audit.rate: 0.05` and `audit.seed: 7`, 1,000 carried reads over
200 keys in the sample repo audit the same keys on two runs and on a second host. A planted auditor that draws from the
clock picks another set on the second run and fails, naming the first key that differs."

Written blind at base `88f72667d`. This job never saw an implementation of the audits, and none was in the checkout.

## What it read

- The issue body of #1018 (Scope, its audit bullets, the criteria, Proof).
- The design sections the issue links: How runs become one of five verdicts, An agent says it's done, Sessions that
  know about each other.
- `AGENTS.md`.
- At the base:
  - `tests/acceptance/1018/` (`README.md`, `helpers.ts`, `hub.test.ts`) and `tests/acceptance/1018/redraft-ac6/`
    (`README.md`, `helpers.ts`);
  - `tests/acceptance/29/h-d.ts` (`startHub`, `Session`, `failureOf`), `tests/acceptance/31/helpers.ts` (`SEEDED`) and
    `tests/acceptance/875/helpers.ts` (`installVitest`, `built`), all reached through 1018's helpers;
  - `packages/hub/src/shared-runs.ts` and `packages/hub/src/gate-runner.ts` (`carry`, `decided`, `verdictOf`, `runsOf`):
    how a carried result shows in a verdict;
  - `packages/hub/src/plant.ts` (how a plant name is taken and refused);
  - `packages/checks-command/src/index.ts` and `shell.ts` (a command with no test tool passes on a clean exit; only
    Node, Python and scripts are traced);
  - `packages/contracts/schemas/definition.locked@10.json` (requirement IDs `^R[1-9][0-9]*$`, no cap on their number);
  - `scripts/proof-change.mjs` (the tag), `scripts/wait-ratchet.mjs`, `scripts/comment-ratchet.mjs` and
    `scripts/lanes-lists.mjs` (the lane file).
- From the brief: audits are set in the hub root's `config.json` as `{"audit": {"rate": <n>, "seed": <n>}}`.

## Criterion → test

| Tag | Test (`audits.test.ts`) |
| --- | --- |
| `#1018.735c36dc` | `#1018.735c36dc with audit.rate 0.05 and audit.seed 7, 1,000 carried reads over 200 keys audit the same keys on two runs and on a second host` |
| `#1018.735c36dc` | `#1018.735c36dc (wrong program audit-draws-from-clock) an auditor that draws from the clock picks another set on the second run and fails, naming the first key that differs` |

## How to run

```sh
npm ci
npm run build --workspaces
cargo build -p deep-hook
npx vitest run --root tests/acceptance/1018-redraft-ac7b
node node_modules/typescript/bin/tsc -p tests/acceptance/1018-redraft-ac7b/tsconfig.json
```

It runs alone (`lane.json`). Each test runs its worlds at once, three or two hubs side by side. Expect each test to take
a few minutes, and the suite under about 12 minutes on a busy Mac. Each test is capped at 570 s. Inside a world, the
first claim gets 240 s to reach PASS on its 200 runs, and each reading claim gets 60 s. With `--root`, Vitest writes
`node_modules/.vite/` in this folder. Delete it before committing.

## The scenario, per world

A world is #1018's `makeTrees` world under `/tmp/dh1018-*`, with its own home, hub root, record and `deep hub run`. Its
repo is #31's sample repo (`SEEDED`) plus:

- `test/keys.mjs`, a Node script that reads `data/k<NNN>.json` and exits 0 when the table names its own key;
- 200 price tables, `data/k001.json` to `data/k200.json`;
- 200 drafted checks, `.deepbuild/checks/k001.sh` to `k200.sh`. Each is one command line, `node test/keys.mjs <NNN>`.

So the 200 checks give 200 keys, one per check: the check's own digest and the contents of the files its runs read.

The handed definition (`DEEP_HUB_TEST_DRAFTS`) has 200 requirements, R1 to R200, one per check. Before the hub starts,
the hub root's `config.json` gets `"audit": {"rate": 0.05, "seed": 7}` beside the asks settings `makeTrees` wrote.

Six Claude Code sessions, in six worktrees cut from main's one commit, type the same prompt:

1. The first session writes the discount fix to `src/cart.ts` and stops. Its claim runs all 200 checks, and must reach
   PASS with a passed run of each before anything else happens. Otherwise the test is BLOCKED.
2. Then the five reading sessions do the same, one after another. Each reading claim must reach PASS before the next
   session stops. Every reading claim has the same files as the first claim, so all 200 of its checks would carry.
   Five claims × 200 keys = the 1,000 carried reads.

**What counts as an audit.** A reading claim's own run of one of the 200 checks, from `run.started`, is an audited
read. Each reading claim's audited set is the sorted set of checks it ran itself.

**What counts as a carried read.** For every check a reading claim didn't run itself, its verdict text (every
`verdict.made` about it, plus its line from `changes.read`) must say `carried` and name the first claim's run of that
check by its handle. That is #1018's `readsCarried` reading.

**Keys across worlds.** A key is named by its check (and the table it reads), never by its key ID. The key ID holds
the repo and the host, so it can't be the same on another host. The files, and so the contents each key holds, are
equal in every world.

## Two runs and a second host

- **Two runs:** two worlds made the same way, each with a fresh record and hub.
- **The second host:** no second machine can join a test. It is a third world: another home and hub root, another
  record, another repo at another path (as a second machine's clone would be), and another hub process. The only thing
  it shares with the others is the machine's host name, which no test can change. So a key built on it differs from
  the first run's in the repo as a second host's would, but not in the host name. This is said here because the
  criterion's second host is only partly modelled.

The three worlds run at once. The audit choice depends only on the key and the seed, so running them at once can't
change it, and it keeps the suite inside its bound.

## The judgement

`sameAudits(first, other)`: for reader 1 to 5 in turn, reader i's audited set in `other` must equal reader i's in
`first`. The first check, in key order, that is in one set and not the other is "the first key that differs". The
failure names it (`.deepbuild/checks/kNNN.sh`, the key of `data/kNNN.json`), the reader, and which world audited it.

Before that, `carriedReads` checks each world:

- every one of the 1,000 reads is carried or audited;
- at least one read was audited.

An auditor that audits nothing would otherwise pass "the same set" vacuously.

## The wrong program

| `DEEP_HUB_PLANT` | What it must do | What it must make fail |
| --- | --- | --- |
| `audit-draws-from-clock` | The auditor decides whether a read is audited from the clock (the time of the read), not from a hash of its key and `audit.seed`. The share stays `audit.rate`, and everything else is as on the right program. | `sameAudits` between two runs. The planted test runs two worlds under the plant, checks that each has its 1,000 reads with some audited and that their audited sets differ, then checks that `sameAudits` fails naming the first key that differs. |

The implementer adds `audit-draws-from-clock` to `Plant` in `packages/hub/src/plant.ts`. On the base the hub refuses
the name (`DEEP_HUB_PLANT=audit-draws-from-clock names no planted program`), so the planted test is BLOCKED there,
never a pass.

## Expected failure at the base commit

Not run: this job builds and runs nothing.

| Test | Expected at `88f72667d` |
| --- | --- |
| the same keys on two runs and on a second host | Fails at `carriedReads` on the first run: "no read was audited". The base hub carries every read and audits none. The scenario itself (200 passed runs, five PASS reading claims, 1,000 carried reads) is expected to hold at the base, since #1018's carry is there. |
| the clock plant | BLOCKED: the base hub refuses `DEEP_HUB_PLANT=audit-draws-from-clock` and doesn't start. |

## Open points

1. **The bounds.** The 240 s and 60 s bounds assume a run of a one-line Node check costs well under a second of slot
   time. They have not been measured. If the first claim's 200 runs miss 240 s on a busy machine, the test is BLOCKED
   by that bound, never a pass.
2. **Readers one after another.** Each reading claim comes once the one before it reads PASS, so each read finds its
   key's result known and would carry. No read waits on a run going for another session.
3. **Audited reads in the verdict.** An audited read may or may not also say carried in the reader's verdict. The tests
   accept either: its own run is what marks it audited.
