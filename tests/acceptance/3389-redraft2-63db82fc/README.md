# #3389.63db82fc, blind redraft: every state and row is the one a whole pass gives

A blind redraft of criterion `#3389.63db82fc`, written from the issue, the design and the base commit alone.

## What it proves

One real hub (`deep hub run` in a temporary home) is driven through appends that are recorded with no session of their own, or under another session than the one they concern:

| Test | The append, and how it is made |
| --- | --- |
| an ask batched | `test.clock` steps the hub's clock past the next batch time of `asks.batch` (8 h); the hub appends `ask.batched` with no session |
| an ask put off with Later | `ask.later` on the app's connection |
| an ask superseded | session A calls `deep_ask` on the same decision point as an older ask of its thread; the hub appends `ask.superseded` |
| an ask answered | `ask.answer` on the CLI's connection |
| an answer's delivery timed out | A's transcript is made unreadable and A's `UserPromptSubmit` carries the answer; the hub appends `delivery.outcome` `timed_out` |
| a verdict made | `test.verdict` under session A on a claim of session C |
| a verdict gone stale | session A's `deep_show` draws a new revision of a document a seeded verdict of C's claim read at another revision; the hub appends `verdict.stale` with no session |
| a claim sent back | `test.verdict` `FAIL` with a round, under session A, on a claim of session C |
| an open item opened | the MCP gateway's `deep_open_item` on C's task |
| an open item closed | `ask.answer` `waive` on the seeded waiver ask of an open item on C's task; the hub appends `open_item.closed` with no session |
| an ask of no session raised, then closed | the MCP gateway's `deep_propose`, then `ask.answer` |
| `deep off`, `deep on` | `gates.off` and `gates.on` |
| an answer undone | the clock passes an ask's deadline, it takes its default, then `ask.undo` |

Your `config.json` (asks batched every 8 h, the MCP gateway on a free port) is written first, and the record is seeded before the hub starts, by the asks core reading that file, so the seeded asks wait for the next batch: sessions A and C, asks of A and of C, a task in C's thread with three claims (one with a verdict keyed to revision 0 of a document whose ID is a fresh ULID, the shape `deep_show` takes), and an open item on that task with its waiver ask, raised with no session.

After each append, the test waits for it on the hub's event stream, lets the hub settle (`rows.read` until the log's head stops moving), and copies the record (an SQLite backup, with the evidence folder beside it). It starts a second hub afresh on that copy, at the live hub's clock, lets it settle, and reads its record. The newest `session.state` of every session (state and cause) and every row of the `rows` table (order and row) must be the same in both. A difference fails the test, naming the append, the first session that differs and both readings.

## Wrong program

`twins/touches-own-session-only` makes the hub's appends touch only the session they were made in: no names an event carries lead to other sessions, and `deep off`/`deep on` read no session. The first test fails on it: the batch's asks get no rows live, and a fresh hub's whole pass gives them, so the failure names session A and the `ask.batched` append.

## How to run

```sh
npm ci
npm run build --workspaces
cargo build --locked --bin deep-show
npx vitest run tests/acceptance/3389-redraft2-63db82fc/
```

It needs Node 24, the built CLI and hub (`packages/cli/dist/main.js` and the packages it loads), the hub's canvas core (`deep-show`, for the stale verdict's new revision) and `git`. No deep-hook binary: hooks reach the hub over its socket through `tests/acceptance/26`'s agent stand-in. It starts about sixteen hubs, one at a time beside the live one, each in its own temporary home, and one MCP gateway on a free local port.
