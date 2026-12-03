# #1456.f70bc414: an earlier record, replayed, keeps the merge base's states

A blind redraft of the acceptance test for issue #1456's criterion "A record written before this change, replayed,
gives the same states as the merge base" (`#1456.f70bc414`). It was written from the issue, the design (One event log,
with tables built from it; States people see) and the base commit `5a45d96cc` only, without reading the issue's own
suites under `tests/acceptance/1456*`.

## What it proves

`replay.test.ts` writes a record the way the hub wrote one before reading codes: through the real record
(`@deepbuild/record`'s `openRecord`, a SQLite file in a temp folder), eight sessions with their hooks' prompts and
stops and the core's `session.reading@1` events, which carry words and no code. The readings use the words the merge
base matched to decide a state (issue #1456: `LIKE '%watch-only%'`, `'DeepBuild denied % and it ran anyway%'`,
`'Waiting on its monitor%'`, `'Interrupt:%'`, and the hooks-can't-run and can-run-again prefixes), plus a plain reading
that decides nothing.

The record is closed, opened again and replayed (`rebuild()`, which drops every projection and replays the log), and
each session's state is read through the hub's one state reading, `sessionStates` in `packages/hub/src/status.ts`,
the function every surface reads (design: States people see).

Each session's expected state is the one the merge base gave it from those words:

| Session | Its readings | State |
|---|---|---|
| hooks-cant-run | hooks can't run (watch-only) during a turn | stuck |
| hooks-run-again | hooks can't run, a stop, then hooks can run again | finished |
| monitor-waiting | a stop, then waiting on its monitor | working |
| monitor-ended | a stop, waiting on its monitor, then its monitor ended | finished |
| interrupted | a stop, then `Interrupt:` | finished |
| watch-only | a watch-only line during a turn | working |
| denied-ran-anyway | a stop, then a denied call that ran anyway | finished |
| plain-reading | the contracts' `session.reading@1` fixture during a turn | working |

The test fails naming each session whose state moved. It reads BLOCKED if the record does not hold exactly the
fixture's readings, all at version 1 with no code.

## Twins

Each is a planted wrong program in `packages/hub/src/reading-codes.ts`, the one table that reads earlier records'
words, under which a replay of this record gives a session another state:

- `cant-run-read-as-watch-only`: hooks-can't-run words read as a plain watch-only line, so hooks-cant-run reads working.
- `run-again-read-as-other`: hooks-can-run-again words read as nothing, so hooks-run-again stays stuck.
- `monitor-waiting-read-as-other`: waiting-on-its-monitor words read as nothing, so monitor-waiting reads finished.
- `monitor-ended-read-as-other`: monitor-ended words read as nothing, so monitor-ended keeps working.
- `earlier-words-unread`: a reading with no code is read as no reading at all, so hooks-cant-run and monitor-waiting move.

## Running it

Needs the workspaces built (`npm run build --workspaces --if-present`) so `@deepbuild/*` imports resolve; no
deep-hook, cargo build, hub or network is needed. Then:

```
npx vitest run tests/acceptance/1456-redraft3-f70bc414/
```

It shares lanes with other suites: its record lives in its own temp folder, removed after the test.
