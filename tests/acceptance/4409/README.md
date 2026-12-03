# Acceptance tests for #4409: deep completions prints zsh, bash and fish scripts from the usage table

Written blind, by a job that read only the issue, the design and the base commit (`b9f09a6bf`); it never saw the
implementing work. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding). The code files carry no comments; what they do is said here.

Each test's name carries its criterion's ID, as `scripts/proof-change.mjs` reads the issue's body:

| AC | ID | File | Tests | Wrong program |
|---|---|---|---|---|
| 1 | `#4409.ee482c9e` | `exits.test.ts` | each of `deep completions zsh`, `bash`, `fish` exits 0 with a script on stdout and nothing on stderr; `deep completions` and `deep completions bogus` exit 2 with the command's usage on stderr | the merge base: no such command, so exit 2 and `Unsupported command` |
| 2 | `#4409.2d9e81d3` | `drift.test.ts` | every command word and `--flag` of `packages/cli/src/main.ts`'s `usage` table is in all three scripts; a line planted in the table as read, and not in the CLI, fails the same check, naming its command and flag for each shell | the merge base |
| 3 | `#4409.e2d81c61` | `syntax.test.ts` | `bash -n` and `zsh -n` pass the printed scripts; `deep --help` lists `deep completions` and its first group is #1814's five lines | the merge base; and the twin `start-here-grows`, which lists `completions` under Start here |
| 4 | `#4409.e75c18d1` | `help.test.ts` | `deep completions --help` prints its usage on stdout and exits 0, and `deep --help` still ends on the exit table | the merge base |

## Surfaces and decisions

- Every test runs the built CLI (`packages/cli/dist/main.js`) as a child process, through #1812's `world` and `deep`,
  in a home #1812's `finished` marks as set up, so no command runs first-run setup. No hub starts and nothing reads
  `target/`.
- The usage table is read from the source text of `packages/cli/src/main.ts`: the single-quoted lines between
  `const usage = [` and its closing `];`. A command word is what leads a line (`off | on` is two); a flag is each
  `--name` before the line's description, which two spaces start.
- A word is in a script when it stands there whole. For fish alone a flag also counts when it is declared the way
  `complete` declares a long option, `-l name`, since a fish script need never spell the two dashes.
- A machine with no `bash` or `zsh` is BLOCKED for the syntax tests, never a pass.
- Criterion 4 is about tests that already exist, which prove themselves by their own runs (`packages/cli/test/`,
  `tests/acceptance/1359`, `1812`, `1814`, `2200`, `3461` and #24's budget). Its tagged test here holds the new
  command to the two rules those suites hold every command to: help prints usage and exits 0, and the exit table.
- `lane.json` keeps the suite out of the parallel block only for the built CLI it runs; it needs no cargo and no hub.

## Run

```sh
npm ci
npm run build --workspaces
node node_modules/vitest/vitest.mjs run tests/acceptance/4409
```

`BASE-FAILURE.txt` holds that run at the base.
