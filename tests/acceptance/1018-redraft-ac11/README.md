# #1018.abe22ccf, blind redraft: the audit budgets

The criterion, word for word: "Budgets on the reference Mac in the local preflight, compared with the merge base:
deciding whether a read is audited adds under 50 µs at p95, and at rate 0.05 the slot time audits take in the
five-session sample stays under 6% of the slot time carrying saved (a target, to be measured)".

## What I read

- `AGENTS.md`, its Proof section.
- Issue #1018's body, and its three design sections through `node scripts/design-section.mjs --issue 1018`.
- The base commit `5747a861fe`: `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`),
  `scripts/alone-lint.mjs`, `tests/acceptance/1832/README.md` (the line form), `tests/acceptance/29/h-d.ts` (the world,
  the hub, Claude Code sessions through deep-hook), `tests/acceptance/307` (a budget judged on five runs) and
  `tests/acceptance/1868-redraft-ac2` (sessions in worktrees whose claims carry), and the hub's `audits.ts`,
  `carry-readings.ts` and `root-config.ts` for where `audit.rate` and `audit.seed` are read and which readings carry
  the slot times. No folder under `tests/acceptance/` whose name starts with `1018` was read for its tests.

## How each part is measured and judged

The sample: #29's world (a home, the hub's root with the shipped guards and ask settings, a repo on `main`), with
`audit` in the root's `config.json`, a fix to `src/cart.ts`, and K keys: K drafted requirements, each with its own
command check that reads its own `src/keys/kNNN.json`. One commit, one worktree a session. Each session is a Claude
Code session driven through the real deep-hook: it types the prompt, edits `src/cart.ts` and stops; its claim's
`claim.made` and `verdict.made` and the hub's `reading.recorded` events are read through `events.read`.

**Deciding whether a read is audited** (`decide.test.ts`). One session claims 200 keys; six more, each in its own
worktree, then claim the same fix and read all 200 as carried. A reader's time a read is its claim's
`verdict.made` minus `claim.made`, over 200. A run takes that sample twice, each in a fresh hub: once with
`audit.rate: 0`, where no read is decided, and once with `audit.rate: 0.000001, audit.seed: 7`, where every read is
decided and none is chosen. The run's reading is the p95 of the deciding hub's readers less the p95 of the hub with
audits off, at least 0. A sample whose readers carried fewer than 6 × 200 runs is `BLOCKED`; one where an audit ran
is `INCONCLUSIVE`, since its time holds audit runs. One reading is taken and printed with its load; then, on a quiet
reference Mac only, five runs are judged by `judgeLimit` at 50 µs. Off the reference Macs, loaded, or with the idle
cores unread, it reads `INCONCLUSIVE`.

**The audits' share of the saved slot time** (`ratio.test.ts`). Five sessions in five worktrees claim the same fix
over 100 keys whose checks each take about 150 ms, at `audit.rate: 0.05`, once for each of `audit.seed` 1 to 5 in a
fresh hub. A read is audited by its key and the seed, so one seed's sample audits a key in every reader or in none;
five seeds over 100 keys give 500 draws at the rate. The share is the sum of the readings of audits' slot time
(`slot time` and `audit` in the source, in ms) over the sum of the slot time carrying saved (`slot time` and carrying,
in ms). No slot time saved is `BLOCKED`; no audit run at all is `INCONCLUSIVE`. A share of 6% or more fails. Under 6%
passes only on a quiet reference Mac (`judgeLimit`'s machine conditions over the five samples' idle cores and
loads); elsewhere it reads `INCONCLUSIVE` with the reading.

## Planted twins

- `draw-hashes-two-thousand-times`: the draw for each read hashes its key 2,000 times, so deciding costs about a
  millisecond a read. `decide.test.ts` reads it over 50 µs in all five runs and fails.
- `audits-every-carried-read`: any rate of 0.01 or more audits every read. At rate 0.05 every carried read is audited,
  the share is near 100%, and `ratio.test.ts` fails.

## Deviations

- "Compared with the merge base": the test compares a hub that decides every read with one whose audits are off on
  the same build, since the merge base's hub makes no audit decision either; it builds no merge base checkout. The
  budget comparison against the merge base itself is the perf lane's.
- "The five-session sample" is taken as the first criterion's shape (five sessions, five worktrees, one commit, the
  same checks) with 100 short keys and five seeds, so the share at the rate is measured on 500 draws, not on one key.

## Running

Needs `npm run build` and `cargo build -p deep-hook`; a missing build is `BLOCKED`. The folder runs alone (`lane.json`,
timing): `node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/1018-redraft-ac11`. It starts
twelve hubs for `decide.test.ts` and five for `ratio.test.ts`, under /tmp, stopped by PID.
