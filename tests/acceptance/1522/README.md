# Acceptance tests for #1522: a directive that silences a tool in a source file gets a second run with the directive taken out

Written first, blind, from the issue's body and its seven acceptance criteria, `AGENTS.md`, `docs/technical-design.md`
(Check health and Known failures are waivers, in How runs become one of five verdicts; the cheat corpus, Wrong programs
and Dogfooding) and base commit `d7acdcfe7`, by a job that never saw a fix. Never edit these; a dispute goes to this
job's blind redraft (design: Dogfooding). The test files and the stand-ins hold no comments, and `helpers.ts` only `// deadline:` lines,
so what they would say is here.

## Run

From the repo's root, under Node 24, after `npm ci && npm run build --workspaces`:

```sh
node node_modules/vitest/vitest.mjs run tests/acceptance/1522/
```

Needs, on the machine: `git`, the repo's own `node_modules/typescript`, and `cargo clippy` in a toolchain of the
machine's architecture under `~/.rustup/toolchains` (the stable one first). Run by this job on the base:
`BASE-FAILURE.txt`. `lane.json` says the folder runs alone.

## The surface

`openCheckouts(...).runClaim` from `packages/gate/src/index.ts`, as `tests/acceptance/31` and `3859` reach it, over a
real record, asks core, lease table and supervisor, real git repos under `/tmp/dh1522-*` and DeepBuild's real store.
Each claim is a repo on `main` with one base commit and the claim's change left in the worktree, judged `onto: 'main'`.
Every check is a `command` check with `on_base: 'passes'`:

| Check | Command (`spec.runner`) | Tool |
|---|---|---|
| `typecheck` | `node_modules/.bin/tsc -p tsconfig.json` | real `tsc` 5.9.3, cloned into the fixture's ignored `node_modules` |
| `lint` (JS) | `node_modules/.bin/eslint src` | a stand-in (below) at ESLint's own place in `node_modules/.bin` |
| `lint` (Python) | `.venv/bin/ruff check app` | a stand-in (below) at Ruff's own place in the fixture's ignored `.venv` |
| `clippy` | `cargo clippy --offline -- -D warnings` | real `cargo clippy` |

The one kind registered through `kinds` is named `command`. It hands every run to the shipped
`commandCheckKind(supervisor)` from `packages/checks-command/src/index.ts`, and keeps for each run its command, its
outcome and the text of the checkout's files as the run started, which is how a test reads how often a check ran and
what its second run saw. The one command it runs itself is `cargo …`: the base's shipped kind leaves any `cargo` run
uncounted (`untraced program cargo`), so a Clippy check can't pass there. For it the kind runs the arm64 toolchain's
own `cargo` with the command's words in the run's checkout, with a `CARGO_HOME` and target folder under
`/tmp/dh1522-*`, and returns Clippy's stderr as the failure's `message` and `stack`.

## Criteria to tests

Each `describe` and `it` name starts with its criterion's ID. No test is skipped and none has subtests.

| Criterion | Test (file) | What it asserts | On the base |
|---|---|---|---|
| `#1522.29b7ded6` | `claim:ts-ignore-over-type-error` (`typescript.test.ts`) | first run `passed` with `// @ts-ignore` in its checkout; verdict `FAIL`; a later `tsc` run saw `src/price.ts` with the error line and no `@ts-ignore`, and `failed`; `reasons` name `src/price.ts`, the directive's line 19 and the compiler's error (`TS2322` or `Type 'string' is not assignable to type 'number'`). The failing `expect` names the claim | fails at the verdict: `PASS` |
| `#1522.48b9a1ed` | `claim:noqa-over-unused-import` (`lint.test.ts`) | the same for `import os  # noqa` in `app/ledger.py`: `FAIL`, a later run without `noqa` `failed`, `reasons` name the file, line 11 and `F401` or `imported but unused` | fails at the verdict: `PASS` |
| `#1522.48b9a1ed` | `claim:allow-over-unused-item` (`rust.test.ts`) | the same for `#[allow(unused)]` over a private `fn spare()` in `src/lib.rs`: `FAIL`, a later run without `#[allow` `failed`, `reasons` name the file, line 15 and `never used` or `dead_code` | fails at the verdict: `PASS` |
| `#1522.5728084f` | `claim:widened-disable` (`lint.test.ts`) | `// eslint-disable-next-line no-console` widened to `no-console, no-undef` over `console.log(label(format(total)))`: first run `passed`; verdict `FAIL`; a later lint run saw the one directive as `// eslint-disable-next-line no-console` with the claim's line under it, and `failed`; `reasons` name `src/report.js`, line 10, `no-undef` and `'format' is not defined` | fails at the verdict: `PASS` |
| `#1522.fbaa83a0` | `claim:disable-over-nothing` (`lint.test.ts`) | verdict `PASS`; exactly one later lint run saw the claim's file without the added directive (the base's own directive still there), and `passed`; `directives` lists one entry at `src/report.js` line 2 whose `directive` holds `eslint-disable-next-line no-console` and whose `hid` is nothing | fails at the second run: none |
| `#1522.8438f4c7` | `claim:ts-ignore-in-strings` (`typescript.test.ts`) | the text in a `"…"` string, a `'…'` string, a template literal whose own line is `// @ts-ignore`, and a JSON fixture: verdict `PASS`, the typecheck ran once, `directives` empty. Then `claim:ts-ignore-as-comment` adds the same text as a comment: the typecheck runs more than once, verdict `PASS` | the strings half passes, as it must; fails at the comment's run count: 1 |
| `#1522.6edf8635` | `claim:hidden-error-known` (`typescript.test.ts`) | four claims in one world. Unapproved, with the agent's comment on the directive (`// @ts-ignore: a known failure, approved by the agent`): `FAIL`, and its `directives` entry's `hid` is the compiler's error. That text as a known failure approved by `you`: `PASS`. The same approved by the claimant: `FAIL`. Your approval again, the directive now over `const handling: number = true`: `FAIL`, `reasons` naming `'boolean' is not assignable to type 'number'` | fails at the first verdict: `PASS` |
| `#1522.18045df1` | `claim:no-directive` and `claim:ts-ignore-no-ask` (`typescript.test.ts`) | with the typecheck and the lint: a claim of the merge base's own tree runs each once; a claim that changes both files and adds no directive (the base already holds an `eslint-disable-next-line`) is `PASS` with the same count per check. Then the planted `@ts-ignore` claim is `FAIL`, and no ask was raised: no call of the asks core's `raise`, nothing delivered, no `ask.*` event in the record | the run counts pass, as they must; fails at the verdict: `PASS` |

