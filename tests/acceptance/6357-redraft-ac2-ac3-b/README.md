# A blind redraft for #6357: back on a covered version, and the other agent's turn

Drafted blind, in the job's 30 minutes, from issue #6357's body, the design section it links and the base commit
`563f4173e2`. No comment, pull request, other branch, other draft or implementation was read. **Nothing here was run,
built or type checked**, so there is no `BASE-FAILURE.txt`. What follows about the base and the twins is worked out from
the base's code.

| ID | Criterion, in short | File | Shown to fail on |
| --- | --- | --- | --- |
| `#6357.5b533588` | back on a covered version: the first issue starts at the next try, as attempt 1, and the wait is 10 s again | `covered-again.test.ts` | the base; the twin `refusal-counts-as-attempt` for "as attempt 1" |
| `#6357.91c0c3d7` | the other approved agent's turn starts as today | `other-agent.test.ts` | the twin `refusal-holds-the-run`; it passes on the base |

## Sources read at the base

- `docs/technical-design.md`: Attempt and plan; Criteria to tests; Criteria in a checked shape; Wrong programs.
- `AGENTS.md`; `tests/acceptance/1832/README.md` for the line form of a twin.
- `packages/hub/src/`: `work.ts` (`passRun`, `start`, `settle`), `starts.ts` (`launch`, `begin`, `versionOf`), `beat.ts`,
  `work-bounds.ts`, `silence.ts`, `turn-end.ts`, `adapter-facts.ts`, `process-versions.ts`, `doctor.ts`,
  `doctor-tasks.ts` and the `test.clock` method in `core.ts`.
- The suites `1332`, `5164`, `5168-redraft-a`, `6359` and `6365`, and `29/h-d.ts`.

## Surfaces

- `World` of `tests/acceptance/1332/helpers.ts`: a real hub (`deep hub run`), a played forge, played agents and a
  throwaway home. Its issues are numbered from #100.
- `deep work "<scope>"`, `deep inbox answer`, and the record's `work.attempt` and `work.state`.
- `claude --version`, as the hub runs it. The played `claude` prints the first version of a list the test writes, drops
  it when others follow, and logs the time and the version. `99.0.0` is the version the facts don't cover, the newest
  one in `adapters/claude-code.facts.json` the covered one.
- `DEEP_HUB_TEST_CLOCK_STEPS=1` and `test.clock`: the hub's clock is the wall clock plus each step.

## How the open points are read

- **The next try** is the one at the end of the wait that was running when the agent went back. A program that tries
  before that wait ends fails. The waits are the Scope's: 10, 20, 40, 80, 160 and then 300 s after refusals in a row.
- **The first issue** is #100, the lowest number with nothing blocking either issue. One slot, so one start.
- **10 s again after that** is read on the next refusal: attempt 1 is killed and the agent is uncovered again. The next
  try must then come 8 to 90 s after that refusal.
- **Whose turn it is.** The approved agents take turns by an issue's attempts, Claude Code first. So #100, whose attempt 1
  ran in Claude Code, is Codex's turn, and #101, with no attempt, is Claude Code's.
- **As they do today** is attempt 2 of #100, in Codex, started without waiting for Claude Code's next try.

## Time

- Steps go through the refusals in a row; between steps the clock runs at the wall clock's pace. A step that lands before
  the hub has noted a refusal only makes that one wait pass in real time, at most 160 s, inside the 6 min each try has.
- `covered-again` watches 30 s of a 160 s wait. On a loaded machine a try is judged by how long after the refusal it
  came, so a late one that waited its 160 s passes.
- 8 s allows 2 s for a refusal timed from the start of its pass. 90 s leaves 80 s for slow passes, and a wait that was
  not reset is 160 s or more.
- `other-agent` gives Codex's start 3 min, and Claude Code's next try is 5 min away.
- Real time is several minutes a test. The 60 min limit only bounds a hang.

## What fails where

**`covered-again` on the base.** A pass every 2 s tries both issues, so five refusals come at once and the steps change
nothing. Claude Code is then covered, and the next pass, about 2 s later, tries it. The first assertion fails:
`Claude Code was tried again 2 s after refusal 5 in a row, before the next try, which is 160 s after it`.

**`covered-again` on `refusal-counts-as-attempt`,** laid over a finished change: `Work.start` adds the refusals on the
record to the issue's attempts. The waits hold, so the first assertion passes, and the second reads attempt 2 or more
where 1 is expected. Laid over the base alone, the first assertion fails before it. The before lane lays a twin only for
a test that passes on the merge base, so it doesn't reach this one by itself.

**`other-agent` on the base** passes: Claude Code's refusals hold nothing, and #100 starts in Codex.

**`other-agent` on `refusal-holds-the-run`:** once any start was refused, `Starts.begin` refuses every later one, whoever's
turn it is. #100 starts in Claude Code before the first refusal, #101 is refused, and Codex is then refused on #100. The
one assertion fails: `it is Codex's turn on #100, and Claude Code 99.0.0 is what waits; no attempt 2 started within 3 min`.

Each twin is one line. Each `find` line matched exactly one place in its file at the base. If the change rewrites that
line, the twin reads `BLOCKED` and needs a redraft.

## Not covered

- What a waiting row says, how many events and `--version` calls there are, and the hub's restart: other criteria.
- That #101 gets no attempt while Claude Code is uncovered: the criterion is about the other agent's issues.
