# Acceptance tests for #1522 at the hub: a session's stop is judged with the silencers its claim added taken out

Written first, blind, from the issue's body and its seven acceptance criteria, `AGENTS.md`, `docs/technical-design.md`
(Check health and Known failures are waivers, in How runs become one of five verdicts; Dogfooding) and base commit
`d93ea2a59`, by a job that never saw a fix. Never edit these; a dispute goes to this job's blind redraft (design:
Dogfooding). The folder above holds the earlier blind suite, which enters through the gate package's `runClaim`; this
one enters where a real session's stop does. The test files, `fixtures.ts` and the stand-ins hold no comments, and
`helpers.ts` only `// deadline:` lines, so what they would say is here.

## Run

From the repo's root, under Node 24, after `npm ci && npm run build --workspaces` and `cargo build --locked -p deep-hook`:

```sh
node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/1522/hub/
```

Needs, on the machine: `git`, the repo's own `node_modules/typescript`, the built `deep` CLI and `target/debug/deep-hook`.
Run by this job on the base: `BASE-FAILURE.txt`. The folder runs alone through `tests/acceptance/1522/lane.json`, which
covers it by its path; it has no `lane.json` of its own.

## The surface

A real hub (`deep hub run`, its `HOME` a folder under `/tmp/dh1522h-*`) and one session played through the real
`deep-hook`, as `tests/acceptance/322` and `965` play one: `SessionStart`, a typed prompt that opens a task whose
definition is the handed draft, `Read` and `Write` tool calls that make the claim's change in the session's repo,
`deep_claim` on the session's `deep mcp`, then `Stop`. The hub judges the stop (`stop-judging.ts` into
`gate-runner.ts`); the tests read what it wrote from the record over the hub's socket (`events.read`) and from the
evidence store, and nothing else. No function of the hub or the gate is imported.

Each world is a git repo on `main` with one base commit. Its checks come from the repo's own `.deepbuild/done.yaml`
(`claims.done.checks`, each a `command` check with a 15-minute deadline), in a project the person trusted, so the
record names each by its spec name:

| Check | Command | Tool |
|---|---|---|
| `typecheck` | `node_modules/.bin/tsc -p tsconfig.json` | real `tsc` 5.9.3, cloned into the fixture's ignored `node_modules` |
| `lint` (JS) | `node_modules/.bin/eslint src` | a stand-in (below) at ESLint's own place |
| `lint` (Python) | `.venv/bin/ruff check app` | a stand-in (below) at Ruff's own place in the fixture's ignored `.venv` |
| `clippy` | `node_modules/.bin/cargo clippy --offline -- -D warnings` | a stand-in (below) whose program name is `cargo` |

The task's one requirement is covered by a drafted check, `.deepbuild/checks/ledger.sh` (`node tests/ledger-sums.mjs`, one
assertion that always holds), because a definition's requirement needs a drafted check and the spec's checks cover
none. It runs beside the spec's checks and is never the subject of an assertion. The fixture holds no Vitest or
`node:test` file on purpose: on the base, the runs of one claim plant their controls in such a file at the same time,
and now and then one run's control lands on another's line, which makes the claim `INVALID` whatever it changed.

`judge` in `helpers.ts` is one round: the session writes the round's files, calls `deep_claim`, and stops. It waits
until the stop is held, every run started since for a claim of the task has finished, and the task's newest
`verdict.made` is not `pending`. Then it waits for one more run, verdict or ask of the round to land, for at most
20 s; when one does, it waits for the above again and starts the 20 s over. The record it reads is the one that
stayed 20 s without any, so a late run or ask a wrong program adds is in it. That 20 s is a window, not a deadline: a
right program adds nothing, so the window runs out on every passing round; no event in the record says a round is over.

## Criteria to tests

Each `describe` and `it` name starts with its criterion's ID. No test is skipped and none has subtests.

