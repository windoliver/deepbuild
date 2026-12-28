# Acceptance tests for #1917: the design's lines the Nov 9 review changed

Written first, blind, from issue #1917 (its body as saved on November 29, with the owner's two comments), the design
and base commit `0f0029f3a` (`origin/main`), by a job that never saw an implementation; none existed. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).
Node's test runner and built-ins only. The files hold no comments, so what they would say is here.

| Criterion | ID | Tests | A wrong program they fail on |
|---|---|---|---|
| 1 | `#1917.951b9ad1` | `design.test.mjs`: the design holds none of the five phrases | The base, which holds them in six places |
| 1 | `#1917.951b9ad1` | `lane.test.mjs`, five tests, one a phrase: a planted design that holds it fails the check, naming the line | The base, which has no such check; a check that misses the phrase, names no line or another line, or passes the plant |
| 2 | `#1917.bace039e` | `design.test.mjs`, two tests: under each heading the Scope names, a line names the issues that set its changed line; a line of the design names the issues that set each rule the Scope adds | The base, which names none of the eighteen issues; a line that leaves its issue out, or names one of a pair |
| 2 | `#1917.bace039e` | `lane.test.mjs`: the design's link check passes | The twin `broken-link`, a design with a link to a heading it lacks |

The IDs are `criterionId`'s (`scripts/proof-change.mjs`) over the body as GitHub returned it, and each test's name
starts with its criterion's. Run them from the repository's root:

```sh
node --test 'tests/acceptance/1917/*.test.mjs'
```

They need git and the OS temp folder, and no network, `gh`, build or `node_modules`. `design.test.mjs` reads the
checkout's design. `lane.test.mjs` runs the lane in one scratch copy of the checkout, which took most of the
suite's 20 s where it was drafted, on a disk that can't clone files.

## What was read

The issue; `AGENTS.md`, `CONTRIBUTING.md`, `GLOSSARY.md`; in `docs/technical-design.md` the three sections the issue
links, the line the Scope names under each heading, Failing on an assertion, Dogfooding, and Criteria to tests,
Criteria in a checked shape and Wrong programs; `docs/parallel-proof.md`, section 7. At the base, in `scripts/`:
`design-links.mjs`, `design-drift.mjs`, `doc-links.mjs`, `open-issues.mjs`, `lanes.mjs`, `lanes-lists.mjs`,
`alone-lint.mjs`, `proof-change.mjs` and `proof-runs.mjs`; and the suites `1876/`, `2339/` with its `redraft-1876/`,
and `1688/`. How a line outside fenced code is told is copied from `scripts/doc-links.mjs`, never imported. The open
issues saved for the job were read only to run the base's lane once.

## Readings: my choices where the issue leaves one, and now requirements

- **The design** is `docs/technical-design.md`, whose headings the Scope names. A phrase is read as the issue spells
  it, anywhere in a line.
- **The check**, the Proof's "phrase check", runs in the design links lane, as #2339's and #1876's checks of the
  design's own words do: the entry of `checks` in `scripts/lanes.mjs` whose name matches `/\blinks?\b/i` and not
  `/catalogue|drift/i`, today `design links and names`, which runs `node scripts/design-links.mjs`. The tests run every
  command of that entry from the copy's root, with `DEEP_OPEN_ISSUES` naming a file that holds `[]`. So the phrase
  check runs among those commands, reads `docs/technical-design.md` in the tree it is started in, and needs no open
  issue. No test asks the lane to pass on the design as it is: at the base it fails on findings of its own (below).
- **A planted design** is the copy's design with one line more, after a blank line at its end:
  `A line planted by the tests of #1917: <phrase>.` **It fails the check, naming the line**, when the lane's commands
  don't all exit 0 and a line of their output holds `technical-design.md:<n>`, `technical-design.md#L<n>` or
  `technical-design.md line <n>`, `<n>` the planted line's number with no digit after it. A line the lane also prints
  for the same design with a last line that holds no phrase doesn't count.
- **Each changed line names the issue that set it.** Once a change has landed no test can tell which lines it touched,
  so the tests read the lines the Scope lists. For one the Scope puts under a heading, a line under that heading names
  every issue the Scope gives for it. The heading is the first whose text starts with the Scope's name for it, and its
  lines run to the next heading of its level or a higher one. For a rule the design doesn't state yet, any line of the
  design does. A line names an issue as `#<number>`, outside fenced code, with no `&` or word character before it and
  no word character after. The issues the Scope gives in one pair of brackets are named by one line together: #574
  with #1342, #1462 with #2022, #576 with #578, #1608 with #578, #1538 with #1809.
- **The design's link check passes** when the lane counts no link that lands on no heading, in its summary line as the
  base prints it: `FAIL <n> links into docs/*.md land on no heading, …`, or 0 from
  `design links and names: <n> links checked …`. An output with neither fails the test. It first plants a link to a
  heading the design lacks and stops unless the count then reads 1 or more, so a count that stopped counting is never
  read as a pass.
- **The scratch copy** sits under the OS temp folder and is removed when the process ends: every file git lists in the
  checkout, tracked or untracked and not ignored, a link kept a link, with the checkout's `node_modules` linked when
  it has one. It is the whole tree, never the files the lane reads today, as the ruling in
  `tests/acceptance/2339/redraft-1876/DISPUTE.md` has it. The test writes each design it judges into the copy, and
  nothing in the checkout. `lane.json` has the folder run alone, since a file a sibling suite puts into the checkout
  and takes back would land in the copy.

## At the base

`BASE-FAILURE.txt` holds the suite at the base. Eight tests fail at their assertions, for the reasons in the table.
The link check's test passes, since the base's design has no link that lands nowhere; `twins.json` names its wrong
program, `twins/broken-link`. The suite passed on a scratch change and failed on each plant.

The base's own lane already fails, on nothing of this issue. With the open issues saved for the job it finds 2 names
that are not in the design, 1 stale planned name and 12 commands `deep --help` lists that the CLI row at
`docs/technical-design.md:515` lacks; with an empty list, the last two. So at this base the lane exits 1 on any
design, and a planted test rests on the finding alone. Its exit status is judged once main's lane passes on main's
own design.

## Not tested

- Whether a changed line says what the Scope says the issues now say. The issue fixes no wording, and a test that
  guessed one could fail a right design. The Proof's "design's diff" shows it to a person.
- A line the change touches that the Scope doesn't list.
- The third criterion, which the Nov 29 call moved to #3835.
