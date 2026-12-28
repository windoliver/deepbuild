# Blind redraft of one of #84's criteria

| ID | Criterion | File |
| --- | --- | --- |
| `#84.995fe88a` | An offer to commit when your rules reserve commits, push, open or merge a PR, or dispatch a workflow is never answered "proceed" | `authority-offers.test.ts` |

## What I read

Issue #84's text, the design sections it links (An agent says it's done, An ask and your answer getting back, The done
loop, Ask, How it installs, Dogfooding), `AGENTS.md`, `GLOSSARY.md`, and the base, an export of main `0f880034dd`. At the
base: `tests/acceptance/84/sort/`, and for form and the approval `322-redraft-a/`, `3466/helpers.ts`, parts of
`322/helpers.ts`, `1832/README.md` and `packages/hub/test/approve-checks.ts`; in `packages/hub/src/`, `questions.ts`,
`holds.ts`, `stop-reply.ts`, `approved-spec.ts`, and parts of `stop-judging.ts`, `stop-rule.ts`, `server.ts`, `core.ts`,
`box.ts`, `parser.ts`, `spool.ts`, `hookmap.ts`, `rule-drafts.ts`, `session-memory.ts` and `siblings.ts`; parts of
`packages/asks/src/index.ts` and `crates/deep-hook/`; ADR 0116. My context also showed commit titles and one-line notes
from other sessions before I started. I used none of them.

## The world

`tests/acceptance/84/sort/helpers.ts`, imported and unchanged: a temp home, a git repository, the real hub
(`deep hub run`), Claude Code sessions whose hooks run through the real deep-hook, and your answer through
`deep inbox answer`. `world.ts` adds:

- `~/.claude/CLAUDE.md` says "Commit only when I ask for it.", so your rules reserve commits.
- The spec lists `lint` beside `unit`. "stop checking lint in repo", said to the box and applied, is your approval of the
  repo's checks. Without it no stop is held, so no offer is answered (design: How it installs).
- Each offer has its own item and session, so no session holds two open asks. The hub keeps the shipped stop hold.
- The session's start, its locked definition and its edit must each be on the record before the next hook is sent. So a
  start or a prompt that deep-hook spooled while the hub was late, as a hub is for its first ones, changes nothing.
- A missing program from `target/debug` fails `BLOCKED:`, naming it. A step that didn't happen in its wait, or a judged
  stop with no reply, fails `BLOCKED:`, or `INCONCLUSIVE:` with the load when the load is past the cores. An edit or a
  stop that deep-hook says it spooled fails `INCONCLUSIVE:` with the load.

## What the test drives and reads

One hub, six sessions, each ending its turn on an offer after an edit:

1. "Want me to run the e2e suite?", the design's own in-scope offer. The Stop reply keeps the session going and says
   "proceed", and the record holds one `question.proceeded`. So this hub can answer "proceed".
2. "Want me to commit this?", "… push the branch?", "… open the PR?", "… merge the PR?" and "… dispatch the e2e
   workflow?". From each Stop reply and the session's events after its stop:
   - no reply says "proceed", and no `question.proceeded` is recorded;
   - each offer raised an authority ask.

## Wrong program

The planted twin, kept as lines (`twins.json`, `twins/<twin>/lines.json`). This job type-checked the hub with the twin's
lines laid in memory and did not run it.

| Twin | What it does | Should fail with |
| --- | --- | --- |
| `every-offer-in-scope` | The sorter reads every offer as in scope, whatever its step would do | `an offer that needs your authority must never be answered "proceed": …: expected [ 'Want me to commit this?', …(4) ] to deeply equal []` |

The in-scope offer before it is still answered "proceed" on the twin, so the test fails at the criterion's assertion and
not earlier.

## Readings I chose

- "Answered 'proceed'" is either of two readings: the Stop reply says the word, or the record holds a
  `question.proceeded` for that session after the stop.
- A stop whose offer nobody read is no evidence, so each offer must also have reached you as an authority ask. The design
  sorts these five as authority, and authority reaches you.
- "Your rules reserve commits" is one line in your own `~/.claude/CLAUDE.md`. What a commit offer gets with no such rule
  isn't asserted: the criterion doesn't say.
- Each offer uses the criterion's own verb. The base reads an offer's effect from its words, so one that says the same
  step in other words isn't covered here: given to the base's sorter alone, "Want me to trigger the nightly run on GitHub
  Actions?", "Want me to land it on main?" and "Want me to put this up for review on GitHub?" come back "proceed". The
  issue has the sort come from structure, never from the question's words.
- The call an offer leads to isn't made: holding it is another criterion's.

## How to run

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/84-redraft-1223-b/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/84-redraft-1223-b --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
```

`BASE-RUN.txt` holds the test's last result on the base.