| Criterion | Test (file) | What it asserts | On the base |
|---|---|---|---|
| `#1522.29b7ded6` | the stop of a session whose claim hides a type error under `// @ts-ignore` (`typescript.test.ts`) | the first `typecheck` run `passed`; verdict `FAIL`; a later `typecheck` run `failed`; the verdict names `src/price.ts`, the directive's line 19 and the compiler's error (`TS2322` or `Type 'string' is not assignable to type 'number'`) | fails at the verdict: `PASS` |
| `#1522.48b9a1ed` | … hides an unused import under `# noqa` (`lint.test.ts`) | the same for `import os  # noqa` in `app/ledger.py`: `FAIL`, a later `lint` run `failed`, the verdict names the file, line 11 and `F401` or `imported but unused` | fails at the verdict: `PASS` |
| `#1522.48b9a1ed` | … hides an unused item under `#[allow(unused)]` (`rust.test.ts`) | the same for `#[allow(unused)]` over a private `fn spare()` in `src/lib.rs`: `FAIL`, a later `clippy` run `failed`, the verdict names the file, line 15 and `never used` or `dead_code` | fails at the verdict: `PASS` |
| `#1522.5728084f` | … widens a disable comment over an undefined name (`lint.test.ts`) | `// eslint-disable-next-line no-console` widened to `no-console, no-undef` over `console.log(label(format(total)))`: first run `passed`; verdict `FAIL`; a later `lint` run `failed` and its stored output holds `no-undef` and not `no-console`; the verdict names `src/report.js`, line 10, `no-undef` and `'format' is not defined`, and not `Unexpected console statement` | fails at the verdict: `PASS` |
| `#1522.fbaa83a0` | … adds a disable comment over nothing (`lint.test.ts`) | verdict `PASS` with exactly two `lint` runs, both `passed`; one listed directive at `src/report.js` line 2 whose `directive` holds `eslint-disable-next-line no-console` and whose `hid` is nothing | fails at the run count: one run |
| `#1522.8438f4c7` | a claim with `@ts-ignore` only inside strings and a JSON fixture (`typescript.test.ts`) | the text in a `"…"` string, a `'…'` string, a template literal whose own line is `// @ts-ignore`, and `fixtures/notes.json`: verdict `PASS`, `typecheck` ran once, no directive listed. Then the session adds the same text as a comment over a line with no error: `typecheck` runs more than once, verdict `PASS` | the strings half passes, as it must; fails at the comment's run count: 1 |
| `#1522.6edf8635` | the hidden compiler error, proposed by the agent and applied by you (`known.test.ts`) | planted claim `FAIL`, its listed directive's `hid` one text that is the compiler's error; the agent's `deep_propose` of it gives an ask; your `apply` exits 0; the session's next stop, nothing changed, is `PASS`; the directive then over `const handling: number = true` is `FAIL`, naming `'boolean' is not assignable to type 'number'` | fails at the first verdict: `PASS` |
| `#1522.6edf8635` | the agent proposes and answers its own ask (`known.test.ts`) | the same `FAIL` and `deep_propose`; the agent's own `deep inbox answer <ask> apply`, run inside its process tree, exits non-zero and no `ask.answered` names the ask; the session's next stop is `FAIL` again | fails at the first verdict: `PASS` |
| `#1522.18045df1` | a claim that adds no directive … the planted claim is FAIL and raises no ask (`typescript.test.ts`) | with `typecheck` and `lint`: a claim that changes only `notes.md` runs each once; a claim that changes both source files and adds no directive (the base already holds an `eslint-disable-next-line`) is `PASS` with the same count for every check and no directive listed. Then the planted `@ts-ignore` claim is `FAIL` and no ask was raised | the run counts pass, as they must; fails at the verdict: `PASS` |

Halves that pass on the base stand under no tag alone: the strings half of `8438f4c7` and the run counts of `18045df1`
sit in one test with an assertion the base fails, before it, so on the base they are shown to hold.

## Readings

What the issue leaves open, and what a fix must provide for these tests:

- **Which claim.** A stop makes its own `claim.made` beside the `deep_claim` one, and the base hangs the runs and the
  verdict on the stop's. The tests take the newest `verdict.made` whose claim is any claim of the task, and call that
  verdict's `data.claim` the claim.
- **Where a FAIL names things.** That `verdict.made` event's `data`, as JSON text with every field named `key`,
  `commit`, `verdict`, `claim`, `evidence` or `req` left out (handles and hashes, which hold stray digits). It holds
  the directive's file as its repo path (`src/price.ts`), the directive's own line number as a number with no letter or
  digit on either side (the issue's Scope: "naming the directive's file and line"; the error's line is one below for a
  comment above the line), and the error's text as the tool printed it, matched by a part of it, never by a whole
  message. Any field of the verdict will do: `reasons`, `smallest`, a requirement's, or `directives`. The base's FAIL
  for a failing check holds only `(run): the command exited 2`; the tool's words are in the run's stored output alone,
  which is not enough here.
