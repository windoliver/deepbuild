# Acceptance tests for #4710: one Return in the box sends its words to the hub once

Written first and blind, at base commit `2c6e26588` (main, Merge pull request #4671), from issue #4710, the design and the
base, before any fix. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding).

## What was read

- Issue #4710 (its body and its one acceptance criterion); `AGENTS.md`; `docs/technical-design.md` (Replica, Dogfooding,
  the proof sections).
- At the base: `crates/deep-app/src/words.rs` (the box, `send`, `steer`), `crates/deep-app/src/hub.rs` (the write
  methods), `crates/deep-replica/src/drive/hubcopy.rs` (`take`: every call the app makes is recorded with its method and
  params, answered as the hub would), `crates/deep-replica/src/drive/see.rs` (the `see` reply's `hub` list);
  `tests/acceptance/1462/helpers.ts` and `list.test.ts` (AC7, Return in the box), `tests/acceptance/4436/verbs.test.ts`.

## The surface

The issue's: a replica, the real `deep-drive` on GPUI's test platform (headless, no GPU), launched on
`tests/acceptance/1462/fixtures/record.events.jsonl` with `tests/acceptance/1462/helpers.ts`'s `Replica`, which builds
`deep-drive` with cargo and drives it over stdin. On session A's page (`session/1462e55a-7c1d-4f3e-9b2a-000000000001`):
a click on `box-draft`, `hello there` typed (`act type`), then either one Return (`act press enter`) or one click on
`box-send`. Two seconds of the replica's clock pass, then the test counts the calls in `see`'s `hub` list made after the
typing that write (1462's `writes`: every method but a read, so `box.read` is left out) and whose params hold
`hello there`, whatever their method (`box.say` or `session.note`). Expected: exactly one.

Before the send the test checks the page opened, the box holds the words and typing alone sent none of them; a miss there
is `BLOCKED:`, not a failure of the criterion. Needs macOS (`requireMacos`, as 1462 does).

## Criterion to tests

| Criterion | Test (in `send.test.ts`) | On the base |
| --- | --- | --- |
| `#4710.c0501fcd` On a session's page in a replica, a click on `box-draft`, typed words and one Return (`act press enter`) make exactly one hub call for those words, as a click on `box-send` does. | `#4710.c0501fcd: a click on box-draft, "hello there" typed and one Return (act press enter) make exactly one hub call carrying the words` | fails: three calls (BASE-FAILURE.txt) |
| same | `#4710.c0501fcd: a click on box-send, the control, makes exactly one hub call carrying the words` | passes: the issue's control |

The proof of a fix is the merge base: the Return test fails there for the issue's reason, so no twin is needed.

## How to run

In a checkout with `npm ci` done, Node 24 and cargo on PATH:

    node node_modules/vitest/vitest.mjs run --root tests/acceptance/4710 --no-file-parallelism --testTimeout=600000

`lane.json` runs the folder alone: it builds `deep-drive` into `target/` and copies it to the per-user path 1462's helpers
use.
