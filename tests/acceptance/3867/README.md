# Acceptance tests for #3867: `admitOn` rounds a declared peak to 0, or admits on a number that is not finite

Written first, blind, from the issue (its body, its three acceptance criteria and its one trace comment), the design
and base commit `9cfbd1cd7`, by a job that never saw a fix. Never edit these; a dispute goes to this job's blind
redraft (design: Dogfooding). The test file holds no comments (the comment ratchet's ceiling for a new acceptance file
is 0), so what they would say is here.

What this job read: the issue and its trace comment; `AGENTS.md`; in `docs/technical-design.md`, Lease ("And what it
used"), "Fail before, pass after", "Failing on an assertion" and "Proven on the base"; at base,
`packages/hub/src/admission.ts`; for the format, `tests/acceptance/3848`, `3430` and `3218`, `scripts/lanes.mjs` and
`vitest.config.ts`.

## Run

From the repo's root, under Node 24, after `npm ci && npm run build --workspaces`:

```sh
node node_modules/vitest/vitest.mjs run tests/acceptance/3867/admit.test.ts
```

Vitest, not `node --test`: `admission.ts` imports its sibling modules with `.js` specifiers. No hub, no files, no
timers; the property tests are seeded (`0x3867`, 500 runs each).

## The surface

`admitOn(peaks, declared, constant)`, exported from `packages/hub/src/admission.ts`, imported by relative path. The
issue names it, and the trace comment says no public surface of the hub reaches the fault: a spec's `memory_mb` and a
heavy entry's are both checked one layer before it. Each test reads only what the call returns or throws.

## Criteria to tests

All in `admit.test.ts`. Each test's name starts with its criterion's ID: `#3867.` and the first 8 hex of SHA-256 of the
criterion's text.

| Criterion | ID | Tests | On the base |
|---|---|---|---|
| 1. Above 0 and under half a MB, fewer than three clean peaks: 1 MB, from its declaration | `#3867.17715a84` | the issue's `admitOn([], 0.4, 1000)` gives `{"mb":1,"on":"declared"}`; the same with one and with two clean peaks; a property over every declared number in (0, 0.5), 0 to 2 peaks, either class constant | all three fail at their `expect`: the base gives `{"mb":0,"on":"declared"}` |
| 2. `NaN`, `Infinity`, `-Infinity` refused by a throw naming the value | `#3867.0a59c6d5` | one test per value (`it.each`), each with no peaks and with two: nothing is returned, an `Error` is caught, its message contains the value as JavaScript prints it | all three fail at the first `expect` (an admission was returned): `{"mb":Infinity,"on":"declared"}` for `Infinity`, the class constant for `NaN` and `-Infinity` |
| 3. A whole number from 1 as today; no declaration: the class constant | `#3867.f0814caf` | the issue's `admitOn([], 900, 1000)` gives `{"mb":900,"on":"declared"}`; 1 MB, and 900 MB beside one or two peaks; no declaration gives `{"mb":1000,"on":"class"}` and `{"mb":4000,"on":"class"}`; a property over whole numbers 1 to 2,147,483,647; a property over runs that declare nothing | all five pass, as they must: the criterion keeps today's behavior. A planted wrong program proves them (below) |

## How the tests fail

- The refusal is caught by `try`/`catch` and judged by plain `expect`s on the caught value and on what was returned,
  never by `toThrow`, so on the base, where nothing throws, each fails at an `expect` in this file.
- The properties run through `fc.check`, and the test then expects no counterexample, so a failing property fails at
  an `expect` in this file (with the shrunk counterexample in its message), not with fast-check's own `Error`.

## Wrong programs criterion 3's tests are written to fail

Not planted here (twins are another job's): a fix that holds every declaration to 1; one that rounds or caps a whole
number (900 not 900; a large whole number not itself); one that drops `on: 'declared'`; one that refuses a run with no
declaration, or admits it on anything but its class constant; one that reads one or two clean peaks as history.

## Readings

- **"Names the declared value"** is read as: the message contains `NaN`, `Infinity` or `-Infinity`, as `String(value)`
  gives it. No other wording is held. The thrown value must be an `Error`.
- **"Fewer than three clean peaks"** is held for 0, 1 and 2 peaks in criteria 1 and 3, and criterion 2's refusal is
  asked with 0 and 2. Nothing is asked of a run with three or more: the criteria state nothing for it.
- **"Gives `{…}`"** is `toEqual`: those two fields and no other with a value.
- **Left out, as unstated:** 0 and negative finite declarations (the trace comment leaves them as they are); fractions
  of 0.5 and above, the issue's `0.5` among them; whole numbers past 2,147,483,647 (the comment notes a separate
  finding above 4,294,967,295); the error's exact wording.
- **"Its class's constant"** is the third argument; the tests pass the two the design and `CLASS_MB` name, 1000 for a
  check and 4000 for a heavy command.

No `tsconfig.json`, `BASE-FAILURE.txt`, twins or `twins.json` here: nothing was run on this machine by this job, and
the base run and twins are others' to add.
