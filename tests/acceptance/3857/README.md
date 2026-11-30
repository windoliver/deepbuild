# Acceptance tests for #3857: the masked-exit list misses three forms the design names

Written first, blind, from issue #3857 (its account and its four acceptance criteria), the design and the base commit
`9cfbd1cd7` (origin/main when this job started), by a job that never saw an implementation; none exists at the base,
and no other worktree, branch, pull request, session note or memory folder was read. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

This job read and wrote files only. It ran no test, no type check and no git command; the base run is another job's.

## What was read

- **The issue**, saved for this job. A criterion's ID is the first 8 hex digits of the SHA-256 of its text; the four
  IDs were given to this job in the issue's order, and every test's name starts with the ID of the criterion it serves.
- **The design**: `docs/technical-design.md`, Check health (the sentence starting "The list also names") and "Who
  drafts it". `AGENTS.md`, Proof.
- **The base, for surfaces and conventions only**: `packages/gate/src/index.ts` (the gate's public entry, which
  exports `maskIn`), `packages/gate/src/mask.ts`, and the suites `tests/acceptance/1860/` (a suite that imports the
  gate's entry) and `tests/acceptance/3827/` (README and `tsconfig.json`).

## Run them

Node 24 first on `PATH`; `npm ci` once. The test imports the gate's sources through its public entry, starts no
process, writes no file and waits on nothing.

```sh
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3857
node node_modules/typescript/bin/tsc -p tests/acceptance/3857/tsconfig.json
```

A `--root` run leaves Vitest's cache in `tests/acceptance/3857/node_modules/.vite`; delete it.

## The surface

One: `maskIn(command: string): string | null`, imported from `../../../packages/gate/src/index.ts`. The issue names
`maskIn`; nothing else is reached. Every command string is the issue's own.

## Criteria to tests

All four tests are in `mask-forms.test.ts`.

| Criterion | Test | What it asserts |
|---|---|---|
| `#3857.f1123c11` | `#3857.f1123c11 a trap whose quoted action exits reads as masked, and one whose action exits nothing reads null` | `maskIn` of `trap 'exit 0' EXIT && npm test` and of `trap "exit 0" EXIT && npm test` is not null and matches `/^trap/`; `maskIn` of `trap 'rm -rf tmp' EXIT && npm test` is null |
| `#3857.686a6bd3` | `#3857.686a6bd3 make -i or -k masks wherever the letter stands in a cluster of short flags` | `maskIn` of `make -is test`, `make -ij4 test` and `make -ks test` is not null and matches `/^make -/`; `maskIn` of `make -si test` is `make -si` |
| `#3857.da4a58d8` | `#3857.da4a58d8 a backslash at a line's end carries one command onto the next line` | `maskIn` of `npm test \` + new line + `  --reporter=json` is null; of `npm test \` + new line + `\|\| true` is `\|\| true`; of `npm test` + new line + `echo done` is `; echo` |
| `#3857.67a0eb14` | `#3857.67a0eb14 forms outside the three keep the reading they have today` | `npm test \|\| true` reads `\|\| true`; `trap exit EXIT && npm test` reads `trap exit`; `make -si test` reads `make -si`; `make -k test` reads `make -k`; `vitest run; echo done` reads `; echo`; `npm test`, `make -j4 test`, `make -C kit test` and `make -s test` read null |

Where a criterion says "is not null and starts with", the test asserts exactly that and no full mask text.

## On the base (expected from reading `mask.ts`; not run by this job)

| Test | Expected on the base | The assertion that fails |
|---|---|---|
| `#3857.f1123c11` | fails | `maskIn of "trap 'exit 0' EXIT && npm test" is not null`: the reading is null |
| `#3857.686a6bd3` | fails | `maskIn of "make -is test" is not null`: the reading is null |
| `#3857.da4a58d8` | fails | `maskIn of "npm test \\\n  --reporter=json" is null`: the reading is `; --reporter=json` |
| `#3857.67a0eb14` | passes | none: it states what the base already reads |

A test stops at its first failed assertion, so on the base the later clauses of the first three tests are not reached.
From the base's code, each of those later clauses holds there already: the harmless trap reads null, `make -si test`
reads `make -si`, and the `|| true` and no-backslash two-line commands read `|| true` and `; echo`. They guard the
fix from the other side and are why each sits in a test with a clause that fails on the base.

## Tests that need a planted wrong program

- **`#3857.67a0eb14` passes on the base by its nature** (it keeps today's readings), so the merge base proves nothing
  for it. It proves itself only on a planted wrong program: the work with one fault that changes one of its nine
  readings, such as a make pattern that takes `-j4`, `-C kit` or `-s` for a mask, or a line-joining step that drops
  the `; echo` of `vitest run; echo done`.
- The "stays null" and "reads as today" clauses inside the other three tests (the harmless trap; `make -si`; the
  `|| true` and two-line readings) are reached only once the first clauses pass, so a planted program is also what
  shows them failing: a trap pattern that masks every quoted action, or a continuation step that joins lines with no
  backslash between them.

No twin, lane file or `BASE-FAILURE.txt` is written by this job.

## Left open by the issue, and not guessed

1. **The full mask text for the trap and make forms.** The criteria say only "not null and starts with"; the tests
   assert no more.
2. **The indent of a continued line.** The third criterion says "followed by a new line and `--reporter=json`"; the
   issue's account shows the second line indented by two spaces. The test uses the account's string, two spaces
   before `--reporter=json`, as this job was told to. The `|| true` second line has no indent, as the criterion
   writes it. Other white space after a backslash, or a backslash followed by spaces before the new line, is not
   tested.
3. **"Wherever the letter stands in a cluster of short flags."** The criterion gives three commands and no rule for
   what a cluster may hold (which letters take a value, as `-j4` does, or a flag such as `-f` whose value could be
   glued on). No property test is written, since its generator would have to guess that rule; only the three
   commands, and the fourth criterion's `-j4`, `-C kit` and `-s`, are asserted.
4. **What makes a quoted trap action "exit".** Two actions are given (`exit 0` in single and in double quotes) and one
   that exits nothing. An action that exits non-zero, or that only holds the word, is not tested.
5. **The forms the issue calls a design call** (`sh -c '… || true'`, `$(…)`, `find -exec`, `make --ignore-errors`,
   `time !`) have no criterion and no test.

## Files

| File | What it holds |
|---|---|
| `mask-forms.test.ts` | The four tests, one a criterion |
| `tsconfig.json` | The type check, as the sibling suites that import `.ts` carry |
