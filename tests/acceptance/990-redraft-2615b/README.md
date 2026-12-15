# Blind redraft for #990's fourth criterion (#990.52974851), from the design of #2615

Written first, by a job that saw only issue #990's text, the design and this checkout at base commit
`6869fe717185dbab528c1179dfb9716aa89a806a` ("Design: OSC 7501 program status in the protocol's own bytes (Part of
#2615)"). The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

The criterion, #990.52974851: "A test program that sends the program-status query and then reports working, blocked and
done shows those three readings on its session's row in order, and the session's state and verdict don't change because
of them; a planted reading that sets the state fails, naming the reading".

## What was read

- Issue #990 (all of it: scope, eight criteria, proof, depends on #402).
- `docs/technical-design.md`: Stream and raw input and What each agent gives us (the issue's links); under "Hooks are
  evidence, not a state machine", the bullet "Program status" and the subsection **Program status**, which gives the
  protocol's bytes (revision 0.4): a report is `ESC ] 7501 ; <pairs> ST` with `key=value` pairs joined by `:`, `state`
  required (`idle`, `working`, `done`, `blocked`, `error`, or `clear`), `kind` (`permission`, `question`, `auth`), `msg`
  and `title` base64 of UTF-8, `app`; the query is `ESC ] 7501 ; ? ST`, answered with
  `ESC ] 7501 ; ? : states=idle,working,done,blocked,error : kinds=permission,question,auth` "written with no spaces and
  ended as the query was ended", and "writes nothing else back"; "A session's row shows each report its terminal keeps
  as a reading: its state, its kind and its decoded `msg`, cut to 200 characters … It sets no state, makes no claim and
  settles no ask … no state, mark or notification is taken from a report."
- `AGENTS.md`; `tests/acceptance/990/README.md`'s "Run them" and "The surface under test" (including its old "OSC 7501,
  the form assumed", which the design now replaces) and `tests/acceptance/990/helpers.ts` (imported); no other file
  under `tests/acceptance/990/`. `tests/acceptance/402/` (README surface, helpers, how `streams.test.ts` and
  `evidence.test.ts` seed a real record and a verdict); `tests/acceptance/28/helpers.ts` (the claim, check and run
  builders `evidence.test.ts` uses); `tests/acceptance/1808/helpers.ts` (how a session's state is seeded with
  `session.attention@2`).
- At the base, to name the surface and the base's failure, not to take expected values: `packages/record` (the
  `session(id)` view: `status` and `readings`, the `session_readings` and `verdicts` projections),
  `packages/verdicts` (`verdict`, `recordVerdict`), `packages/hub/src/rows.ts` (the row shape),
  `crates/deep-show/src/serve.rs` and `crates/deep-canvas-cells/src/emulator.rs` (the OSC 7501 handling at the base).

## What the base already does

The base handles OSC 7501 in the form #990's first draft assumed, not the design's: it answers the query with
`ESC ] 7501 ; working;blocked;done;failed ST`, keeps each report's raw text after `7501;` and writes it to the record as
a `session.reading` ("its terminal's program reports <raw text>"), so a `msg` stays base64 and is never decoded. Its
`planted` setup already takes `status_sets_state` (a reading that also appends a `session.attention` setting the state).

## Run it

```sh
npm ci                                   # once, if node_modules is missing
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/990-redraft-2615b --no-file-parallelism
npx tsc -p tests/acceptance/990-redraft-2615b/tsconfig.json
```

The file builds `deep-show` once (`cargo build --locked --bin deep-show`, through #402's `useShow`) and fails both tests
when the build fails. Each test starts `deep-show serve` against a real SQLite record it made, and through it a real Node
program on a real PTY (990's `status` program: a HOME of its own under `/tmp/dh402-*`, a minimal PATH, no network);
every process is stopped by the PID `serve` reported or by `serve` when its stdin closes. `lane.json` runs the folder
alone (real PTYs, a panel host, a cargo build into this checkout's `target/`). A run with `--root` may leave Vitest's
cache in this folder's `node_modules/.vite`; delete it. Two `serve` runs of a few seconds each; well under 20 minutes
after the build.

## The surface under test

Everything goes through `deep-show serve` as #402's README and #990's README ("The surface under test") define it, with
no addition:

- The setup's `record: path` (an existing SQLite record in @deepbuild/record's format) and `sessions` (#402's
  `sess-alpha`); `terminal_open` with `"session": "sess-alpha"` instead of a panel, its program on a real PTY.
- Program-status readings are written to that record as `session.reading` events of that session, so
  `record.session("sess-alpha").readings` (after `rebuild()`, a replay of the log) is what the session's row shows, in
  order. The session's state is `record.session(id).status`; its verdicts are the record's `verdicts` table.
- The setup's `planted` takes `status_sets_state`: each program-status reading also sets the session's state. The
  implementer keeps it working with the design's report form (`state=…` pairs).

## The test

`status.test.ts`. The record is seeded before `serve` starts: `sess-alpha`'s state is `stuck` (a core
`session.attention@2`, a state no report's word maps to), and one PASS verdict from the verdict engine (`verdict` and
`recordVerdict`). The program sends `ESC ] 7501 ; ? ESC \`, waits up to 2 s for the answer, then sends 400 ms apart:

1. `state=working:app=claude-code`
2. `state=blocked:kind=permission:app=claude-code:msg=<base64 of "waiting on your review of the plan">`
3. `state=done:app=claude-code:msg=<base64 of "all checks ran">`

each as `ESC ] 7501 ; <pairs> ESC \`.

| Test (criterion `#990.52974851`) | Passes when | Fails on the base | Fails on the planted fault |
|---|---|---|---|
| a program that sends the program-status query, then reports working, blocked and done, gets the answer, and its session's row shows the three readings in order while its state and verdict stay as they were | the program reads exactly `ESC ] 7501 ; ? : states=idle,working,done,blocked,error : kinds=permission,question,auth ESC \` (no spaces) and nothing else; the session's readings holding a state word are exactly three, the first holding `working`, the second `blocked`, `permission` and "waiting on your review of the plan", the third `done` and "all checks ran", none holding `msg=` or a msg's base64; no `session.attention`, `session.state`, `session.end`, `session.gone`, `verdict.*` or `ask.*` event follows the seed, the status is still `stuck` and the `verdicts` table is unchanged | at the answer: the base answers `ESC ] 7501 ; working;blocked;done;failed ESC \` ("the program-status query's answer: the program read …"); and at the readings: the blocked and done readings hold the msg's base64, not the decoded text | (not run on it) |
| a planted reading that sets the session's state (status_sets_state) fails, naming the reading | the same run with `planted: "status_sets_state"` yields at least one state-or-verdict problem, the first beginning "the reading" and naming the `working` report's reading (the first one, since `stuck` is no report's state) | passes at the base, whose `status_sets_state` appends a `session.attention` after each reading | this test is the proof that the check catches it: if the planted fault set no state, or the check named no reading, it fails |

The planted fault, named: **`status_sets_state`** (deep-show serve's setup `planted`): each program-status reading also
sets the session's state (it appends a `session.attention` whose state comes from the report). The first test's third
assertion ("the readings change neither the session's state nor its verdict") is the one that fails on it, naming the
reading that came with the state change, the `working` report's; the second test runs it and asserts exactly that.

Expected failure at the base for the first test: `the program-status query is answered as the design gives it`,
naming "the program-status query's answer" and showing the base's `working;blocked;done;failed` answer.
