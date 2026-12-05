# #3389.63db82fc, blind redraft

A blind redraft of #3389's criterion `#3389.63db82fc`, written from the issue's text, the design and the base commit
953aa7388 only.

> Every state and row is the one a whole pass gives. After each of these, recorded with no session of their own or
> under another session, the newest `session.state` of each session and the `rows` table are those a hub started
> afresh on a copy of that record gives: an ask batched, put off with Later, answered, superseded, its answer undone;
> an answer's delivery timed out; a verdict made, then stale; a claim sent back; an open item opened and closed; an ask
> of no session raised and closed; `deep off` and `deep on`. A planted hub whose appends touch only the session they
> were made in fails, naming the first session and the append

## What it proves

`whole-pass.test.ts` runs the real `deep hub run` in a temp home (#322's world, marked set up by setup's `setup-finished.json` so the CLI runs no first-time setup: a git repo, the handed definition of
#1723's scene task, the spec naming `geometry.audit` on a document, the project trusted) with two Claude Code sessions
played through the real deep-hook and `deep mcp` (#1723's session stand-in). Every wait is for an event on the hub's
own stream, read as the app reads it (`stream.subscribe` on an app connection presenting `app/hub.token`); the CLI's reads and `record.backup` go on a cli connection presenting `control.token`. Timers only bound those waits.

It makes each append through the surface that makes it for real:

| Append | How |
| --- | --- |
| an ask batched | session 1's `deep_ask` choice with a recommendation, called as Claude Code calls an MCP tool (its `tool_use` entry, PreToolUse `mcp__deep__deep_ask`, the call through its `deep mcp`, its `tool_result` and PostToolUse), goes on provisionally; with no batch times in `config.json` the asks core shows it at once (`ask.batched`, no session). The PreToolUse is the step that reads the prompt typed before it: an ask raised in a turn that hasn't read your message is held for it and never shows on its own |
| put off with Later | the app's `ask.later`, on its app connection |
| answered | `deep inbox answer <ask> green` |
| delivery timed out | session 1's next prompt carries the answer; its transcript made unreadable until the hub records `delivery.outcome` `timed_out`. Later, a prompt carries the three answers and Claude Code's `hook_additional_context` entry naming them is written after it, so each is recorded `delivered` before the stop |
| superseded | session 1 reads `src/auth.js` (Read), the step that reads the prompt typed while its turn ran, then raises two choices with different words on the same subject (`point` `req:R1`, the same options); the asks core keys both from the subject and supersedes the first. The same words twice would be one ask |
| its answer undone | a taste ask with a three-minute deadline (`config.json`) takes its default; `deep inbox undo <ask>` opens it again for another three minutes, longer than the comparison after it takes |
| a verdict made | session 1 shows the scene, saves it and stops with a "Not verified:" item: the claim, its open item, the waiver ask the hub raises with no session, and the verdict keyed by the document's revision |
| then stale | a new revision of the document through `deep_show` (`verdict.stale`, no session) |
| a claim sent back | `test.verdict` (DEEP_HUB_TEST_VERDICT=1) FAIL with a round, under session 2, naming R1 by the handle the claim's own verdict gives it (`req:<definition>#R1`, as verdict.made's contract requires): `claim.sent_back` in another session |
| open item closed, ask of no session closed | `deep inbox answer <waiver> waive` |
| `deep off`, `deep on` | the CLI commands; the hub's `holds.watch`, no session |

After each, the record is copied through the hub's own `record.backup`, once a `rows.read` has waited for the state
pass and no `session.state` or `row.set` came after the copy. The copy, with the home's `config.json`, `rules.json`, `setup-finished.json`
and `gates.json`, gets a hub of its own, started afresh; once its `rows.read` answers, it is stopped. Each session's
newest `session.state` (state and cause) and the `rows` table (each row's order and contents) of the copy as the live
hub left it must equal the copy after the fresh hub's whole pass. A difference fails, naming the append, the first
session that differs and what each reads.

The second test runs the same walk on a hub with `DEEP_HUB_PLANT=state-pass-own-session-only`, the base's planted
hub whose appends touch only the session they were made in: the walk must stop at a difference naming one of the walk's two sessions by its ID
and the append it followed.

## Twins

`twins.json` lists `touches-own-session-only`: `packages/hub/src/session-state.ts`'s `appended` reads every append as
the planted one does, so an append of no session starts no pass and one of another session touches only that session.
The first test fails on it at the first append whose pass it skips.

## How to run

Built first: the CLI (`npm run build --workspaces`), deep-hook (`cargo build --locked -p deep-hook`) and the canvas core
the hub runs (`cargo build --locked -p deep-show`); `node_modules` with better-sqlite3. Then

```
npx vitest run tests/acceptance/3389-redraft-63db82fc/
```

Each test starts one live hub and one fresh hub per append, waits up to ten minutes for the audit's verdict and about
three minutes for the taste ask's default; a test takes tens of minutes. A missing build or an append that never comes
fails as `BLOCKED`, naming it; a record that never goes quiet is `INCONCLUSIVE`. Neither ever passes.
