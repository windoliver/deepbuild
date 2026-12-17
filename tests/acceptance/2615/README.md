# Acceptance tests for #2615: program status in the protocol's own bytes

Written first, blind, from issue #2615 (its description, Scope, six acceptance criteria and Proof line), the design
sections it links and base commit `6869fe71` ("Design: OSC 7501 program status in the protocol's own bytes (Part of
#2615)"), by a job that never saw an implementation; none existed. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

The six criteria, in the body's order, and their IDs. Every test's name carries its criterion's ID as literal text.

| ID | Criterion | File |
|---|---|---|
| `#2615.7abf9a73` | the query's answer begins `ESC ] 7501 ; ?`, lists the five states and three kinds; main's emulator, planted, fails naming its answer | `reports.test.ts` |
| `#2615.d4221ee6` | three reports read as three readings in order, the second with its kind and "Approve deploy?"; main's reader, planted, fails | `reports.test.ts` |
| `#2615.cde74358` | five listed reports each dropped whole, the record before each kept; a planted reader keeping any one fails naming it | `dropped.test.ts` |
| `#2615.eb5ffff3` | `state=clear:id=a` removes `a` and `a/b`, keeps the root; on exit the `working` record goes and the `done` one stays | `records.test.ts` |
| `#2615.272e397b` | after the three reports the session's state and verdict are unchanged; a planted hub that sets state fails naming the state | `reports.test.ts` |
| `#2615.8db5ebb7` | a real Claude Code session has its query answered and its first report is in the corpus, scrubbed; BLOCKED where it can't run | `live.test.ts` |

## What was read

- AGENTS.md; `docs/technical-design.md`: "Hooks are evidence, not a state machine" with its "Program status"
  subsection (the report's pairs, the five states and `clear`, the three kinds, base64 `msg` and `title`, the limits,
  the records, the query and its answer "written with no spaces and ended as the query was ended", "A reading, never a
  state", "Who sends it"), and "Stream and raw input".
- At the base: `crates/deep-canvas-cells/src/emulator.rs` (the two `"7501"` arms: the query answered
  `ESC ] 7501 ; working;blocked;done;failed`, each report kept whole as a string in `statuses`),
  `crates/deep-show/src/serve.rs` (`Plant`, `record_reading`: a report split on `;` and written as a `session.reading`
  "its terminal's program reports …", and the `status_sets_state` plant that also writes `session.attention`; an unknown
  call answers `{"ok": false, "code": "bad_input"}`), `tests/acceptance/990/` (README, its "OSC 7501, the form assumed",
  `status.test.ts`, `helpers.ts`), `tests/acceptance/402/` (README and `helpers.ts`: `deep-show serve`, `useShow`,
  `withServe`, `cells`), `tests/acceptance/47/README.md` and `adapters/corpus/README.md` (the fixture corpus),
  `adapters/claude-code.facts.json` (`versions`), `packages/record` (`session.reading` → `record.session(id).readings`),
  `packages/verdicts`, `tests/acceptance/28/helpers.ts`.

What the base already does, which these tests don't credit: `deep-show serve` hosts a session's terminal on a real PTY
(`terminal_open` with `session`), writes each OSC 7501 report it sees to the record as a `session.reading` of that
session, answers the query in #990's assumed form, and has a `status_sets_state` plant.

## Run them

```sh
npm ci                                   # once, if node_modules is missing
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/2615 --no-file-parallelism
npx tsc -p tests/acceptance/2615/tsconfig.json
```

Each file but `live.test.ts` builds `deep-show` once through #402's `useShow` (`cargo build --locked --bin deep-show`)
and fails each test when the build fails. `live.test.ts` builds only when `DEEP_2615_LIVE=1`. The tests start
`deep-show serve` with a real record (SQLite, `@deepbuild/record`'s file, the setup's `record`) and, through it, a real
Node fixture program on a real PTY in session alpha's terminal. Each program gets a HOME of its own under
`/tmp/dh402-*`, a minimal PATH and no network; every process is stopped by `serve` when its stdin closes or by the PID
it reported. `lane.json` runs the folder alone. The whole folder takes a few minutes after the build: ten hub runs, the
longest two waiting 2 s for each of two answers.

## The fixture program

`helpers.ts` writes one Node program, the stepper. It reads its terminal raw. For each step it waits for the test's go
file, writes the step's bytes, optionally reads its terminal for 2 s and saves every byte it got, then prints a marker
line `<<step-N>>` and notes the step done; a step may end the program (exit 0). The test waits for the marker on the
terminal's grid (`cells`), so every byte before it has been applied, before it reads the records. All reports are ended
by `ESC \`; the second query by BEL.

## The surface under test

Everything goes through `deep-show serve` as #402's and #990's READMEs define it: the setup line with `sessions` and
`record`, `terminal_open` with `"session": "sess-alpha"`, and `cells`. Readings are read from the record as #990 reads
them: `record.session(id).readings` after `rebuild()`, the new ones after the seeded events, in order; and the raw
`session.reading` events, to wait for them. This suite adds:

- **`{"call": "status_records", "terminal": ID}`** → `{"records": [Record], "answered": n}`. `records` are the OSC 7501
  records the terminal keeps now, in any order: `{"id": string, "state": string, "kind"?: string|null, "app"?:
  string|null, "msg"?: string|null, "title"?: string|null}`, the root record's `id` `""`, `msg` and `title` decoded to
  their text. `answered` is how many OSC 7501 queries the terminal has answered. The call answers for a terminal whose
  program has exited, until the terminal is closed. At the base it answers `bad_input`.
- **Planted faults** (the setup's `planted`; each is right in everything else):
  - `status_query_old_form`: the emulator as on main answers the query `ESC ] 7501 ; working;blocked;done;failed`, ended
    as the query was. `#2615.7abf9a73`'s planted test must see the answer fail, naming `working;blocked;done;failed`.
  - `status_reader_old_form`: main's reader, each report kept whole as one word (`state=blocked:kind=permission:…`) and
    read as main reads it. `#2615.d4221ee6`'s planted test must see the readings fail, naming the reading that holds
    `state=blocked:kind=permission` as one word.
  - `status_keeps_no_state`, `status_keeps_unknown_state`, `status_keeps_deep_id`, `status_keeps_control_msg`,
    `status_keeps_oversize`: a reader that keeps, as a record, the one dropped report its name says (no `state`; a state
    it doesn't know; an `id` past 8 levels; a `msg` whose text holds a control character; a sequence past 4,096 bytes)
    and drops the rest right. Each of `#2615.cde74358`'s five planted tests must see the run fail, naming that report.
  - `status_sets_state` (already at the base, kept with the new reader): the hub also sets the session's state from each
    report. `#2615.272e397b`'s planted test must see the run fail, naming the state set.
- **The fixture corpus** (#47): a program-status recording of a Claude Code session is
  `adapters/corpus/claude-code/<version>/<session>/status.jsonl` beside that session's `session.json` (`agent`
  `claude-code`, its `version`, `surface` `terminal`): one line per OSC 7501 sequence the program sent, in order,
  `{"sent": "<what follows ESC ] 7501 ;, before its end>", "end": "st" | "bel"}`; the query is `"sent": "?"`. Scrubbed:
  every `msg` and `title` value is `c2NydWJiZWQ=`, base64 of `scrubbed`.

## The tests and their expected values

- `reports.test.ts`, one hub run per program (the real one shared by three tests). The record holds alpha's start, a
  permission prompt (its state: waiting) and a recorded verdict. The program sends the query ended by `ESC \` and reads
  for 2 s; sends `state=working:app=fixture`, `state=blocked:kind=permission:msg=QXBwcm92ZSBkZXBsb3k/`, `state=done`;
  then the query ended by BEL and reads for 2 s.
  - `#2615.7abf9a73`: each answer is exactly `ESC ] 7501 ; ?:states=idle,working,done,blocked,error:kinds=permission,question,auth`
    (the design's bytes, written with no spaces) followed by the query's own end, and nothing else came back in the 2 s.
  - `#2615.d4221ee6`: exactly three new readings: the first names `working`, the second `blocked`, `permission` and
    "Approve deploy?", the third `done`; none holds `state=`.
  - `#2615.272e397b`: the readings as above, no state, attention, ask, claim or verdict event about alpha added, the
    session's state still `waiting` and the verdicts unchanged.
- `dropped.test.ts`: the record `state=idle:app=fixture:msg=<before>` first (kept as the root record, msg `before`),
  then the five reports `#2615.cde74358` lists, then `state=done:msg=<sentinel>`. After each listed report the records
  must equal those before it; at the end the row's new readings are only `before`'s and `sentinel`'s. The sequence of
  4,097 bytes is `ESC ] 7501 ; state=working:app=fixture:pad=AAAA… ESC \`, whose only fault is its size (`pad` is an
  unknown key). The id is `a/b/c/d/e/f/g/h/i`.
- `records.test.ts`, `#2615.eb5ffff3`: root `idle`, `a` `working`, `a/b` `blocked` (`kind=question`); after
  `state=clear:id=a` only the root is left; then `w` `working` and `d` `done`; after the program exits, the root and `d`.
- `live.test.ts`, `#2615.8db5ebb7`: see the live run.

## The live run

`#2615.8db5ebb7` fails with a message starting `BLOCKED:` unless `DEEP_2615_LIVE=1` is set, a `claude` binary is found
(`DEEP_2615_CLAUDE`, or `claude` on PATH) and its `claude --version` is one of `adapters/claude-code.facts.json`'s
`versions`. It never passes otherwise. On the reference Mac, a person runs:

```sh
DEEP_2615_LIVE=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/2615 live.test.ts
```

It starts `deep-show serve` and opens alpha's terminal on `claude "Reply with the single word ok."` in the checkout (it
spends a little plan usage, and uses the person's own HOME so Claude Code is signed in; a folder-trust prompt must be
answered once in advance). Within 180 s the terminal must have answered at least one OSC 7501 query from Claude Code
and kept a report as a reading on alpha's row. Then the corpus must hold, for that version, a terminal session's
`status.jsonl` whose first report is scrubbed and has the same `state` as the live session's first reading. The PR adds
that entry from a recorded run (scrubbed as above).

## Expected failures at the base

- `#2615.7abf9a73` (real): both answers are `ESC ] 7501 ; working;blocked;done;failed`, so the test fails naming them.
  Planted: `status_query_old_form` is unknown, so the setup answers `bad_input` and the test fails there.
- `#2615.d4221ee6` (real): the readings are "its terminal's program reports state=working:app=fixture" and so on, each
  report one word, the second without "Approve deploy?". Planted: unknown plant, `bad_input`.
- `#2615.cde74358`: `status_records` answers `bad_input`, so the real test and the five planted ones (whose plants are
  also unknown) fail.
- `#2615.eb5ffff3`: `status_records` answers `bad_input`.
- `#2615.272e397b` (real): the readings are main's one-word readings, so the first expectation fails. Planted: the base
  has `status_sets_state`, but its readings are main's, so "the planted hub reads the reports right otherwise" fails.
- `#2615.8db5ebb7`: BLOCKED without `DEEP_2615_LIVE=1`; live at the base, `status_records` answers `bad_input`, and the
  corpus holds no `status.jsonl`.

These were not run here (the drafting job runs no cargo or timed suites); only `tsc` and the comment and wait ratchets.
