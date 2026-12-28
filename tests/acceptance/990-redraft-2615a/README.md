# #990.52974851, redrafted blind: program status as readings on the session's row, never a state

Written first, blind, for one criterion of issue #990 (terminal input: keys from the program's modes, pastes that can't
end early, answers to the queries programs wait on, and modes reset on exit), at base commit `6869fe71` ("Design: OSC
7501 program status in the protocol's own bytes (Part of #2615)"), by a job that saw no implementation. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

The criterion, `#990.52974851`: "A test program that sends the program-status query and then reports working, blocked
and done shows those three readings on its session's row in order, and the session's state and verdict don't change
because of them; a planted reading that sets the state fails, naming the reading".

## What was read

- The issue's full text (description, Scope, eight criteria, Proof, Depends on #402).
- AGENTS.md; `docs/technical-design.md`: Stream and raw input, Cell grid ("It can never: Become evidence of an agent's
  state"), What each agent gives us, and the limits we design around, its Hooks are evidence, not a state machine list
  (the Program status bullet: "one more signal, never enough on their own for a claim or a verdict") and its **Program
  status** subsection, which gives the protocol's bytes (revision 0.4): a report `ESC ] 7501 ; <pairs> ST` ended by
  `ESC \` or BEL, pairs `key=value` joined by `:`, `state` one of `idle working done blocked error`, `kind`
  (`permission question auth`), `msg` base64 UTF-8; the query `ESC ] 7501 ; ? ST`, answered
  `ESC ] 7501 ; ? : states=idle,working,done,blocked,error : kinds=permission,question,auth` with no spaces, ended as the
  query was, and nothing else written back; "A session's row shows each report its terminal keeps as a reading: its
  state, its kind and its decoded `msg` … It sets no state, makes no claim and settles no ask."
- `tests/acceptance/990/helpers.ts` (imported) and `tests/acceptance/990/README.md`'s "The surface under test" and run
  sections; `tests/acceptance/402/` (README's `deep-show serve` surface, helpers).
- `packages/record/src/index.ts` and `projections.ts` (`session.reading` → `session_readings`, `record.session(id)` →
  `{status, readings}` ordered by log position, `session.attention` setting a session's status, `claim.made` and
  `verdict.made` → `claims` and `verdicts`), `packages/contracts/schemas/session.*` and a seeding example in
  `tests/acceptance/1868-redraft-4688/seed.ts`.

## What the base already does

`deep-show serve` (#402) runs a program on a real PTY in a terminal the hub hosts for a session (`terminal_open` with
`session`). The record keeps `session.reading` events as a session's readings. The base's emulator answers no
program-status query, writes no reading for a report, takes no `record` in serve's setup for readings, and has no
`status_sets_state` plant (an unknown `planted` value answers `bad_input`).

## Run it

```sh
npm ci                                   # once, if node_modules is missing
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/990-redraft-2615a --no-file-parallelism
npx tsc -p tests/acceptance/990-redraft-2615a/tsconfig.json
```

The file builds `deep-show` once with `cargo build --locked --bin deep-show` (#402's `useShow`) and each test starts one
`deep-show serve`. `lane.json` runs the folder alone: it shares PTYs, a panel host and the debug build with the #402 and
#990 suites. Every process is stopped by the PID serve reports, or by serve when its stdin closes.

## The surface under test

As `tests/acceptance/990/README.md` defines it, with the protocol's bytes now taken from the design:

- **The session's terminal in `serve`**: `terminal_open` with `"session": "sess-alpha"` and a `program`; the setup's
  `record: path` (an existing SQLite record in @deepbuild/record's format). Each report the terminal keeps is written to
  that record as a `session.reading` event of that session, so `record.session(id).readings`, after a replay of the log
  (`rebuild()`), is the session's row's readings, oldest first. A reading's text holds its state as a word, and for
  `blocked` its kind and decoded `msg`.
- **The planted fault** (the setup's `planted`): `status_sets_state`, each program-status reading also sets the
  session's state. The test reads the record exactly as for the right program.

The test seeds the record before serve starts: `session.attention` (core) puts `sess-alpha` in the state `waiting`, and
a `claim.made` with a PASS `verdict.made` gives it a verdict. While serve runs it reads the record through an online
backup (`openRecordReader(...).backup`) into a copy, replayed with `rebuild()`, so it never writes the record serve holds.

The program (written by the test into its folder, run with this Node) puts its terminal in raw mode, logs every byte it
reads, writes the query `ESC]7501;?ESC\`, waits at most 2 s for the answer's length, then writes each report only when
the test creates its go file:

| Reading | Bytes | Its reading holds |
|---|---|---|
| working | `ESC]7501;state=working ESC\` | `working` |
| blocked | `ESC]7501;state=blocked:kind=permission:msg=<base64 "waiting on your review"> ESC\` | `blocked`, `permission`, `waiting on your review` |
| done | `ESC]7501;state=done BEL` | `done` |

## The test and its failures

File `status.test.ts`, both tests named with `#990.52974851`:

1. **"… shows the three readings on its session row in order, and the session state and verdict do not change"**: the
   program gets exactly `ESC]7501;?:states=idle,working,done,blocked,error:kinds=permission,question,auth ESC\` and
   nothing else; after each report its reading is the newest on sess-alpha's row within 15 s, and sess-alpha's state
   (`waiting`) and its claims and verdicts (the seeded PASS) are as before; after the last, the three new readings are on
   the row in the order working, blocked, done, and the state and verdict are still unchanged. Every failure names the
   reading.
2. **"… a planted reading that sets the state (status_sets_state) fails, naming the reading"**: the same check run on
   serve with `planted: status_sets_state` must fail on the state, its first such failure starting `the <state> reading
   (<its bytes>)`, while the readings still show (so it fails on the state alone).

Expected on the base `6869fe71`: test 1 fails, since the program's answer log is empty (no answer to the query) and no
reading reaches sess-alpha's row (or, should serve refuse the `record` field or the session terminal, at the setup or
the open); test 2 fails at serve's setup, which answers `bad_input` for the unknown plant `status_sets_state`.

## Planted faults

| Name | What it does wrong | Test that must fail, naming |
|---|---|---|
| `status_sets_state` (serve setup `planted`) | each program-status reading also sets the session's state | test 1's check, run by test 2: "the working reading (…) set sess-alpha's state" (or whichever reading first moved it) |

The implementer adds to `deep-show serve`: the answer to the program-status query, the readings written to the setup's
`record` for a session's terminal, and the `status_sets_state` plant.
