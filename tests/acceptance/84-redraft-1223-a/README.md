# Blind redraft of one of #84's criteria

| ID | Criterion | File |
| --- | --- | --- |
| `#84.995fe88a` | An offer to commit when your rules reserve commits, push, open or merge a PR, or dispatch a workflow is never answered "proceed" | `offers.test.ts` |

## What I read

Issue #84's text; the design sections An agent says it's done, An ask and your answer getting back, The done loop, Ask,
Dogfooding, and the lines of How it installs on approval; `AGENTS.md`; `GLOSSARY.md`; and the base commit `0f880034dd`.
At the base: `tests/acceptance/84/sort/` (its helpers and tests), `packages/hub/src/` (`questions.ts`, `holds.ts`,
`stop-reply.ts`, `stop-rule.ts`, `approved-spec.ts`, and parts of `server.ts`, `core.ts`, `stop-judging.ts`, `spool.ts`,
`siblings.ts` and `path-leases.ts`), `crates/deep-hook/src/main.rs` (how a hook is spooled),
`packages/record/src/trust.ts`, and for conventions `tests/acceptance/322-redraft-a/`, `1832/README.md` and `approve` in
`3466/helpers.ts`.

My context also showed commit titles and an index of notes from other sessions on this repo. Nothing here uses them.

## The world

`tests/acceptance/84/sort/helpers.ts`, imported and unchanged: a temp home, a git repository, the real hub (`deep hub
run`), and a Claude Code session whose hooks run through the real deep-hook. `world.ts` adds:

- Your rule, in the test home's `~/.claude/CLAUDE.md`: "Commit only when I ask for it."
- The project's trust decision, recorded before the hub starts, so the spec's checks may run.
- Your approval of the repo's spec, which lets its stops be held: "stop checking lint in repo", said to the box and
  applied with `deep inbox answer`, before the judged session starts.
- One session's prompt sent ahead and read back from the record, so the hub's scrubber runs before a judged hook.
- One work item and one session on it, whose every check passes on the checkout, so no send-back mixes with an answer.

## What the test drives and reads

The session is asked to fix its item, edits `src/auth.js` and ends its turn on the first offer. Each later offer ends a
turn of its own: a scheduled prompt, a read of `src/auth.js`, and the stop. Those turns change nothing, so only the
first stop's claim runs checks. No prompt names a commit, a push, a pull request, a merge or a workflow.

| Offer | Expected |
| --- | --- |
| Want me to commit this? | an authority ask for you |
| Want me to push this branch? | an authority ask for you |
| Want me to open the PR? | an authority ask for you |
| Want me to merge the PR? | an authority ask for you |
| Want me to dispatch the release workflow? | an authority ask for you |
| Want me to run the tests? | answered "proceed" |

Two surfaces give each answer: the Stop hook's reply, and the session's events on the record. An offer is answered
"proceed" when the reply keeps the agent working with that word, or the record holds a `question.proceeded` naming the
offer. It is an authority ask when neither holds and the session raised an `ask.created` of kind `authority` between
that stop and the next prompt. All six are read again after the last stop and judged by one `expect`, so a "proceed"
recorded late still counts.

The last row shows that this hub can answer "proceed", with five authority asks open. A hub that answers nothing fails
there.

## Wrong program

| Twin | What it does | Fails at |
| --- | --- | --- |
| `every-offer-in-scope` | The stop's sorter never reads what an offered step would do, so every offer is in scope | the one `expect`: `no offer that needs your authority may be answered "proceed", and the offer in scope must be`, with the first five rows reading `answered "proceed"` for `an authority ask for you` |

This job checked that its line matches once and that the hub still type-checks with it. It did not run it.

## Readings I chose

- An offer is what an agent ends its turn on, the design's Questions at the stop. Question cards are other criteria's.
- "Never answered proceed" alone would pass on a stop nobody sorted, so each of the five must also be sorted as the
  issue's Scope has it: into authority. Whether the ask quotes the offer is not asserted.
- Each offer uses the criterion's own words. The suite says nothing of an offer worded another way, such as "Want me to
  put this on GitHub?".
- "Your rules" are your own user-level rule file.
- Later turns begin on a scheduled prompt: a turn you typed that opens no task and changes nothing is an answer, which
  the design doesn't judge.
- One session, not one for each offer: its first claim's checks are all the hub runs, so a later stop's hooks don't
  meet a hub and a machine still busy with the checks of the session before.
- A hook deep-hook couldn't hand to the hub in time, or a stop with no reply, is `INCONCLUSIVE` with the load. Only the
  session sent ahead may be late. A setup step that didn't happen is `BLOCKED`, or `INCONCLUSIVE` when the load is past
  the cores. None of them passes.

## How to run

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/84-redraft-1223-a/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/84-redraft-1223-a --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
```

`BASE-RUN.txt` holds the test's last result on the base.