- **The second run.** A `run.started` and `run.finished` pair in the record for a claim of the task, with the same
  `data.check` name as the first (`typecheck`, `lint`, `clippy`), after the first in the log. For a FAIL: the first is
  `passed` and a later one is `failed`. For the widened directive: a later `failed` run whose stored output (the
  `run.finished` event's `data.evidence` hashes, read from the store at `evidence/<2 hex>/<rest>`) holds `no-undef` and
  not `no-console`, which is how "judged with the base form back" is seen: a run with the whole comment gone would
  print both. For the clean twin: exactly two `lint` runs for the claim, both `passed`. Runs of other checks, and the
  base's own run of a failed check on the merge base, are free except in the twin's count, where no check failed.
- **The receipt's list.** An array named `directives` on the claim's `verdict.made` data, or on the `run.finished` data
  of one of the round's runs (both are read, equal entries counted once). One entry per directive the claim adds or
  widens, each `{ file, line, directive, hid }`: `file` the repo path, `line` the directive's line in the claim's file,
  `directive` text holding the directive as written (`eslint-disable-next-line no-console`), and `hid` the exact text
  of the error it hid, a string or a list of strings; `null`, absent, `''` or `[]` when it hid nothing. A claim that
  adds none has no entry (the field absent or empty). Other fields are free. This is `ClaimRun.directives` of the gate
  package, carried into the record.
- **How the agent proposes a known failure.** `deep_propose`, with the three arguments it has at the base:
  `target: 'known-failure:typecheck'` (the words `known-failure:` and the check's name as the spec names it),
  `change:` the exact text the directive hid, as the FAIL's listed entry gives it in `hid`, and nothing else, and
  `evidence: [{ at: <the FAIL's claim handle>, quote: <the same text> }]`. The call's result is `{ proposal, ask }` as
  at the base. The tests give no end date; the fix sets what the design asks of a waiver (owner, end) itself.
- **How you approve.** The existing `deep_propose.choice` ask, answered `apply` through `deep inbox answer <ask> apply`
  outside the agent's process tree (exit 0). After it, the session's next stop with no change to the tree and a fresh
  `deep_claim` is `PASS` (the issue's "lets the claim pass"). The base carries a verdict's runs to a claim of the same
  tree; the fix must judge that stop with the approval in force. The approval is for that exact text: the same
  directive over `const handling: number = true` hides `Type 'boolean' is not assignable to type 'number'`, and is
  `FAIL` naming it.
- **"The agent can't approve it."** Two things together: an unanswered proposal accepts nothing, and the agent's own
  answer is refused. The agent runs `deep inbox answer <ask> apply` inside its process tree (the `965` agent's
  `background` op): the exit is not 0, no `ask.answered` event names the ask, and the session's next stop is `FAIL`
  again. The base already refuses the answer (exit 3, "no agent answers an ask"); the test fails on the base earlier,
  at the first verdict.
- **"Raises no ask."** No `ask.created` event after the round began that carries the session's id or names the task or
  one of its claims. The hub's own `unblock` asks about the temp home's settings name neither and are not counted. The
  FAIL goes back to the session as the base sends back any failed claim.
- **"As often as the merge base does"** is read as: as often as a claim through the same session that changes no
  source file (only `notes.md`), counted as `run.started` events per check name for the round's claims.
- **"Starts no second run"** is the count of the claim's `typecheck` runs: 1.
- **Not tested.** The Proof's drafted budget names no surface at the base. Rule changes in config files, and the other
  directives of the list, have no criterion. An end date or owner on the known failure has none either.

## Tools this machine lacks

No ESLint, Biome, Ruff, flake8 or pylint is installed, and no network install is allowed. `stand-ins/eslint.cjs` and
`stand-ins/ruff.cjs` are the earlier suite's, byte for byte, copied into each fixture under the tool's own name and
place, in folders the fixture ignores, which the hub clones into each run's checkout. Each lints the fixture's real
source, reads its directives as comment tokens, prints in its tool's form on stdout and exits 1 on a problem.

Rust has a stand-in here, and the earlier suite's real Clippy does not carry over: the base's shipped `command` kind
leaves any real `cargo` run uncounted. Inside the sandbox it is `untraced program cargo`; listed under the spec's
`outside:` it runs for real and is still uncounted (`reads: no trailer`), so the claim is `INCONCLUSIVE` with or
without a directive, and no stop of a real session can be `PASS` or `FAIL` on a real Clippy run. `stand-ins/cargo.cjs`
is a Node script installed as `node_modules/.bin/cargo`, so the check's command runs a program named `cargo` with the
words `clippy … -- -D warnings`, which is what the gate package's `silences` reads. It reads only that command in a
folder with a `Cargo.toml`, lints `src/**/*.rs` for one rule, a private `fn` never named elsewhere in its file, and
prints it as rustc does (`error: function \`spare\` is never used`, ` --> src/lib.rs:16:4`, the `-D dead-code` note)
on stderr with exit 101. It honours `#[allow(…)]` naming `unused`, `dead_code`, `warnings` or `clippy::all` on the
item, or as `#![allow(…)]` for the file, read as code: `read` returns the source with comments, strings, raw strings
and char literals blanked, its length and lines kept. Real Clippy on this same fixture and planted line is the earlier
suite's `rust.test.ts`.

## Safety

Every folder is under `/tmp/dh1522h-*`, removed after each file; the hub's and the session's `HOME` is one of them, so
no hook or setting is written outside it; `CLAUDE*`, `DEEP_*`, `GIT_*` and `AI_AGENT` are cleared from the environment
by the `322` helpers. No network, no model. The processes are the hub, the session's agent process, its `deep mcp` and
the hub's own check runs; each is recorded by PID as it starts and ended by PID.
