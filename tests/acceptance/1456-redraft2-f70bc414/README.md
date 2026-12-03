# Blind redraft of #1456's f70bc414 criterion

This folder is a blind redraft of one criterion of #1456 ("A reworded reading changes a session's state: display text is used as logic"):

> A record written before this change, replayed, gives the same states as the merge base

Its tag is `#1456.f70bc414`. It was written from the issue's text, the design sections it links ([One event log, with tables built from it](../../../docs/technical-design.md#one-event-log-with-tables-built-from-it) and [States people see](../../../docs/technical-design.md#states-people-see)) and the base commit `5a45d96cc`, read only to learn the surfaces. Nothing under `tests/acceptance/1456/` or another `1456-*` folder was read.

## What it proves

Before #1456 a session reading was recorded as `session.reading@1`: its words alone, with no code. The merge base decided a session's state by matching those words (`LIKE '%watch-only%'`, `'Waiting on its monitor%'` and the rest the issue names). The test writes such a record, replays it, and checks that every session reads the state the merge base gave it.

- **The record.** `writeOlderRecord` writes a real record (`@deepbuild/record`'s SQLite file) through `openRecord`, with one session per case. Each session has a hook's `session.start@1` and `agent.stop@1`, so its turn has stopped. Then the core's `session.reading@1` events follow, each with only `reading`, worded as the hub wrote them: hooks that can't run (watch-only), hooks that run again, waiting on its monitor, its monitor ended, a denied call that ran anyway, a turn you interrupted, a job folder, and a session with no reading. The test first checks that every reading in the file is `v` 1 with no `code`.
- **The replay.** The record is opened again and `rebuild()` replays the log into every projection.
- **The states.** `sessionStates` from `packages/hub/src/status.ts` reads each session's state from the replayed record. That is the one state reading that `deep status` lists and the hub records as `session.state`.
- **The merge base's states.** These follow from the words the issue names. Hooks that can't run read `stuck`, and once they run again `finished`. A session waiting on its monitor reads `working`, and once its monitor has ended `finished`. Every other reading leaves its session `finished`.

A failure names each session whose state moved, with its ID, the state it read and the state the merge base read.

## Wrong programs (`twins.json`)

Each twin is an exact whole-line change to `packages/hub/src/reading-codes.ts`, the one table that reads an older reading's words as the code they meant:

- `cant-run-read-as-watch-only`: "hooks can't run" reads as a plain watch-only line, so that session reads `finished`, not `stuck`.
- `run-again-unread`: "Hooks can run again" means nothing, so that session stays `stuck`.
- `monitor-waiting-unread`: "Waiting on its monitor" means nothing, so that session reads `finished`, not `working`.
- `monitor-ended-unread`: "Its monitor … ended" means nothing, so that session stays `working`.
- `legacy-words-unread`: a reading with no code is read as no reading at all, so both the `stuck` and the `working` sessions read `finished`.

## How to run

It needs Node 24 and the workspaces' dependencies installed (`npm ci`) and built (`npm run build --workspaces`). It needs no deep-hook, no hub process, no cargo build and no network. It writes one record under the OS temp folder (`d1456r2-*`) and removes it afterwards.

```sh
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/1456-redraft2-f70bc414 --reporter=verbose
npx tsc --noEmit -p tests/acceptance/1456-redraft2-f70bc414
```

The suite has no `lane.json`: it runs in seconds, shares nothing, and can run beside other files.
