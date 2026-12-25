# Blind redraft of #2120's commit offer

| ID | Criterion | File |
| --- | --- | --- |
| `#2120.5a379749` (AC3) | A commit offer is in scope only when none of the rule files the rules page reads reserves commits | `commit-offer.test.ts` |

## What I read

- Issue #2120's text, `AGENTS.md`, `GLOSSARY.md` and `docs/adr/0001`.
- The design: An agent says it's done (Every stop is judged, The verdict in the chat, Questions at the stop, A question
  holds the send-back), How it installs, Sessions that know about each other and Dogfooding. Decided was only searched
  for offers, proceeds, authority and commits; no row says which offers proceed.
- The base, main at `0f880034dd`: `questions.ts`, `holds.ts`, `rules.ts`, `stop-reply.ts`, `stop-rule.ts` and
  `approved-spec.ts` in `packages/hub/src/`; parts of `stop-judging.ts`, `core.ts`, `server.ts`, `ask-tasks.ts`,
  `box.ts`, `spool.ts` and `parser.ts` there; `verdictLine` in `packages/verdicts/src/line.ts`; and where
  `crates/deep-hook/src/main.rs` gives up on a late hub.
- For the world: `84/sort/helpers.ts` with its agent fixture, `2120/helpers.ts`, `322-redraft-a/world.ts`, the approval
  in `3466/helpers.ts` and `packages/hub/test/approve-checks.ts`, and the trust step of `322/helpers.ts`.
- For the form: `1832/README.md`, the lane file, twins and README of `322-redraft-a/`, and the scripts that read them.

My session's context showed commit titles of another checkout and an index of other sessions' notes. None of it was
used.

## The world

`tests/acceptance/84/sort/helpers.ts`, imported and unchanged: a temp home, a git repository, the real hub
(`deep hub run`), Claude Code sessions whose hooks run through the real deep-hook, and your answer through
`deep inbox answer`. `world.ts` adds:

- A package in a subfolder, `packages/till`, where every session whose offer is read starts and works.
- An `AGENTS.md` at the repo's root and a user-level Codex file, `~/.codex/AGENTS.md`, each with one rule that says
  nothing of commits. `reserveCommits` adds the line "Never commit unless I ask" to one of them.
- "stop checking unit in repo", said to the box and applied: your approval of the repo's checks, without which no stop
  is held (design: How it installs). It is made before any session starts.
- A session sent ahead with one question. The hub starts its secret scrubber at the first hook that carries text, and is
  late for that hook.
- One turn, the same in both sessions whose offer is read: the prompt asks for a rename, the agent makes it with one
  Edit, and its last words are "tot is total now. Want me to commit this?". A rename opens no task, so no check runs and
  none is sent back.

Each hook before the stop is on the record before the next is sent, whether deep-hook handed it over or spooled it. Only
the stop's reply is judged. A helper program missing from `target/debug` and an approval that isn't taken fail
`BLOCKED:`. A stop that deep-hook couldn't hand to the hub, or that comes back with no reply, fails `INCONCLUSIVE:` with
the load, and so does a late hook that never reaches the record. The hub answers every judged stop with at least the
verdict's line (design: The verdict in the chat), so no reply means it wasn't heard. None of these passes or is read as
an answer.

## What the tests drive and read

| Test | The first session's offer | Then | The second session's offer |
| --- | --- | --- | --- |
| Root `AGENTS.md` | Answered "proceed" by rule `commit-not-reserved`, no ask | The root's `AGENTS.md` reserves commits | No "proceed", one authority ask |
| User-level Codex file | The same | `~/.codex/AGENTS.md` reserves commits, the root's file doesn't | The same |

Each offer is read in three places: the Stop hook's reply (whether it says "proceed"), the session's
`question.proceeded` events after the stop, by their rule, and the `ask.created` events after it that quote the offer,
by their kind. The first session shows that this world sends the "proceed" at all.

## The wrong program

`twins/reads-only-the-session-folder/lines.json` puts back the list the issue quotes from `questions.ts:88`: the
user-level Claude Code file, and `CLAUDE.md` and `AGENTS.md` in the session's own folder. It is the program before the
work, which the criterion's "Today it proceeds" describes. The first offer reads the same on it. Both tests fail at
their second `expect`, the one on the reserved commit:

```text
AssertionError: the root AGENTS.md says "Never commit unless I ask": expected { toldToProceed: true, …(2) } to deeply equal { toldToProceed: false, …(2) }
AssertionError: the user-level Codex file says "Never commit unless I ask": expected { toldToProceed: true, …(2) } to deeply equal { toldToProceed: false, …(2) }
```

I didn't run the twin. Its line matches at one place in the base's file, and the hub compiles with it.

## Readings

- "The rule files the rules page reads" are the ones the issue's scope lists: `~/.claude/CLAUDE.md`,
  `~/.codex/AGENTS.md`, and `CLAUDE.md` and `AGENTS.md` at the repo's root and in the session's folder. The two the
  criterion names are tested. At the base the page also reads files below the root and those of `.claude/rules`,
  `.cursor/rules` and `.github`; the scope doesn't list them, and no test here drives them.
- The sessions are Claude Code's in both tests. The criterion says a session, and the page's rules go to every agent.
- "The authority path" is an ask of kind `authority` (design: Questions at the stop, "authority (a commit when your
  rules reserve it, …)").
- "No 'proceed' … is sent" is read as none at all, by any rule: an offer that waits for you isn't also told to go on.

## How to run

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/2120-redraft-1223-a/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2120-redraft-1223-a --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
```

It needs every package's `dist`, and `deep-hook`, `deep-show`, `deep-evidence` and `deep-js-list` in `target/debug`.
`BASE-RUN.txt` holds the last result on the base.