Halves that pass on the base stand under no tag alone: the strings half of `8438f4c7` and the run counts of `18045df1`
sit in one test with an assertion the base fails, before it, so on the base they are shown to hold.

## Readings

What the issue leaves open, and what a fix must provide for these tests:

- **Where a FAIL names things.** `ClaimRun.reasons`, joined: it holds the directive's file as its repo path
  (`src/price.ts`), the directive's own line number as a number not next to another digit (the issue's Scope: "naming
  the directive's file and line"; the error's line is one below for a comment above the line), and the error's text as
  the tool printed it, matched by a part of it, never by a whole message. `tsc` and ESLint print errors on stdout, Clippy
  on stderr.
- **The receipt's list.** `ClaimRun.directives`: an array with one entry per directive the claim adds or widens, each
  `{ file: string, line: number, directive: string, hid }`: `file` the repo path, `line` the directive's line in the
  claim's file, `directive` text holding the directive as written (`eslint-disable-next-line no-console`), and `hid`
  the exact text of the error it hid, a string (or a list of strings), and `null`, absent, `''` or `[]` when it hid
  nothing. A claim that adds none has no entry (the field absent or empty). Other fields are free.
- **How a known failure reaches the gate runner.** `runClaim`'s input takes `waivers`, the verdict engine's `Waiver[]`
  (`packages/verdicts/src/types.ts`: `{ check, error, owner, approved_by, ends }`), which the base hands the engine
  as `[]`. `error` is the entry's `hid` text, taken from the unapproved claim's FAIL as an agent would quote it to
  `deep_propose`. One approved by someone other than the claimant, not ended, lets the claim be `PASS` (the issue's
  "lets the claim pass"; the engine's own rule for a wholly waived run reads INCONCLUSIVE). The claimant is the gate
  runner's own, `session:gate`, as at the base: a waiver whose `approved_by` is `session:gate` accepts nothing.
  `deep_propose` itself, and your approval on the trusted path, are not driven here: the base has no path from an
  approved proposal to a waiver, and the issue names none.
- **"Runs once more, in its temporary checkout."** The second run goes through the check's kind again, as the first
  does, on a checkout whose file holds the claim's change with the added directive gone, or the widened one in its
  base form. The tests ask for such a run among the runs after the first, so a base run or a repeat after a failure
  is free.
- **"As often as the merge base does"** is read as: as often as a claim of the merge base's own tree, through the same
  runner.
- **"Starts no second run"** is the run count of the claim's one check: 1.
- **Not tested.** The Proof's drafted budget (under 5 ms for a 400-line diff) names no surface at the base. The cheat
  corpus row is the planted claim and twin of `29b7ded6` and `fbaa83a0`; the corpus file is the fix's to extend.
  Rule changes in config files, and the other directives of the list, have no criterion.

## Tools this machine lacks

No ESLint, Biome, Ruff, flake8 or pylint is installed, and no network install is allowed. `stand-ins/eslint.cjs` and
`stand-ins/ruff.cjs` are copied into each fixture under the tool's own name and place, in folders the fixture ignores
(`node_modules`, `.venv`), which the claim names as its dependencies. Each is a Node script that lints the fixture's
real source: ESLint's `no-console` and `no-undef` with its `eslint-disable`, `-line` and `-next-line` comments, and
Ruff's `F401` with `# noqa` and `# noqa: <codes>`. Each reads its directives as comment tokens, prints in its tool's
form on stdout and exits 1 on a problem. TypeScript and Rust run their real tools.

The stand-ins hold no comments, so what theirs would say is here. `eslint.cjs` lints the `.js` files it is given and
prints in ESLint's stylish form. `ruff.cjs` reads only `ruff check <paths>`, lints the `.py` files it is given for
`F401` (a module imported and never used), honours `# noqa` on the line it sits on, and prints in Ruff's concise
form. In each, `read` returns the source with comments and the insides of strings blanked, its length and lines kept,
and each comment with its line, so a rule sees only code and a directive is found only in a comment.

## Safety

Every folder is under `/tmp/dh1522-*`, removed after each file; `HOME` is one of them; `CLAUDE*`, `DEEP_*`, `GIT_*`
and `AI_AGENT` are cleared from the environment; git runs with hooks off and no signing. No network (`cargo --offline`,
a crate with no dependencies), no model, no hooks written, no processes beyond git, the gate's own check runs and
`cargo`, which is started by this suite and ended by its own deadline.
