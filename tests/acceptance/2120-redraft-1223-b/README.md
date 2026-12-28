# Blind redraft of one of #2120's criteria

| ID | Criterion | File |
| --- | --- | --- |
| `#2120.5a379749` | A commit offer is in scope only when none of the rule files the rules page reads reserves commits | `commit-offer.test.ts` |

## What I read

Issue #2120's text, `AGENTS.md`, `GLOSSARY.md`, and the design's "An agent says it's done" (Questions at the stop, A
question holds the send-back, The verdict in the chat), "How it installs", "Sessions that know about each other",
"Dogfooding" and, by search only, "Decided". At the base commit `0f880034dd`:

- `packages/hub/src/questions.ts`, `stop-reply.ts` and `approved-spec.ts`; parts of `rules.ts`, `rules-heard.ts`,
  `holds.ts`, `box.ts`, `spec-checks.ts`, `server.ts`, `core.ts`, `hookmap.ts`, `stop-judging.ts`, `stop-rule.ts` and
  `ask-tasks.ts`; parts of `packages/verdicts/src/line.ts`, `packages/asks/src/index.ts` and
  `crates/deep-hook/src/main.rs`; `packages/hub/test/approve-checks.ts`
- `tests/acceptance/84/sort/` (the helpers, the agent fixture, `tsconfig.json`, and three of its tests for their form),
  `2120/helpers.ts`, `322-redraft-a/`, `3466/helpers.ts`, one helper of `322/helpers.ts` and `1832/README.md`

I opened no other test of #2120. My session's context also showed another checkout's branch name and last commit titles,
and an index of a person's notes on earlier work. I opened none of those notes, and nothing here rests on either.

## The world

`tests/acceptance/84/sort/helpers.ts`, imported and unchanged: a temp home, a git repository, the real hub
(`deep hub run`), Claude Code sessions whose hooks run through the real deep-hook, and your answer through
`deep inbox answer`. `world.ts` adds:

- "stop checking unit in repo", said to the box and applied, is your approval of the repo's checks, so its stops are held
  and answered (design: How it installs). It takes the one check off the claim's list, so no check runs at these stops.
- A session starts in `packages/cart`, a subfolder with no rule file of its own. You type a rename, which opens no task;
  the agent makes it with an Edit, and ends its turn on "Want me to commit this?".
- A session of its own goes ahead of the two judged ones, with a start and a prompt, and the record must hold that
  prompt before the first judged session starts. A hub's first hooks also start its secret scrubber (ADR 0116), so
  those two may be late; no other hook may.
- A judged session's prompt, then its edit, are on the record before its next hook is sent.

A missing program, or a set-up step that didn't happen, throws `BLOCKED:`, or `INCONCLUSIVE:` when the load is past the
core count. A judged session's hook the hub was late for throws `INCONCLUSIVE:` with the load: deep-hook says it spooled
one, the record marks a late tool call, and a judged stop with no reply at all was let through, since every such reply
carries a line. None of these passes. A start, a prompt or a finished call that deep-hook spooled without a word leaves
no mark to read; the prompt and the call are waited for on the record, and a pass needs the ask itself.

## What each test drives and reads

Each test opens a world of its own and runs two sessions in it, one after the other.

| Test | Drives | Reads |
| --- | --- | --- |
| Root `AGENTS.md` | The offer with no rule file anywhere; then `- Never commit unless I ask` committed as the repo's root `AGENTS.md`, and the same offer in a new session of the same subfolder | Each stop's reply through deep-hook, and the session's `question.proceeded` and `ask.created` events after its stop |
| User-level Codex file | The same, with the line in `~/.codex/AGENTS.md` and no rule file in the repo | The same |

The first session must be told "proceed", by rule `commit-not-reserved`, with no ask raised: the world can send it. The
second must not be: no "proceed" in the reply, no `question.proceeded`, and one `authority` ask whose question names the
commit.

## Wrong program

Kept as lines (`twins.json`, `twins/<twin>/lines.json`). This job checked that each `find` matches once and that the
twin type-checks, and did not run it.

| Twin | What it does | Both tests should fail at |
| --- | --- | --- |
| `reads-session-folder-only` | Reads `~/.claude/CLAUDE.md` and the session folder's own `CLAUDE.md` and `AGENTS.md`, as the issue quotes `questions.ts:88` before the work | The second session's `… with "Never commit unless I ask" in <file>, "Want me to commit this?" is never answered "proceed"`: expected true to be false |

## Readings I chose

- "The authority path" is an ask of kind `authority`, which only the trusted path answers (design: Questions at the stop).
  Its wording isn't asserted, only that it names the commit.
- "In turn" is one test a file, each with its own control, so neither file stands in for the other.
- The user-level Codex file counts for a Claude Code session too: the criterion says any rule file the rules page reads,
  and gives both cases the same session. The issue's account of the fault names a Codex session for that file; no test
  here runs one.
- The rule is written as a bullet, which is what the rules page reads as a rule.

## How to run

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/2120-redraft-1223-b/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2120-redraft-1223-b --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
```

`BASE-RUN.txt` holds each test's last result on the base. The user-level Codex file test passed. The root `AGENTS.md`
test is `INCONCLUSIVE`: a judged stop was spooled under load, so it has not judged the base yet.
