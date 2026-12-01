# #1456.f70bc414: a record written before reading codes, replayed, gives the merge base's states

This folder is the blind redraft of one criterion of issue #1456: "A record written before this change, replayed, gives
the same states as the merge base" (`#1456.f70bc414`). It was written from the issue text, the design sections it links
(One event log, with tables built from it; States people see) and base commit `67cb3031a`. No other
`tests/acceptance/1456*` folder was read.

## What the words mean here

- **This change**: #1456's, under which a session reading carries a closed code beside its words
  (`session.reading@3`'s `code`), and a reading with no code is read through one table of the earlier words.
- **A record written before it**: a record whose `session.reading` events are `session.reading@1`, words with no code,
  as a hub before the change appended them. The test writes it with the hub stopped, through the record core, the same
  way `tests/acceptance/2018`'s seeded worlds are written: each session's `session.start`, a prompt and a stop with no
  claim from its hook, then the core's readings, each `v: 1` with `data: { reading }` alone. It checks the record holds
  exactly those readings as `@1` with no code before going on, or reads BLOCKED.
- **Replayed**: every projection dropped and rebuilt from the log (`rebuild`, the record's own replay, as a restore runs
  it), then read with the hub down: `deep status --json` reads the states from the database (exit 3).
- **The states**: each session's state word in that listing (`word` of its `session:<id>` row).
- **The merge base's states**: the words the merge base gave the same record. Before the change, `status.ts` read these
  readings by their words, the `LIKE` and `startsWith` the issue names (`'%watch-only%'`, `'Waiting on its monitor%'`,
  `'Interrupt:%'`, and the hooks-can't-run and hooks-can-run-again prefixes), so the words the test records are words the
  merge base's hub wrote, and the expected word of each session is the row of the design's state table those readings
  reach: hooks that can't run read stuck; hooks that ran again take that back, so finished; a stop waiting on its
  monitor reads working; that monitor ended, finished; an interrupted turn, finished. These words were worked out from
  the issue and the design, not read from a run: no commit's states are stored. To confirm them, run this file in a
  checkout of #1456's merge base (the first parent of the commit that merged its pull request into main), where the
  hub reads these words natively and the same five words are expected.

| Session | Its readings (words alone) | Merge base's state |
|---|---|---|
| `hooks-cant-run` | `BLOCKED: hooks can't run, … watch-only: …` | stuck |
| `hooks-run-again` | that, then `Hooks can run again: …` | finished |
| `monitor-waiting` | `Waiting on its monitor …` | working |
| `monitor-ended` | that, then `Its monitor … ended: …` | finished |
| `interrupted` | `Interrupt: you interrupted this turn` | finished |

## Files

| File | Holds |
|---|---|
| `replay-before-codes.test.ts` | one test per session, each tagged `#1456.f70bc414` |
| `helpers.ts` | the sessions and their readings, the record writer and the replayed reader |
| `twins.json`, `twins/` | the planted wrong programs |

## Planted wrong programs

Each edits `packages/hub/src/reading-codes.ts`, the one table of earlier words:

| Twin | What it breaks | Test that fails |
|---|---|---|
| `old-words-unread` | a reading with no code is never read through the table | `hooks-cant-run` (finished, not stuck), `monitor-waiting` (finished, not working) |
| `monitor-wait-unread` | the old monitor-waiting words read as no reading | `monitor-waiting` |
| `run-again-as-cant-run` | the old hooks-can-run-again words read as hooks that can't run | `hooks-run-again` (stuck, not finished) |
| `monitor-end-unread` | the old monitor-ended words read as no reading | `monitor-ended` (working, not finished) |

## Running it

Needs the built CLI (`npm run build --workspaces`, for `packages/cli/dist/main.js`); no hub is started and no
deep-hook is run. Then `npx vitest run tests/acceptance/1456-redraft-f70bc414/`. It shares lanes, so it has no
`lane.json`.
