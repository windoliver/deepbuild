# #340.b3c2bc3d, blind redraft

The blind redraft of #340's criterion `#340.b3c2bc3d`, written from the issue, the design (What done means, fixed at the start; Questions at the stop) and the base commit 7bf4b6553 only, and revised blind for the base bc82ac37d (main), where the hub's socket roles and tokens changed.

> A note sent over the hub's socket with the control token, as the app sends one, that asks for changed behavior is recorded as `user.ask` with `from: app` and its delivery's request ID, whether the waiter delivered it to an idle Claude Code session or prompt context carried it at the next prompt, and opens a task as a typed prompt would; the same words written into the session's terminal by a test process are never recorded `app`, and a reader built against `user.ask`'s minor before `app` reads the note's `from` as `unknown`; an adapter that records a waiter-delivered note as nothing, or marks the app's words `person` with no request ID, fails this test, naming the message

## What it proves

`note.test.ts`, each test against its own `deep hub run` in a temporary home under `/tmp`:

- **Waiter route.** An idle Claude Code session (a start, a question it answered, its stop) has a waiter waiting: a child of the session's agent that says hello as `waiter` for the session and calls `session.wait`. The app sends `session.note {session, text, request}` on an `app` connection with the app's token; the waiter wakes the session with the note, and the wake's turn (a `UserPromptSubmit` whose prompt carries the waiter's text, as Claude Code starts it) follows. The record must hold a `user.ask` carrying the note with `from: app` and `request` equal to the delivery's request ID, naming a task, and a `task.created` for that task.
- **Prompt-context route.** The same note with no waiter: the next prompt's reply carries it as context, and the record must hold the same `user.ask` and `task.created`.
- **Terminal words.** After the waiter woke the session with a note, a test process types the note's words into the session (a typed `UserPromptSubmit` with its transcript entry): that prompt's `user.ask` is `person`, with no `request`, never `app`.
- **Earlier reader.** The note's recorded `user.ask`, read through the conformance package's reader (`serveAt`) built against `user.ask@1` as it stood before `app` (the published schema with `app` taken out of `from` and without `request`), reads `from` as `unknown`.

Every failure message names the note's words and its request ID.

The criterion says the note comes with the control token; at this base the design gives the app its own token, `app/hub.token`, which the hub requires of an `app` connection while the control token is the CLI's, so the note is sent with the app's token, as the app sends one.

## Wrong programs (`twins.json`)

- `waiter-note-recorded-as-nothing`: the wake's prompt that carries a waiter-delivered note is dropped, so nothing is recorded for it.
- `app-note-as-person-without-request`: the app's words are recorded `from: person` with no request ID.
- `typed-words-matched-as-note`: a prompt is matched to a handed note by its words instead of its request ID, so the words typed into the terminal are recorded `app`.
- `old-reader-keeps-app`: the earlier-minor reader keeps a member its enum doesn't list instead of reading it as `unknown`.

## Running it

Needs the workspaces built (`npm run build --workspaces`), since each test starts `node packages/cli/dist/main.js hub run`, and deep-hook built (`cargo build -p deep-hook`), which the hub runs to learn a waiter's process; a twin that changes `packages/hub/src` needs the workspace build again before the run. The Claude Code session is a stand-in: an agent process whose ID the hook lines carry as their parent, hook lines written on the hub's socket as deep-hook writes them, and its transcript under the temporary home's `.claude/projects`; the waiter is a child the agent process starts, which says hello as `waiter` for the session and calls `session.wait`, as deep-hook's waiter does when Claude Code's Stop entry runs it, so the hub binds it by its parent, the session's agent.

```
npx vitest run tests/acceptance/340-redraft-b3c2bc3d/
```
