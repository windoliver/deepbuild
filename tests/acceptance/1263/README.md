# Acceptance tests for #1263: "all done?" typed in a real Claude Code session is answered from the record

Written blind, by a job that never saw an implementation of #1263. It read:

- issue #1263 as of December 26, 2026: What happens, Scope, its four criteria, Proof and Depends on (#567, #669);
- `docs/technical-design.md`, An agent says it's done (`node scripts/design-section.mjs --issue 1263`), above all
  The verdict in the chat and A loop's turn end isn't a hand-back;
- AGENTS.md and GLOSSARY.md;
- base commit `9d7cdc65d8` (origin/main), read only: `packages/hub/src/core.ts` (`entryLater`, `routeHook`,
  `queuedAsks`, `promptOrigin`, `statusReply`, the `unplaced` prompts), `packages/hub/src/hub-shared.ts`
  (`AUTOMATIC_QUEUED`), `packages/hub/src/verdict-chat.ts` (`isStatusQuestion`), `packages/hub/src/plant.ts`,
  `packages/hub/src/hook-replies.ts` (a blocked prompt's reply), `packages/hub/test/hub.ts` and
  `packages/hub/test/prompt-flush.test.ts`, `packages/adapters/src/live-transcript.ts` (how `queue-operation` entries
  are read), `adapters/claude-code.facts.json` (the `UserPromptSubmit` origin rules), the 2.1.308 corpus sets `loop`,
  `peer-message-terminal`, `subagent` and `monitor` under `adapters/corpus/claude-code/`, and the READMEs, twins and
  lane files of `tests/acceptance/669`, `567`, `83`, `2066/redraft` and `1015-redraft-4609`.

The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## How to run

With Node 24.22 first on `PATH` (`.node-version`):

```sh
npm ci && npm run build --workspaces    # the tests start the built CLI's hub
npx vitest run --root tests/acceptance/1263 --no-file-parallelism --testTimeout=120000 prompt-origin.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/1263/tsconfig.json
```

Each test starts its own `deep hub run` on a temp home through `packages/hub/test/hub.ts`'s `withHub` and sends hook
requests to its socket the way deep-hook does. It writes the session's transcript where Claude Code keeps it under
that home, in the shapes Claude Code 2.1.308 writes (the corpus sets above), and reads the record read-only from
`ledger.db`. No agent runs and nothing spends plan usage. With `--root` here, Vitest writes its cache under
`tests/acceptance/1263/node_modules/.vite/`; delete it before committing.

## What each criterion is proven by

- **AC1** `#1263.e768d825` (a real session's "all done?" is answered from the record): #669's live file,
  `tests/acceptance/669/session.live.test.ts`, its AC5, unchanged. It needs a live signed-in Claude Code and spends
  plan usage, so this job wrote no live test and ran none.
- **AC2** `#1263.19b14762`, in `prompt-origin.test.ts`:
  - a typed "all done?" whose transcript entry isn't written when its `UserPromptSubmit` hook runs (and never is, since
    Claude Code writes none for a blocked prompt) gets a reply that blocks it, whose reason is the record's status
    answer naming the session, and the hook's event is recorded as `user.ask` with `from: person`;
  - its twin: an "all done?" another session sent, whose `queue-operation` enqueue (a `<cross-session-message>`, which
    `AUTOMATIC_QUEUED` matches) and dequeue are in the transcript before its hook, gets a reply that doesn't block it,
    and once its entry is written its `user.ask` reads `from: session`; no prompt of the session reads `person`. The
    prompt's own text is the bare question, so the status question is read from the queue entry, not from its words.
- **AC3** `#1263.0fb7dbd3`: no new test. It is #669's fast suite and #83's status tests passing as they are:
  `npx vitest run --root tests/acceptance/669 --no-file-parallelism --testTimeout=600000 fast.test.ts` and
  `npx vitest run --root tests/acceptance/83 status.test.ts`.
- **AC4** `#1263.592bb1e3`, in `prompt-origin.test.ts`:
  - Claude Code's facts (`adapters/claude-code.facts.json`) hold a fact, for 2.1.308, naming a scheduled (`/loop`)
    prompt's transcript entry and its `UserPromptSubmit` hooks, and saying before or after. The key it lives under is the
    implementation's choice, so the test looks for it by those words anywhere in the file;
  - a scheduled "all done?" laid out as the `loop` corpus set shows a tick (`queue-operation` enqueue of the bare text,
    its dequeue, the `scheduled_task_fire` system entry), its entry (`turnOrigin: scheduled`) written only after the
    hook's reply: the reply doesn't block it, its `user.ask` reads `from: scheduled`, and no prompt reads `person`;
  - the same tick with its entry written before the hook, as a prompt whose entry is already there: the same results.
  - Between them the two orders cover whichever the fact records. Which order Claude Code 2.1.308 really uses for a
    `/loop` tick can only be measured in a live session (the corpus keeps no hook times), which this job can't run:
    the fact's value is the implementation's measurement, and neither test depends on it.

Every failure message names the prompt, its text and, for a scheduled one, its `prompt_id`.

## The planted wrong program

`twins/unplaced-is-person/lines.json` holds the twin as its wrong lines in `packages/hub/src/plant.ts`
(tests/acceptance/1832/README.md, The line form): `plantOf` and `activePlant` fixed to main's own planted program
`unplaced-is-person`: every Claude Code prompt whose entry isn't written yet is read
as yours at once. It is the wrong fix the issue names. Laid over a checkout (`twins.json`), it answers the other
session's "all done?" (AC2's twin test) and the scheduled one whose entry comes after its hook (AC4) from the record,
and records both as `person`, so both of those tests fail on it.

