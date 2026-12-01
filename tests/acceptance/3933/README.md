# Acceptance tests for #3933: a head waiter held up by its memory is passed by later waiters that fit, a bounded number of times

Written first, blind, from issue #3933 (its text as of November 30, 2026: the opening, Fix direction, the one checkbox
criterion), `AGENTS.md`, `docs/technical-design.md` (Lease, "First in line holds"; Dogfooding; the repo guards on
blind suites), `docs/parallel-proof.md` (suites, criterion tags, `lane.json`), and the base commit `af92a2df9`
(`origin/main`): `packages/hub/src/heavy.ts` (`HeavyQueue`, `HeavyOptions`), `packages/hub/src/admission.ts`,
`packages/hub/src/core.ts` (how the hub opens the queue), `packages/leases/src/index.ts` (`openLeases`, the `cpu.slot`
and `mem` pools), `scripts/proof-change.mjs` (criterion IDs), and the suites `tests/acceptance/3218`, `3220` and `2122`
for conventions only. Nothing is imported from another suite. The job never saw an implementation of #3933. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

The issue has one checkbox criterion:

> When the head waiter in `HeavyQueue` cannot be admitted due to its memory requirement while slots and memory are
> available for a later waiter, the later waiter can run (with a bounded pass count so the head waiter still runs once
> memory frees).

Its ID is `#3933.1ef3e2a3`: `#3933.` and the first 8 hex digits of the SHA-256 of the criterion's text, trimmed, white
space collapsed, computed with `criterionId` as `scripts/proof-change.mjs` defines it, on the issue's body read with
`gh`.

## How to run

On macOS or Linux, with the repo's Node (24.22):

```sh
npm ci                                   # once, if node_modules is missing
npm run build --workspaces               # the record reads packages/record/dist/versions.json and the evidence
                                         # package packages/evidence/dist/patterns.json, both written by the build
npx vitest run --root tests/acceptance/3933
node node_modules/typescript/bin/tsc -p tests/acceptance/3933/tsconfig.json
```

- No cargo build, no hub process, no network, no GPU, no timing: both tests finish in well under a second on the
  reference Mac at a load of 22, so the suite runs in the shared lane and has no `lane.json`.
- Each test makes one folder under the system temp folder (`ac3933-*`) for its record and removes it at its end. It
  starts no process and stops none. The queue's peer is the test process itself, alive throughout.
- With `--root` here, Vitest writes its cache under `tests/acceptance/3933/node_modules/`; delete it before committing.

## The surface under test

The issue names `HeavyQueue` in `packages/hub/src/heavy.ts`. The tests reach it through the hub's public entry
`@deepbuild/hub/lease`, and call only what the hub's own `lease.wait` and `lease.release` call: `wait` (a new
command, then again with its ticket and secret, as `deep lease` polls) and `release` (a granted command gives its
leases back). No private member is read, and no planted-program option is set.

`world.ts` builds one queue per test on real parts: the real record on SQLite (`@deepbuild/record`), and the real lease
table (`@deepbuild/leases`) told 16 cores and 64 GiB, so its `cpu.slot` and `mem` pools don't depend on the machine.
What the test stands in for are the boundaries `HeavyOptions` already takes as options:

