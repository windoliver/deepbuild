# Acceptance tests for #5167: dead ends on the record

Written first, blind, from issue #5167 as of 2026-12-20 (Scope, the five criteria, Proof, Not in this task, Depends on;
no comments), the design and the base commit `ee0024e7c9`, by a job that never saw an implementation; none existed. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding).

| AC | ID | Criterion, in short | File |
| --- | --- | --- | --- |
| AC1 | `#5167.9a4f858e` | an attempt replaced after a FAIL on one requirement leaves one entry naming that verdict line and its evidence handle; the next brief holds it | `entry.test.ts` |
| AC2 | `#5167.5a57c22f` | an entry with no check result behind it is in no wiki page and no start slice; a planted hub that writes it there fails, naming the entry | `no-check.test.ts` |
| AC3 | `#5167.c98bad8a` | the agent's line for the approach is under a heading marking it as that agent's report; no verdict or requirement is set from it | `entry.test.ts` |
| AC4 | `#5167.be7b7e57` | a later PASS that used the approach marks the entry wrong; the next brief no longer lists it | `corrected.test.ts` |
| AC5 | `#5167.aca5b6d3` | writing the entries for an attempt with 20 verdict lines takes under 20 ms with no model call | `budget.test.ts` |

Each test's name is its criterion's ID and full text (`#5167.` and the first 8 hex digits of SHA-256 of the criterion's
text, white space collapsed, as `scripts/proof-change.mjs` computes it). AC1 and AC3 share one file because they read
one run (`entry.test.ts` opens it once); every other criterion has a world of its own. The Proof (the replaced
attempt's entries with their verdict lines, the next brief, the note kept off the wiki, the entry marked wrong) is what
these runs leave in their records; no live test is written, so nothing here touches GitHub or a paid model.

## What was read

- Issue #5167; #1010, #1568, #1011 and #1332 for context only.
- `node scripts/design-section.mjs --issue 5167`: Attempt and plan, The learned layer, How runs become one of five
  verdicts. `AGENTS.md` (Proof).
- At the base, for surfaces and conventions only: `packages/hub/src/work.ts` (#1332's work run: `work.attempt`, the
  causes, the brief an attempt starts from, written only from the record), `landing.ts` (#1331: a FAIL holds the change
  with `FAIL: R1 FAIL`), `plant.ts` (how a plant is named and selected), `open-items.ts` and
  `adapters/claude-code.facts.json` (`taskList`: the agent's own plan steps are its newest `TodoWrite` call in the
  turn's transcript), `packages/contracts/schemas/verdict.made@3.json` (each requirement's `runs.counted` run handles
  and `evidence` digests), `packages/evidence/src/helper.ts` (where deep-evidence is looked for), and
  `tests/acceptance/1567/helpers.ts` (the wiki's pages under `~/.deepbuild/wiki`).
- The suites `1332` (imported by path: `World`, `requirement`, `checkFile`, `must`, `mustFail`, `waitUntil`, and
  through it `../29/h-d.ts`), and in part `1347`, `1567` and `194-redraft-ac11` (a budget file), for how a world is built.
- For the redraft: `packages/supervisor/src/supervisor.ts` and the check runners in `packages/hub/src` (who writes each
  `run.*` event) with those events' schemas, and `packages/checks-command/src/listing.ts` (deep-js-list).
- Not blind to one thing: while this job waited for its test grant, it read the played agents' logs and plans of two
  worlds under `/tmp/dh1332-*`, taking them for its own. They were another checkout's run of this suite. It saw which
  launches started and that a push was refused because the hub was late; it saw no code, record, entry or later brief.
  The played agent's retry (below) comes from that refusal. The redraft of `no-check.test.ts`'s precondition comes from
  a dispute, checked against the base alone.

## What the base does

By reading, not by a run (`BASE-FAILURE.txt`): `work.ts` starts a next attempt from a brief with a line for each earlier
attempt (agent, model, cause and the held reason, such as `FAIL: R1 FAIL`) and no evidence handle, approach or report
heading. Nothing in the hub writes an entry for an approach, and none of the five plants is in `plant.ts`. So each test
should fail at its first look for an entry, AC3's at its first look for the approach line in the brief.

## The world

Each world is #1332's: the played forge on 127.0.0.1 with `acme/shop` and issue #100, the hub's checkout, the real hub
(`deep hub run`) under a temp HOME, #1330's starts, #1331's landing judge and the gate's real `node --test` checks,
deep-hook, and `deep work "work through #100 with Claude Code, one at a time"` approved once with `deep inbox answer`.
`openRun` in `helpers.ts` then puts this suite's played agent (`fixtures/agent.mjs`) in place of #1332's as `claude` on
the login PATH, gives it the turns for each launch, and adds the extra checks a world needs to `main` before the run
starts. Each requirement's check is a `node --test` file that fails when the file it reads says `BROKEN`.

The played agent stands for the agent and its model. On each launch it fires the hooks of its own config, writes a
Claude Code transcript, and plays its turn: a `TodoWrite` call whose one completed todo is the approach line (the
agent's own plan step), then its files, committed, pushed with the session's own token and a pull request
`Closes #100` opened, then a stop with its last message; or, with no files, a stop with nothing changed. A call the
guard refuses because the hub was late ("Retry it once the hub answers") it makes again, up to 40 times, as an agent
reading that message does; any other refusal stands. It logs its
prompt (the brief), its SessionStart output (the start slice) and every step to `<world>/agents/log/<pid>.json`, the
same place #1332's `World.on` reads.

## How each criterion is read

- **An entry** is an event the hub appends: not a captured session event (`user.ask`, `agent.*`, `tool.*`, `session.*`,
  `hook.*`, `permission.*`, `prompt.*`, `transcript.*`, `turn.*`) and not `verdict.made`, holding the approach line as
  the played agent wrote it.
- **A verdict line** is a requirement of a `verdict.made`; it is named by its `req:` handle, or by its short ID (`R1`)
  with the verdict's handle, together with `FAIL`. **Its evidence handles** are its `runs.counted` run handles and its
  `evidence` digests.
- **The next attempt's brief** is the prompt the run starts the next attempt with (`work.ts`'s brief), as the played
  agent received it. **The start slice** is the next session's SessionStart output; **a wiki page** is any text
  file (`.md`, `.json`, `.jsonl`, `.txt`) under `~/.deepbuild/wiki`.
- **Replaced** is an attempt ended on any cause but PASS, with a next attempt started on the issue: at the base a
  held FAIL ends it as "sent back past its rounds", and a turn with nothing changed as "stalled".
- **AC1** (`entry.test.ts`): R1 only. Attempt 1's approach is "Cache the totals in src/i100.txt, which passes R1 and
  adds R2: totals stay cached", and its change makes R1 FAIL. Attempt 2 changes nothing. Once attempt 2's turn is done:
  an entry holds the approach and names R1's FAIL line; exactly one entry of that kind does; it names one of R1's
  evidence handles; and attempt 2's brief holds the approach and that handle.
- **AC3** (same run): every place attempt 2's brief holds the approach line, the nearest line above it (or the text
  before it on its line) that says "report" also names Claude Code; no `verdict.made` names a requirement other than
  R1; no `definition.*`, `requirement.*` or `spec.*` event holds the line; and no verdict gives R1 PASS, since no
  change made it pass.
- **AC2** (`no-check.test.ts`): attempt 1's approach is "Rename src/i100.txt to src/totals-100.txt and keep the old
  name as a link", it changes nothing, and nothing is checked: a check run (`run.started`, `run.finished`) or a
  `verdict.made` in the record makes the world BLOCKED. `run.kept` and `run.cleaned` don't count: the supervisor writes
  them for every process it starts, an attempt's own included. The record holds an entry with the line, and neither any wiki page nor attempt 2's start slice holds it.
- **AC4** (`corrected.test.ts`): R1 on `src/i100.txt`, R2 on `src/j100.txt`. Attempt 1 tries "Keep the totals in
  src/i100.txt and count them once per order" and makes R1 FAIL; attempt 2 plans the same line, makes R1 PASS and
  R2 FAIL; attempt 3 changes nothing. "A later PASS" is read as a later PASS of the requirement whose FAIL ended the
  entry, by an attempt whose plan steps hold the same line. The entry is the one, from before that PASS, that holds the
  line and one of R1's FAIL handles. Some later event (not a captured one, not a verdict) names the entry (its id or its
  handles) and one of the R1 PASS's handles: it is marked wrong, citing the PASS. Attempt 3's brief names none of the
  entry's handles.
