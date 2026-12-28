# Blind redraft of #1348's suite after #3418

A blind redraft (AGENTS.md, Proof; design: Dogfooding) of the whole of `tests/acceptance/1348/`, written at base
`af1cb047c` (origin/main), which holds #3418's first part (PR 4778) and the first draft. The job saw no #3418 branch,
pull request, session or open work. The first draft is not edited; this folder stands beside it.

## What was read

- **The issues**: #1348 (closed): its problem, Scope, four criteria and Proof. #3418 (open): its table of the words
  the two lists share, its Scope ("Finished and stuck each keep one meaning on screen") and its criteria.
- **The design** for both: States people see (the state table, where `finished` is "a session whose turn stopped with
  no claim to judge", and What a person reads on a plain surface, where `finished` reads "As it is"), the "One input"
  and "The project page" bullets (one list of plain words kept in the repo, a lane failing a listed word, detail views
  keeping the real names), and What version 0 builds. **AGENTS.md.**
- **The first draft**: its README (the contract), `BASE-FAILURE.txt`, `helpers.ts`, `plants.test.ts`,
  `fixture.test.ts`, `tsconfig.json` and `fixtures/trace.txt`.
- **The base's `contracts/plain-words.json`**, which maps `landed` and `merged` to "added to the project", and
  **`scripts/lanes.mjs`**, for the `plain words` lane's entry in `checks`.

## Why a redraft

The first draft pins, in `helpers.ts`, `landed` → `finished` (the example in #1348's Scope), and its `words()` throws
when the repo's list maps any of its four pinned words otherwise. #3418 found that `finished` meant two things on one
screen: the state word for a session whose turn stopped with no claim, which States people see keeps "as it is" on
every surface, and the plain word for a landed or merged change. It gave the state word its meaning back and gave
landed and merged their own plain word, "added to the project", which the base's list holds. So on a correct program
every test of the first draft fails at `words()`, before its criterion is read: `plants.test.ts` fails three, and
`fixture.test.ts`'s `beforeAll` throws and skips three. None of those failures says anything about #1348's criteria.

## What changed, and what was kept

- **Changed: the plain word for `landed`.** `EXPECTED.landed` is "added to the project", the word #3418 chose and the
  base's list gives. Nothing in this folder treats `finished` as landed's plain word. The other three pinned words
  (`issue` → task, `verdict` → result, `session` → agent at work) and the eight words the list must map are the first
  draft's.
- **Changed: no comments.** AGENTS.md asks test files to carry none; what the first draft's comments said is here and
  in the first draft's README, and every name, title and failure message is the first draft's.
- **Changed: the trace is read from `../1348/fixtures/trace.txt`**, the first draft's file, not a copy, so the two
  suites can't drift apart on the planted failure.
- **Kept, word for word:** the criterion tags in every title (`AC1 #1348.d4f7c3ae`, `AC2 #1348.51e3c238`,
  `AC3 #1348.97af66a9`, `AC4 #1348.bf9fc2cc`), the six tests and their titles, the lane run (the `plain words` entry
  of `checks` in `scripts/lanes.mjs`, its commands in order from the repo's root, `DEEP_HUB_PLANT`,
  `DEEP_PLAIN_WORDS_DUMP`, 40 minutes a command, 45 a test), the dump's shape and its whole-shape check, the plants
  (`card-line-pr`, `session-page-line-pr`, `page-shows-trace`), the planted line `PR #12 is ready for review`, the
  failed task `Cart totals`, the plain surfaces (`card`, `page`, `notification`, `end_notice`, `deep`), the tests'
  own matching (whole word, any case, `s`/`es`), the path and code patterns, every judgement and every bound. No
  check was loosened or dropped.

The first draft's README remains the contract for everything here, with one line changed: its contract 1 now reads
`landed` → `added to the project`, in place of `landed` → `finished`. Its "Criterion to tests" table and its
"Disputes and assumptions" hold for this folder as they are.

## How to run

As the first draft: with Node 24.22 first on `PATH`, `npm ci`, and whatever the lane itself builds (its own commands):

```sh
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/1348-redraft-3418
node node_modules/typescript/bin/tsc -p tests/acceptance/1348-redraft-3418/tsconfig.json
```

- Four lane runs in all: one with no plant (`fixture.test.ts`, shared by its three tests) and one per plant
  (`plants.test.ts`). Each run may take up to 40 minutes (a first build of `deep-plain-words`); the tests wait 45.
- The lane builds and draws, so the folder runs alone, as `tests/acceptance/1348/` does on `scripts/lanes-lists.mjs`'s
  `alone` list. The first draft has no `lane.json` and this folder adds none; whoever lands it says how it runs alone.
- The first draft's run at its base was on macOS, and this folder runs where it does; neither carries a platform gate.
- Every run gets a fresh temp file for its dump, removed after. The tests start no hub, touch no home and kill nothing.
- Vitest writes `node_modules/.vite/` under `--root`; delete it before committing.

This job ran nothing: no build, no install and no lane run were granted. The files were read for their syntax only.
