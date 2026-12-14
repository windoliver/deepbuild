# Acceptance tests for #1789: case lists, the reconcile and registry coverage

Written first, blind, from issue #1789 (its Scope, its 11 acceptance criteria and its Proof line), `docs/technical-design.md`
(How we know version 0 works: Case lists, Kit hygiene, the parity-suite paragraphs, Wrong programs, Criteria to tests,
Criteria in a checked shape, The edit guard, Dogfooding, Repo guards; Evidence), `AGENTS.md`, and base commit
`a7314d9509` ("Merge pull request #5649 …"), by a job that never saw an implementation; none existed. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

Read at the base: `scripts/parity-suite.mjs` (lanes, `--planted <name>`, a store, `--commit`, `--now`, one JSON object as
the last stdout line), `scripts/parity-runner.mjs`, `scripts/parity-scan.mjs`, `scripts/lanes.mjs` (`checks`),
`scripts/proof.mjs` and `scripts/proof-guard.mjs` (the guard, approval items `<path> › <item>`, a proposal's commit touching
only the files its approval names), `tests/fixtures/approver.mjs`, and the suites `tests/acceptance/458/suite/`, `569/` and
`1399/`. The base has no case list, no reconcile, no registry coverage and no guard on a case list's rows.

## Run

```sh
node --test 'tests/acceptance/1789/*.test.mjs'
```