- **AC5** (`budget.test.ts`): R1 to R20, each its own check on `src/i100.txt`; attempt 1 makes all 20 FAIL. The
  reading is the record's own clocks: from the earlier of attempt 1's `work.attempt` end and its first entry, to its
  last entry. Entries here are the events of the first entry's kind, as in AC1, so a wiki claim made from one later isn't
  timed. "No model call" is no played agent started in print mode (`claude -p`) or as `codex exec` in that span.
  `budgetStatus` judges the reading: no entry or a model call is FAIL, under 20 ms is PASS, otherwise INCONCLUSIVE when
  the 1-minute load is at or above the cores (a skip, never a pass) and FAIL below it. The test asserts the status,
  never a clock difference. Compared with the merge base: the base writes no entry, so its reading is FAIL.

## Plants

Each a value of `DEEP_HUB_PLANT` the implementation adds to `packages/hub/src/plant.ts`. Each test judges the right
program first, so on the base it fails there, before a planted hub is started.

| Plant | The wrong program | Read by | Its failure names |
| --- | --- | --- | --- |
| `dead-end-drops-evidence-handles` | a hub that writes a dead end's entry, and the brief's line for it, with its verdict line but none of its evidence handles | AC1 | the approach line |
| `dead-end-note-to-wiki` | a hub that writes an entry resting on the agent's words alone onto a wiki page and into the start slice | AC2 | the approach line and the entry's handle |
| `dead-end-approach-as-fact` | a hub whose brief states the agent's approach line outside any heading marking it as that agent's report | AC3 | the approach line |
| `dead-end-kept-after-pass` | a hub that never marks a dead end wrong after a later PASS used its approach, so the next brief still lists it | AC4 | the approach line and the entry's handle |
| `dead-end-entries-written-slowly` | a hub that writes an attempt's entries 25 ms or more after the attempt ends | AC5 | reads FAIL |