| Option | What the test gives |
| --- | --- |
| `now` | a clock the test moves |
| `pressure` | `normal` throughout |
| `free` | 100 GB of disk |
| `entryMemory` | 600 MB for the command `head build`, 100 MB for every `later build` (the issue's numbers) |
| `memory.free` | the `mem` pool's free units, read from the real table |
| `memory.available` | the kernel's reading of available memory in MB, as the test sets it |
| `worktreeOf`, `agentOf` | none |
| `append` | appends to the real record, as the hub's does |

Each command is asked with `jobs: 'none'` and no extra kinds, so only its `cpu.slot` and its memory decide. What a
session holds is read from the table (`leases()`), never from the queue's reply alone.

## Tests

| Test (`pass.test.ts`) | Criterion | What it asserts |
| --- | --- | --- |
| `#3933.1ef3e2a3 a later waiter that fits starts while the head waiter can't be admitted for its memory, and the head waiter starts once memory frees` | the criterion, first half, and "the head waiter still runs once memory frees" | With 300 MB available, the head waiter (600 MB) waits. A later waiter (100 MB) is granted, and the table holds its `cpu.slot` and 100 units of `mem`. Asked again, the head still waits and holds nothing. With 4,000 MB available, the head is granted and the table holds its `cpu.slot` and 600 units of `mem`. |
| `#3933.1ef3e2a3 under a continuing stream of later waiters that fit, the head waiter is passed only a bounded number of times: it starts once memory frees, within 200 arrivals` | the criterion, whole: the pass, and its bound | Memory is modelled: 600 MB available with nothing running, less 100 MB for each later command running, less 600 MB while the head runs. One later command runs when the head joins, so the head waits (500 MB). Then up to 200 later waiters arrive, each before the one running ends: each joins, the oldest running command ends, every later waiter still waiting asks again, then the head asks again. The first arrival must be granted (the pass). The head must be granted within the 200 arrivals, with its `cpu.slot` and 600 units of `mem` in the table and no later command running beside it. Once the head has ended, each later waiter that waited behind it is granted. |

## Readings chosen where the criterion is open

- **"Due to its memory requirement".** The issue's title and reproduction name memory in use outside DeepBuild: the
  kernel reads less available than the head is admitted on, while the `mem` pool has room. Both tests build that case.
  The other reading, a head the `mem` pool itself can't fit, is not tested: the design's Lease section says "A waiter a
  pool can't fit holds every later waiter that needs that pool", and #3218's AC8 proves it on a pool, so the criterion's
  text doesn't settle whether #3933 reaches the pool.
- **"Slots and memory are available for a later waiter".** In the first test every `cpu.slot` is free and 300 MB is
  available for a 100 MB waiter. In the second, at most two commands hold a slot at once of the pool's eight, and
  each arrival that is expected to start finds at least 500 MB available.
- **"Bounded pass count".** The issue gives no number, so the test names none. It tolerates any bound under 200
  passes: a queue that lets 199 later waiters pass and holds the 200th passes the test. For a bound kept by the head's
  age instead of a count, the queue's clock moves 15 s before each arrival, so the test also tolerates any age limit
  under 50 minutes. A bound larger than either fails; 200 arrivals was chosen as far past any bound a queue of
  commands polled four times a second would keep, and cheap to run.
- **"So the head waiter still runs once memory frees".** The second test never frees the memory by hand: it frees only
  when no later command runs, which happens only once the queue stops letting later waiters pass. So the head starting
  is the proof of the bound. After the oldest command ends, the later waiters still waiting ask before the head does,
  since `deep lease` processes poll in no set order: a waiter held back by the bound must stay held when it asks first.
- **The unbounded reading fails.** A queue that serves whichever fits, with no bound, grants every arrival in the
  second test, so a later command always runs, 500 MB is the most the head ever reads, and the test fails at "the head
  waiter starts within 200 arrivals". This was checked once by hand on the base commit, on a scratch copy of the suite
  outside the repo with the base's own planted program `serves-whichever-fits` set on the queue: the first test passed
  and the second failed at that assertion, "it was passed 200 times and still waits". That run is a reading, not a
  test of this suite: the suite sets no planted-program option.
- **Part (b) alone can't fail on the base.** The base never lets a later waiter pass the head, so "the head is not
  starved" holds there trivially. The second test therefore also requires the pass within the same scenario (the first
  arrival is granted), and that is the assertion it fails at on the base.
- **The waiting line's words** are not asserted, only `status`: the criterion names no wording.

## On the base commit

`BASE-FAILURE.txt` holds the suite's run on `af92a2df9`. Both tests fail at their own assertion: the later waiter
that fits is not granted, and its line reads "session:HEAD is ahead of it in the queue".