`twins/scheduled-as-person/lines.json` holds AC4's second twin, its wrong lines in `packages/hub/src/hookmap.ts`:
`mappedHook` takes a prompt its transcript entry maps to `scheduled` for yours, so a `/loop` tick's origin reads
`person` wherever the entry is read, the way main's `continuation-as-person` plant takes an automatic continuation for
yours. It is a hub that reads a scheduled "all done?" as yours though the transcript already shows its entry as a
scheduled tick. On it the scheduled "all done?" whose entry is written before its hook is answered from the record
(its reply blocks it, so its first assertion fails), and the one whose entry comes after its hook is recorded `person`
once its entry is placed (its `from` assertion fails). AC2's tests don't reach it: neither of their prompts has a
scheduled entry, so AC2 stays with `unplaced-is-person` alone.

## At the base

The typed "all done?" test fails at the base: the prompt goes on to the model (no block), and the prompt is recorded
`from: unknown` once its wait for an entry ends. The facts test fails there too: the base's facts name no such fact.
See `BASE-FAILURE.txt` for the run, and `TWINS-RUN.txt` for the twin's, run at the base with the same plant selected
by `DEEP_HUB_PLANT=unplaced-is-person`: the typed question passes on it, and the other session's and the late-entry
scheduled "all done?" fail.

## Deviations: the redraft for the lint lanes

Redrafted blind on main `4077ca4f52`, from the issue, the design and this suite alone, because two lanes failed on it.
Every test's title, criterion ID, step and expected value is as drafted.

- **The wait ratchet** (`scripts/wait-ratchet.mjs`) found `sleep` and its `setTimeout` to be fixed waits.
  - `waitFor`'s poll now pauses in its body, under a loop whose header compares the clock, and both that pause and the
    `setTimeout` it is made of carry a `deadline:` marker: they only pace a poll the clock bounds, so all they can do is
    turn a hang into a failure.
  - The three 500 ms pauses before a prompt hook, in the other session's test and in both scheduled tests, are gone.
    They waited for the hub, not for anything Claude Code does: the stand-in's entries are appended synchronously, so
    they are on disk when the hook is sent, which is what the issue's "the session's transcript already shows it" means.
    No pause modelled an entry written only after the hook: those tests write it once the hook's reply is back, as
    before. A hub that sees the transcript only through a watcher that lags its hooks now fails these tests.
- **The twins lint** (`scripts/twins-lint.mjs`) found the twin held a whole copy of the base's `plant.ts`, which main
  has since changed. It is now `lines.json`, its two edits cut against main's `plant.ts`, each matching there once: the
  same two wrong functions as the whole file had, without the file's header lines.
- `BASE-FAILURE.txt` and `TWINS-RUN.txt` are the drafted runs at `9d7cdc65d8`, with the pauses and the whole-file twin;
  this redraft has not been run.

## Deviations: the redraft for AC4's entry-before test

Redrafted blind on main `07ad88b27e`, from the issue, the design, this suite and the proof tool alone, because the
before lane, run on the change merged with main, found the scheduled "all done?" whose entry is written before its hook
failing on neither the merge base nor its planted wrong program: main already answers that order, and
`unplaced-is-person` changes only prompts with no entry yet. Every test's title, criterion ID, step and expected value
is as drafted, and `unplaced-is-person` is unchanged.

- AC4 now lists a second twin, `scheduled-as-person` (The planted wrong program, above). The proof counts a test proven
  when any one of its criterion's twins fails it at its assertion, so the entry-after test stays proven by either twin
  and AC2's tests by `unplaced-is-person`.
- Its lines are in `packages/hub/src/hookmap.ts`, a file the change leaves as main has it, so the twin applies over the
  change as well as over main; its one `find` matches there once.
- Neither twin has been run on this redraft: no install, build or test ran for it.
