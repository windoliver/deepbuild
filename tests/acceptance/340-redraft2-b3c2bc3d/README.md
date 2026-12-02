# Blind redraft of #340's criterion b3c2bc3d

Written blind, from issue #340's text, `docs/technical-design.md` (What done means, fixed at the start, the section
the issue links), `AGENTS.md`, `GLOSSARY.md` and the base commit `7bf4b6553`, read only to learn the surfaces: the
hub's socket, `session.note` and `session.wait`, the hook lines deep-hook sends, the record, the published `user.ask`
schemas and `serveAt` in `packages/conformance`. Nothing under `tests/acceptance/340*` was read. This is the blind
redraft of `#340.b3c2bc3d`; never edit it, a dispute goes to this job's next blind redraft.

Revised blind for main's base `bc82ac37d` by the same job, from the same inputs at that base: the app's hello and the
waiter's hello follow the hub's socket roles as they stand there.

## The criterion

> A note sent over the hub's socket with the control token, as the app sends one, that asks for changed behavior is
> recorded as `user.ask` with `from: app` and its delivery's request ID, whether the waiter delivered it to an idle
> Claude Code session or prompt context carried it at the next prompt, and opens a task as a typed prompt would; the
> same words written into the session's terminal by a test process are never recorded `app`, and a reader built
> against `user.ask`'s minor before `app` reads the note's `from` as `unknown`; an adapter that records a
> waiter-delivered note as nothing, or marks the app's words `person` with no request ID, fails this test, naming the
> message

## What it proves

| File | Test | Proves |
|---|---|---|
| `app.test.ts` | the waiter delivers the note to an idle Claude Code session | The waiter's wake carries the note; the wake's prompt is recorded `user.ask` `from: app` with the note's request ID, never `from: person`; its `tasks` names a task and a `task.created` opens it; a reader at `user.ask`'s minor before `app` reads its `from` as `unknown`. |
| `app.test.ts` | prompt context carries the note at the session's next prompt | The same, with no waiter: the next prompt's reply carries the note, and the note is recorded and opens a task as above. |
| `terminal.test.ts` | the note is handed to the idle session's waiter, then the same words are typed | The words typed into the terminal are their own prompt and never recorded `from: app`; only the note's request ID is ever `app`. |
| `terminal.test.ts` | the note waits for the next prompt, which is the same words typed | The same, while the note waits to go as that prompt's context. |

Every failure message names the note's words and request ID, and lists the session's `user.ask` events.

The reader at the minor before `app` is `serveAt` (`packages/conformance`) over `user.ask@1` as published, with `app`
taken out of `from`'s set and `request` taken out of `data`: the schema says both came in one minor of `user.ask@1`
(#340), and that a reader at an earlier minor reads a member it doesn't know as `unknown`.

## The world

- `deep hub run` from `packages/cli/dist/main.js`, under a temporary `HOME` (prefix `b340-`), stopped by its PID.
- A Claude Code session's hook lines on the hub's socket as deep-hook sends them, its transcript as Claude Code writes
  it, and a process of this test's standing as its agent, stopped by PID. Its folder is a git checkout in the home.
- The session goes idle after a question you typed (no task), then its Stop.
- The waiter is Claude Code's Stop entry as deep-hook runs it: a child process of the session's agent that says hello as
  `waiter` for the session, with no token, and sends `session.wait {session, cwd, since}`, so the hub binds it by its
  OS-reported peer whose parent is the session's agent. The wake's turn is a `UserPromptSubmit` whose prompt is the
  task notification carrying the waiter's text, as Claude Code starts it.
- The note is `session.note {session, text, request}` on an `app` connection, as the app sends it. Its words ask for
  changed behavior (they start with "Make"). The criterion says the control token, but at `bc82ac37d` the design gives
  the app a token of its own and the CLI the control token, and the hub takes an `app` hello only with the app token it
  wrote to `<home>/.deepbuild/app/hub.token`, so the note is sent with that one.
- Words typed into the terminal are a transcript entry of a typed prompt (`turnOrigin: human`) and its
  `UserPromptSubmit`, written by this test.
- The record is read from `<home>/.deepbuild/ledger.db`, read-only.

## Twins

`twins.json` maps `#340.b3c2bc3d` to four wrong programs, each a `lines.json` edit:

| Twin | Wrong program | Fails |
|---|---|---|
| `waiter-note-recorded-as-nothing` | the wake's prompt carrying a waiter-delivered note is dropped from the record | the waiter test: no `user.ask` `from: app` with the request ID |
| `app-words-as-person` | the app's words recorded `from: person` with no request ID | both `app.test.ts` tests: the note's words recorded as typed |
| `typed-words-taken-for-note` | a note handed to the waiter is matched by its words, not its request ID | the first `terminal.test.ts` test: the typed words are taken for the note and recorded `app` |
| `old-minor-keeps-app` | a reader at an earlier minor keeps a member it doesn't know | both `app.test.ts` tests: the minor before `app` reads `app` |

## Run

```sh
export PATH="$HOME/.nvm/versions/node/v24.22.0/bin:$HOME/.cargo/bin:$PATH"
npm ci && npm run build --workspaces
cargo build --locked -q -p deep-hook
node node_modules/vitest/vitest.mjs run --root tests/acceptance/340-redraft2-b3c2bc3d
node node_modules/typescript/bin/tsc -p tests/acceptance/340-redraft2-b3c2bc3d/tsconfig.json
```

It needs the built workspaces (the hub runs the built CLI) and `target/debug/deep-hook`, without which the hub won't
start. Each test starts its own hub in its own home, so the suite shares lanes. No network beyond the hub's socket, no
model, no account. With `--root` here Vitest writes `node_modules/.vite` in this folder; delete it before committing.
