# Acceptance tests for #3859: the gate's `runClaim` carries a pass onto a tree where the check fails, when its inputs use glob syntax it can't read

Written first, blind, from the issue's body and its two acceptance criteria, `AGENTS.md`, `docs/technical-design.md`
and base commit `9650e27c2`, by a job that never saw a fix. Never edit these; a dispute goes to this job's blind
redraft (design: Dogfooding). The test file holds no comments beyond `// deadline:` lines, so what they would say is
here.

## Run

From the repo's root, under Node 24, after `npm ci && npm run build --workspaces`:

```sh
node node_modules/vitest/vitest.mjs run tests/acceptance/3859/carry.test.ts
```

Not run by this job: the parent session runs it.

## The surface

`openCheckouts(...).runClaim` from `packages/gate/src/index.ts`, as `tests/acceptance/31` reaches it, over a real
record, asks core, lease table and supervisor (the world suite 31 builds), real git repos and DeepBuild's real store.
The one check is a check kind registered through `kinds` (`check.kind@1`), like suite 31's `presenceKind`: it passes
when `src/cart.ts` is in the checkout it's given and fails on an assertion when it isn't, and reports no reads, so only
the check's declared inputs decide whether it carries. Each case: a repo on `main` holding `src/cart.ts`, a first
claim, the file deleted from the worktree, a second claim given the first as `earlier`. Each test reads the first
claim's verdict, the second claim's `verdict`, its check's `carried` (`ClaimRun.checks[0].carried`) and whether the
kind ran again.

## Criteria to tests

All in `carry.test.ts`; each `describe` and `it` name starts with its criterion's ID.

| Criterion | Tests | On the base |
|---|---|---|
| `#3859.b033d139` | one test per input `./src/**`, `src/**/*.{ts,tsx}`, `src/[a-z]*.ts`, `!docs/**`: the second claim gives `FAIL`, carried `false` and the check ran again; the same run with `src/**` gives the same, and the two rows are equal | each fails at its first `expect`: the base gives second `PASS`, carried `true`, no run |
| `#3859.3b030308` | one test per unread syntax, with globs that name only `docs/`: braces, a class, `?`, a leading `!`, an escape, a leading `./`, and an unread glob beside a readable `docs/**`; each runs again after `src/cart.ts` is deleted (`FAIL`, carried `false`); in the same test a readable `docs/**` still carries (`PASS`, carried `true`, no run) | each fails at its first `expect`: the base's own reader matches none of them against `src/cart.ts`, so it carries (`PASS`, carried `true`) |

The `src/**` and `docs/**` rows pass on the base, as they must; neither stands alone under a tag.

## Readings

- **"Matches every path"** is read through `runClaim` only: an unread glob that could never name `src/cart.ts` still
  makes the check run again when that path changes. `?` and `\` are among the engine's unread syntax (its `UNKNOWN`),
  though the base's gate reader takes `?`.
- **"Gives FAIL, carried false"** is `verdict === 'FAIL'` and the check row's `carried === false`; the tests also hold
  that the first claim is `PASS` and that the kind ran again.

## Safety

Every folder is under `/tmp/dh3859-*`, removed after the file; `HOME` is one of them; `CLAUDE*`, `DEEP_*`, `GIT_*`
and `AI_AGENT` are cleared from the environment; git runs with hooks off and no signing. No network, no model, no
hooks written, no processes started beyond git and the gate's own.