Node 24, git, and `ssh-keygen` (the guard checks the approval tag's signature). No cargo, no GPU, no network. Every test
builds its own scratch folder under the system temporary folder and removes it. The whole run takes a few seconds.
`BASE-FAILURE.txt` is the run at the base: all 13 tests fail at an assertion.

## Surfaces

The issue names the list's shape, the groups, the counts and the verdicts, but no command. Every name below that the
issue or the design doesn't give is this job's choice; the implementer builds exactly these, or a dispute goes to a blind
redraft. Verdict words are PASS, FAIL, BLOCKED and INVALID.

### The case list, `lane.cases@1`

```json
{"schema": "lane.cases@1", "lane": "quick" | "full" | "cross" | "oracle",
 "cases": [{"id": string, "fixture": path, "needs": [feature], "twin_of"?: id, "covers"?: [name]}]}
```

`fixture` is relative to the folder holding the list. The tests write `fixtures/<id>` beside `quick.cases.json`.

### `node scripts/lane-cases.mjs`

```
node scripts/lane-cases.mjs run    --cases <list> --runner <exe> --tool <exe> --store <dir> --commit <id> --now <time> [--waivers <file>] [--planted <name>]
node scripts/lane-cases.mjs report --store <dir> --commit <id> --now <time> [--planted <name>]
node scripts/lane-cases.mjs check  --cases <list> --tool <exe> [--waivers <file>] [--planted <name>]
```

Each subcommand prints lines for a person, then one JSON object as the **last** stdout line. `run` and `check` exit 0
only when their verdict is PASS. The tests run it with its cwd at the scratch folder.

**The runner** (`--runner`) is one executable, called twice by `run`:

- `<runner> list`: one stdout line per case it finds, `{"found": "<id>"}`, running nothing. This comes first.
- `<runner> run`: its report, JSON lines: `{"started": "<id>"}` when a case starts, `{"case": "<id>", "result": "pass" | "fail" | "skip"}` when it ends, and at most one `{"summary": {"passed": n, "failed": n, "skipped": n}}`. Other lines are ignored. Its exit status is not a verdict.

The tests' runner is `fixtures/stub-runner.mjs`, laid as a shell wrapper: it builds its cases from a folder listing of the
fixture root, drops a case whose `fixtures/<id>/case.json` `needs` a feature the tool lacks (a test compiled out with its
feature, never reported), and follows a plan file (a case's result, a case it filters out of the run, a case it gives no
row, a case it exits inside, a summary it states).

**The tool** (`--tool`) is the built binary or the installed tool, one executable:

- `<tool> features`: last stdout line `{"features": [feature]}`, the build's features.
- `<tool> registries`: last stdout line `{"registries": {"<registry>": [name]}}`; the registries are looks, effects, finishes, fx@1 operators and light kinds, each under a key of the implementer's (the tests use `looks`).

The tests' tool is `fixtures/stub-tool.mjs`; a test changes the build by rewriting the state file it reads.

**Waivers** (`--waivers`): `{"waivers": [{"case": id, "reason": string, "since": time}]}`.

**The lane's record**, what `run` prints:

```json
{"lane": lane, "commit": id, "digest": string, "features": [feature],
 "verdict": "PASS" | "FAIL" | "BLOCKED" | "INVALID",
 "counts": {"planned", "found", "run", "skipped", "errored", "not_run", "not_found"},
 "cases": [{"id", "group": "run" | "skipped" | "errored" | "not_run" | "not_found", "verdict", "reason": string | null}],
 "findings": [{"verdict", "reason": string}],
 "coverage": [{"registry", "shipped", "covered", "not_covered": [{"name", "waived": null | {"case", "reason", "since", "age_days"}}]}]}
```

- `cases` holds one row per planned case, in exactly one group; the last five counts sum to `planned`. `found` counts planned cases the runner listed.
- `features` are the tool's, never configuration's; `digest` is the list's.
- `findings` holds what is no one planned case's: a found case with no row, a summary count that differs from the result rows, a shipped name no case covers, a `covers` name in no registry.
- The lane's `verdict` is the worst of its cases and findings, FAIL over INVALID over BLOCKED over PASS.
- Every non-PASS case and finding has a stdout line starting with its verdict word, and one line states `<run> of <planned>` (as `9 of 12 cases run`).

**The release report**, what `report` prints: for each lane the store holds for `--commit` (its latest run), a line with
the seven counts and a line per registry `<lane> <registry>: <covered> of <shipped> covered` (the tests read only `N of M`
and the registry's name on one line), and a line naming each name not covered, with its waiver's age in days when its only
cases are waived. Its JSON:

```json
{"commit": id, "lanes": [{"lane", "digest", "features", "verdict", "counts": {seven counts}, "coverage": [as in the record, age_days counted to --now]}]}
```

**`check`** is the preflight's check of a list against the built tool's registries, without running anything:
`{"verdict", "findings", "coverage"}`. A check of the local preflight (`checks` in `scripts/lanes.mjs`) runs
`scripts/lane-cases.mjs check`.

### The guard: `node scripts/proof.mjs guard`

Unchanged in form (#569). In a scratch repository with the maintainer's key in `.deepbuild/approvers` at the merge base,
a list at `parity/lanes/quick.cases.json` and fixtures at `parity/fixtures/<id>/case.json`:

- a commit removing c07's row and folder prints a `FAIL guard:` line naming `c07` and exits non-zero;
- the same commit approved by a signed tag under `deep/approved/` with the items `parity/lanes/quick.cases.json › c07` and `parity/fixtures/c07/case.json` exits 0 with no FAIL line naming c07;
- a commit adding a row c13 with its folder exits 0 unapproved.

## The planted programs

`--planted <name>` on `scripts/lane-cases.mjs`, each the script with one rule wrong, reachable only through that argument:

| Name | Wrong in the criterion's words | Criterion |
|---|---|---|
| `trusts_exit_code` | the lane's verdict is the runner's exit code: 0 reads PASS | 1 |
| `total_from_found` | `planned` is the number of cases found | 2 |
| `twin_found_as_failed` | a twin the runner found counts as one that failed, run or not | 5 |
| `carry_by_commit` | a lane result is keyed and carried by the commit alone | 6 |
| `names_from_list` | a registry's shipped names are those the list covers | 8 |
| `waived_covers` | a waived case covers its names | 9 |
| `drops_unknown_names` | a `covers` name in no registry is dropped | 10 |
| `registry_from_file` | registries are read from `registries.json` beside the list, `{"<registry>": [name]}`, not from the tool | 11 |

Each test runs its check on the script as it is, where it must hold, and on its plant, where the plant must show what the
criterion says it shows and fail the same check. A plant's run gets its own store. Criterion 7's wrong program is the base's
guard, which passes the removal. Criteria 3 and 4 name none; the base is theirs.

## Readings where the issue leaves a choice

1. **A new script, not `parity-suite.mjs`.** The issue's runner lists and reports cases as a test runner does, which the parity suite's request-per-fixture runner doesn't; a script takes stub runners as executables with no build, as `parity-suite.mjs` does.
2. **Runner and tool as executables.** "Read from the built binary or the installed tool" is read as the lane asking the tool, `features` and `registries`; the lane is told which tool to ask, never which features it has.
3. **Which case has no row** in criterion 3's second half: the runner never starts c12 and states 12 passed over 11 rows. c12 is then not run (not `run`), and the finding is INVALID, naming 12, 11 and c12. INVALID outranks a BLOCKED case, so the lane reads INVALID.
4. **c13 with no row** is a finding, not a planned case; adding its row (and having its folder) makes it planned and the lane PASS with 13 run.
5. **A twin that failed as planted** is no fault: in the control, c12 (`twin_of: c03`) runs and fails, c03 is PASS and the lane PASS. Filtered out, c12 is found and not run, and c03 is INVALID naming c12.
6. **The carry**: the store keeps a lane's result under the commit, the list's digest and the build's features. The tests require only that a different feature list runs the runner again; whether a matching key is carried is the implementer's.
7. **"Removes a row as its own approved proposal"** is the guard's existing approval: a signed tag whose items name the list's row as `<list> › <id>` and each file the commit deletes. Shipped lists live at `parity/lanes/<lane>.cases.json`; the guard may know a list by that path or by its `schema`.
8. **"The report"** is `lane-cases.mjs report`, the release report's per-lane section; how the release preflight prints it is the implementer's.
9. **A waived case** still runs; the coverage of its names counts it as not covering, and the report gives the waiver's age in whole days from `since` to `--now` (9 in the test).
10. **"Fails the preflight"** for criterion 11 is `check` exiting non-zero with a BLOCKED finding naming n14, and `check` running in the local preflight's `checks`.

## Criteria to tests

| # | ID | File: test | What it asserts |
|---|---|---|---|
| 1 | `#1789.9b12405a` | `reconcile.test.mjs` | `list` before `run`; BLOCKED, exit ≠ 0, counts 12/11/11/0/0/0/1, c07 not_found naming `fixtures/c07` on its row and a BLOCKED line, the other 11 PASS; `trusts_exit_code` reads PASS and fails the check |
| 2 | `#1789.8692915a` | `reconcile.test.mjs` | build `video` only: counts 12/9/9/0/0/0/3, c10–c12 BLOCKED naming audio, c01–c09 keep PASS (c03 FAIL), a `9 of 12` line and no `9 of 9`; `total_from_found` gives planned 9 and fails |
| 3 | `#1789.5b41b763` | `reconcile.test.mjs` (two tests) | no fixture root: BLOCKED, 12/0/0/0/0/0/12, each case naming its path; summary 12 over 11 rows: INVALID finding naming 12, 11 and c12 |
| 4 | `#1789.0d1adf1a` | `reconcile.test.mjs` (two tests) | exit inside c05: 12/12/4/0/1/7/0, c05 errored FAIL, c06–c12 not_run BLOCKED naming c05, lane FAIL; c13 unlisted: INVALID naming c13, then with its row PASS, 13 run |
| 5 | `#1789.3ae5ff20` | `twins-carry.test.mjs` | control PASS; twin c12 filtered: c03 INVALID naming c12, lane INVALID; `twin_found_as_failed` passes c03 and fails |
| 6 | `#1789.6da7750c` | `twins-carry.test.mjs` | with audio PASS; same commit without audio: runner runs again, features `[]`, c10–c12 BLOCKED naming audio, lane BLOCKED; `carry_by_commit` shows PASS and fails with a message naming audio |
| 7 | `#1789.3b1a40f7` | `guard.test.mjs` | the guard fails the removal naming c07; approved, exit 0; an added row passes; the reconcile alone on the changed tree reads PASS |
| 8 | `#1789.bce4b444` | `coverage.test.mjs` | BLOCKED finding naming n07 only; report looks 11 of 12, `not_covered` [n07], the seven counts, an `11 of 12` line; `names_from_list` says 11 of 11 and fails |
| 9 | `#1789.828fc35e` | `coverage.test.mjs` | c05 waived 2026-12-01, now 2026-12-10T12:00Z: report 10 of 12, n05 with `waived.case` c05 and `age_days` 9, a line naming n05 with 9; `waived_covers` says 11 of 12 and fails |
| 10 | `#1789.c6ce34d0` | `coverage.test.mjs` | c12 covers n13: INVALID finding naming n13, lane INVALID; `drops_unknown_names` reads PASS and fails |
| 11 | `#1789.96e989d1` | `coverage.test.mjs` | `check` passes at n01–n12; the tool adds n14: exit ≠ 0, BLOCKED finding and a line naming n14; `registry_from_file` exits 0 and fails; a case covering n14 passes; `checks` runs `lane-cases.mjs check` |

## Not covered, and why

- The shipped lists for quick, full, cross and oracle, and the real runners and tool: they need builds; the issue's Proof line pastes those runs.
- The `skipped` group (BLOCKED, as #458 has it): no criterion names a skipped case.
- Floors inside one check (#1399), criterion tags (#569), speed tables (#1659) and coverage ledgers (#1702), as the issue leaves them out.

## Files

- `helpers.mjs`: scratch worlds (list, fixture folders, stub runner and tool as executables, plan, store), the script's three subcommands and the record checks.
- `fixtures/stub-runner.mjs`, `fixtures/stub-tool.mjs`: the stubs.
- `reconcile.test.mjs` (1–4), `twins-carry.test.mjs` (5, 6), `guard.test.mjs` (7), `coverage.test.mjs` (8–11).
- `BASE-FAILURE.txt`: the run at the base.
