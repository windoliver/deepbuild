# Blind redraft of #546.73b1f110 at #5771's load units

A blind redraft of one criterion of #546 (AGENTS.md, Proof; design: Dogfooding). The job saw only the issues, the
design and the base commit `30da505367` (PR 6242: main `b46c5d447e` plus #5771's load units, ADR 0113). It opened no
folder under `tests/acceptance/` whose name starts with 546, 212, 275 or 959, no `known-failures/`, and no history or
branch of those paths. The implementing agent doesn't edit these files.

## Why

#5771 (ADR 0113) charges a scalar load 5 fuel units, where it charged 1, and a vector load 6 to 14. A test of this
criterion compared a step's exact fuel with a recording made at the old units, so it stopped matching. This folder
tests the criterion again from the bake's own fuel and the ceilings `deep_kinds` publishes, and records the fuel
afresh at this base for the one clause that needs a recording.

## The criterion

`#546.73b1f110` is the hash of the wording #546 held until its edit of November 10, 2026:

> With on [app, web], a step whose fuel lies between the figure class's web and app step ceilings passes on the app
> and fails on the web, naming the step, the host web and the ceiling, from the bake's fuel alone and the same on
> macOS and Linux; a piece whose steps all fit both ceilings reads BLOCKED on the web until the player's timed run,
> and a planted logic.budget that passes the web part from fuel alone reads PASS and fails, naming the host

The issue's body now says "the data view class's" in place of "the figure class's" (`#546.232a6e07`). This redraft
is of the id it was asked for, so its piece is a figure.

## What was read

- Issue #546 with its comments and edit history, #5771 and #5364, as of December 22, 2026.
- The design, by name in `docs/canvas-primitives.md` since #546 is closed and `design-section.mjs --issue 546` reads
  BLOCKED: Logic: work across steps, Logic: step blocks, Logic: sandbox, Check input: logic kinds. ADR 0107 (units
  re-derived on the Mac18,1 record) and ADR 0113 (loads in the fuel). `crates/deep-logic/metering.json`. AGENTS.md
  and GLOSSARY.md.
- The base, for surfaces only: `crates/deep-logic/src/main.rs` (`--planted`), `lib.rs` (`about`, `bake`, `budget`:
  what each takes and returns), `bake.rs` and `world.rs` for a bake's step rows, `planted.rs` for the planted
  name, and `crates/deep-logic/src/budget.rs` to place the twins' lines. `tests/acceptance/3442/` and
  `tests/acceptance/5771/` for the house form of a folder, a driver and a piece.

## Where the expected values come from

Nothing here holds a fuel count or a ceiling as a constant.

- **The ceilings** are read from `deep-show run` with `{"call": "deep_kinds", "op": "step_ceilings"}`. On the
  record's one reading the figure class's app and web ceilings at 30 and 60 Hz are both the fuel budget's cap, so no
  step lies between them there. The driver takes the lowest published rate at which the figure's web ceiling is
  below its app ceiling, which is 120 Hz at this base.
- **The program** (`programs.ts`, `searchInShares`) is written as WebAssembly bytes. Each step loads how many steps
  it has run from its memory, loads that step's share from a table, and runs that many rounds, each an `i32.load`
  added to its count; so its fuel is mostly memory loads, the instruction #5771 moved.
- **The size of the heavy share** comes from two bakes at 1,000 and 2,000 rounds: the fuel a round and the rest of
  the step follow from the bake's own fuel, and the share is the largest whose step fits the target. The target is
  the midpoint of the two ceilings for the step between them, and the web ceiling itself for the piece that fits. A
  later change of units moves the share, not the test.
- **The step** the failure must name is the one the bake spent the most fuel on, read from the bake's step rows.

## Criterion to file to test

| Clause | File | Test |
| --- | --- | --- |
| A step between the ceilings passes on the app and fails on the web, naming the step, the host web and the ceiling, from the bake's fuel alone | `web-ceiling.test.ts` | `#546.73b1f110 with on [app, web], a figure's step whose bake fuel lies between the web and app step ceilings deep_kinds publishes passes on the app and fails on the web alone, naming the step, the host web and the ceiling` |
| The same on macOS and Linux | `web-ceiling.test.ts`, `recorded.json` | `#546.73b1f110 the bake's fuel and the web failure are the same on macOS and Linux: both equal the recording made on Linux at #5771's load units` |
| A piece whose steps all fit both ceilings reads BLOCKED on the web until the player's timed run | `web-ceiling.test.ts` | `#546.73b1f110 a figure whose steps all fit both ceilings, its busiest sized to the web ceiling, passes on the app and reads BLOCKED on the web with one ask, never PASS from fuel alone` |
| A planted logic.budget that passes the web part from fuel alone reads PASS and fails, naming the host | `web-ceiling.test.ts` | `#546.73b1f110 the planted logic.budget that passes the web part from fuel alone reads PASS on the piece that fits, and fails this criterion, naming the host web` |

"From the bake's fuel alone" is held by the first test's comparison: the failure's fuel is the bake's fuel for that
step and its ceiling is the published one, and `logic.budget` is given nothing but the piece, so no timing enters.

## The recording (`recorded.json`)

`record.mjs` wrote it at this base, `30da505367`, on Linux aarch64 (the Spark), from the debug `deep-logic` and
`deep-show` built there: the rate, the shares, the bake's fuel a step and `logic.budget`'s failures on [app, web].
The second test bakes the recorded shares on whichever platform it runs on and compares, so a Mac run that passes
shows the same fuel and the same failure as Linux. It is the one test here that a later change of units fails; it
then needs a fresh recording by a redraft, as this one is.

## Planted twins

`twins.json` maps the criterion to two twins, each one wrong line of `crates/deep-logic/src/budget.rs`.

| Twin | The wrong line | Fails |
| --- | --- | --- |
| `web-held-to-app-ceiling` | Each host's steps are held to the app's ceiling, so a step between the two passes on the web | The first test, which reads BLOCKED where it must read FAIL, and the second, whose failures are empty |
| `web-passes-from-fuel` | The web never asks for the player's timed run, the fault the criterion names, built in | The third test, which reads PASS where it must read BLOCKED |

The fourth test runs the binary's own `--planted budget_web_passes_from_fuel` and holds that the judge of the third
test fails it, naming the host web.

## Run it

The suite builds nothing. A missing binary reads BLOCKED.

```sh
sh scripts/lease cargo build --locked --bin deep-logic --bin deep-show
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --no-file-parallelism --reporter=verbose tests/acceptance/546-redraft-5771/
```

`DEEP_BIN_DIR` names another folder holding the two binaries. `RUNS.txt` holds the run at the base and each twin's.