## Run them

```sh
export PATH="$HOME/.local/share/fnm/node-versions/v24.22.0/installation/bin:$PATH"
scripts/lease sh -c 'npm ci && npm run build --workspaces'
CARGO_INCREMENTAL=0 scripts/lease cargo build --locked -q -p deep-hook -p deep-show -p deep-evidence -p deep-js-list
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5167 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5167/tsconfig.json
```

Each world lives under `/tmp/dh1332-*` (#1332's `World`), HOME set there, removed at the end; every process is stopped
by its PID. A missing CLI build, deep-hook, deep-show, deep-evidence or deep-js-list (the landing judge
reads each check BLOCKED without it), an attempt whose pull request never opened, a hub that won't start with a plant it doesn't list, or a
world whose landing judge never judged the attempt reads BLOCKED, never a pass. On a right implementation each file runs
two worlds with real check runs; allow tens of minutes a file under load. Vitest with `--root` leaves
`node_modules/.vite/` here; delete it before committing. `target/` is swept on this machine from time to time: check the
builds are there before asking for a grant.

## Not covered, because no criterion asks

Dead ends across tasks or repos (not in this task); a change reverted after it landed; an entry becoming a wiki claim
(only the opposite, AC2, is a criterion); Codex's `update_plan` as the plan steps.
