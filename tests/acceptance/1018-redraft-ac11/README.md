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

**Deciding whether a read is audited** (`decide.test.ts`). The decision is timed where the hub makes it: the hub's
`chosen` in `packages/hub/src/audits.ts`, called as the hub calls it for each read that would carry, at
`audit.rate: 0.05, audit.seed: 7`, over 1,000 reads of 200 keys shaped as the sample's (a check, its read paths, a
content digest). Each read is timed alone with `process.hrtime.bigint`; a run's reading is the p95 of the 1,000. The
merge base makes no decision, so what the decision adds is its own time. One reading is printed with its load; then,
on a quiet reference Mac only, five runs are judged by `judgeLimit` at 50 µs. A run that chooses none or all of the
reads decided nothing and reads `INCONCLUSIVE`, as does anything off the reference Macs, loaded or with idle cores
unread.

**The audits' share of the saved slot time** (`ratio.test.ts`). Five sessions in five worktrees claim the same fix
over 100 keys whose checks each take about 150 ms, at `audit.rate: 0.05`, once for each of `audit.seed` 1 to 5 in a
fresh hub. A read is audited by its key and the seed, so one seed's sample audits a key in every reader or in none;
five seeds over 100 keys give 500 draws at the rate. The share is the sum of the readings of audits' slot time
(`slot time` and `audit` in the source, in ms) over the sum of the slot time carrying saved (`slot time` and carrying,
in ms). No slot time saved and no audit run is `BLOCKED`; no audit run at all is `INCONCLUSIVE`; audit runs with no slot
time saved are a share over any limit and fail. A share of 6% or more fails. Under 6%
passes only on a quiet reference Mac (`judgeLimit`'s machine conditions over the five samples' idle cores and
loads); elsewhere it reads `INCONCLUSIVE` with the reading.

## Planted twins

- `draw-hashes-two-thousand-times`: the draw for each read hashes its key 2,000 times, so deciding costs about a
  millisecond a read. `decide.test.ts` reads it over 50 µs in all five runs and fails at its assertion.
- `audits-every-carried-read`: any rate of 0.01 or more audits every read. At rate 0.05 every carried read is audited,
  no read carries a saved run, the audits take slot time against none saved, and `ratio.test.ts` fails at its
  assertion.

## Deviations

- The decision is reached at its module, `packages/hub/src/audits.ts`, not through the hub's public entry, which
  doesn't export it. The first draft timed it through real hubs, as claims' verdict times over 200 carried reads, and
  the reference Mac's reading showed about 5 ms a read of noise there, a hundred times the budget, so neither the work
  nor the planted twin could be told from it.
- "Compared with the merge base": the merge base makes no audit decision, so the decision's own time is what it adds;
  no merge base checkout is built.
- "The five-session sample" is taken as the first criterion's shape (five sessions, five worktrees, one commit, the
  same checks) with 100 short keys and five seeds, so the share at the rate is measured on 500 draws, not on one key.

## Running

Needs `npm run build` and `cargo build -p deep-hook`; a missing build is `BLOCKED`. The folder runs alone (`lane.json`,
timing): `node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/1018-redraft-ac11`. `ratio.test.ts`
starts five hubs, under /tmp, stopped by PID; `decide.test.ts` starts none.
