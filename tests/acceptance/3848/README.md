# Acceptance tests for #3848: the design links lane passes on main

Written first, blind, from issue #3848 (its report, three acceptance criteria, Notes and its one comment, by the
issue's author, which clarifies criterion 2), the design and base commit `db110ce64`, by a job that never saw an
implementation: no branch, pull request or worktree for this issue was read. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Node's test runner and
built-ins only; the `.mjs` files hold no comments (the comment ratchet's ceiling for a new file is 0), so what they
would say is here.

| AC | ID | Tests |
|---|---|---|
| AC1 | `#3848.2d40be3f` | `ac1-lane.test.mjs` (one: the lane exits 0 with the open issues read) |
| AC2 | `#3848.84329c3b` | `ac2-cli-row.test.mjs` (two: the row names every command; the row names no command that is gone, twin `update-gone`) |
| AC3 | `#3848.a2536d51` | `ac3-names.test.mjs` (two: no name outside the design; no stale planned name). "Each with the reason in the PR" is a person's reading of the pull request: no test can pass it |

IDs are the first 8 hex of the SHA-256 of each criterion's text, trimmed, whitespace collapsed (as
`scripts/proof-change.mjs`'s `criterionId`). The issue numbers its criteria `1.` to `3.` under `## Acceptance
criteria`, so the text hashed is what follows the number. `readIssue` in that script reads only `- [ ]` items under
`### Acceptance criteria`, so on the issue as written it finds no criterion (see What stays open). Each test's name
starts with its AC number and its ID.

Run, from the repo's root, under Node 24, with `gh` signed in (the lane reads the open issues through it, or from the
file `DEEP_OPEN_ISSUES` names):

```
node --test --test-concurrency=1 'tests/acceptance/3848/*.test.mjs'
```

## The surfaces

- **The lane:** `node scripts/design-links.mjs`, run in the checkout as `scripts/lanes.mjs` runs it (`design links and
  names`), with the environment the test was given. A run that prints `INCONCLUSIVE` or "issues were not read" fails
  the test as BLOCKED, never passes it, and so does a run that prints neither its `FAIL` line nor its passing line.
- **The commands:** the standard output of `node packages/cli/src/main.ts --help --all`, with `HOME` a new empty
  folder. A command is each word a help line leads with after `deep`, with `a | b` naming both (`deep off | on`).
  On the base `--all` is no flag of `deep`: help is printed because the first word is `--help`, and it lists all
  three groups.
- **The CLI row:** the one table row of `docs/technical-design.md` that starts `| CLI |`, read whole, as the comment
  says ("the row as a whole"). It names a command in each code span that starts `deep `, as the row writes them:
  `deep a · b up\|down · c`.

## Criteria and tests

**AC1.** The lane exits 0. On the base it exits 1: 2 names, 1 stale planned name, 12 places behind main.

**AC2, every command.** No command `deep --help --all` lists is missing from the row. Then, as the comment requires
("with the command cell left as `command-lint.mjs` requires. Both checks must pass; neither is loosened"),
`node scripts/command-lint.mjs` exits 0. On the base the row leaves out 12: explain, run, hub, mcp, env, lease, show,
export, kinds, mcp-exec, read, find.

**AC2, no command that is gone.** No command the row names is missing from `deep --help --all`. The base's row names
none, so the test passes there; its wrong program is the twin `update-gone` (`twins/update-gone/lines.json`), which
takes the `deep update --check` usage line out of `packages/cli/src/main.ts`: `update` is then gone from help while
the row still names it, and the test fails at its assertion, naming `update`.

**AC3, names.** The lane prints no line "`#<n>` names `<name>`, which neither design doc holds…", and its `FAIL` line,
if it fails for another reason, counts 0 names. On the base: `deep session` (#2200) and `deep export` (#2133).

**AC3, stale planned name.** The lane prints no line for `scripts/planned-names.txt`, and its `FAIL` line, if any,
counts 0 stale planned names. On the base: line 4, `deep waiter` (#1814).

## On the base

`BASE-FAILURE.txt` is each file run with `node --test` on the base, on Linux: four tests fail, each at its own
assertion, and "no command that is gone" passes (its twin fails it; run by hand, not through the before lane).

## What stays open

- **The trace lane reads no criterion from this issue as written.** Its criteria are numbered under a `##` heading;
  `readIssue` wants `- [ ]` items under `###`. The IDs above are what `criterionId` gives for each criterion's text.
- **AC2 against the lint lane.** On the base, `scripts/command-lint.mjs` fails a developer command in the row's
  command cell, and `scripts/design-drift.mjs` fails a row that doesn't name one. The comment settles it: the
  developer commands are named elsewhere in the row. A row that names them in its command cell passes this suite's
  reading of the row and fails its `command-lint` assertion.
- **AC3's "each with the reason in the PR"**, and whether a name was added to the design or removed where it is
  used: a person reads the pull request. The tests hold only that the lane no longer reports them.
- **AC1 and AC3 move with the open issues.** A new open issue that names a command the design lacks fails them on a
  tree that passed before.
