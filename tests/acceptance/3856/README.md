# Acceptance tests for #3856: the review check and file names git writes specially

I drafted these tests blind from these sources:

- issue #3856, read with `gh issue view`
- `docs/technical-design.md`: Dogfooding, Wrong programs, "Failing on an assertion", Criteria to tests, and the review
  check's paragraph (a finding counts only when its quote is at the file and line it cites in the diff)
- AGENTS.md
- the base commit `9cfbd1cd7`, which has no implementation of this issue

At the base I also read `packages/checks-review/` (`src/index.ts`, `src/diff.ts`, `src/review.ts`, `src/types.ts`,
`src/post-close.ts`, `test/diff.test.ts`, `README.md`), `packages/conformance/src/slot-types.ts` (`CheckContext`,
`CheckSpec`), and, for conventions only, `tests/acceptance/87/review/` (`helpers.ts`, `rereview.test.ts`),
`tests/acceptance/1832/README.md` and `tests/acceptance/3827/tsconfig.json`. The helpers are written here; nothing is
imported from another suite. Per AGENTS.md, the implementing agent doesn't edit these tests. A dispute goes to a blind
redraft by this job.

I did not run them: this job had no `node_modules` and was told to run no npm, vitest or tsc. The implementing session
runs them on the base and saves `BASE-FAILURE.txt`.

```sh
npx vitest run tests/acceptance/3856
```

## Criteria and their tests

The IDs are `#3856.` and the first eight hex digits of the SHA-256 of the criterion's text, trimmed, white space
collapsed, as given to this job.

| ID | Criterion (short) | Tests | Wrong program |
|---|---|---|---|
| `#3856.6309d4d3` | a finding on a file whose name holds a space, a tab or a double quote is sent back, not dropped | `sent-back.test.ts`: one per name (a space; a tab; a double quote; all three together), and one on the whole change: the files sent back are the files git says it touched | the merge base |
| `#3856.5f2b0bc8` | `hunks` names the files the change touched, for such names, so `follow` sees a commit change a cited line | `hunks.test.ts`: `hunks` names against git's; `follow` per name. `still-open.test.ts`: per name, a re-review no longer holds the item open | the merge base |
| `#3856.b685f0e8` | a plain name reads as before: its finding is sent back and `hunks` names it | `sent-back.test.ts` (two), `hunks.test.ts` (two), `still-open.test.ts` (four) | a planted twin the implementing change adds (below) |

Each `it` carries exactly one ID. There are 22 tests: 5 under the first criterion, 9 under the second, 8 under the third.

## The scratch repositories

Every test file makes its repositories with real `git` in a temporary folder (`mkdtempSync` under the system's
temporary folder, removed when the file ends). The test's own git calls pass a made-up identity and
`commit.gpgsign=false` by `-c`, and read no global or system configuration. The package's git calls run under the
test's environment, untouched.

Two repositories, three commits each:

- **mixed**: `plain.md`, `docs/read me.md`, `tab<TAB>name.md`, `say "hi".md`, `mix "a b"<TAB>c.md`.
- **plain only**: `plain.md`, `docs/guide.md`, `a/b/notes.md` (a plain name under folders named as git's own `a/` and
  `b/` prefixes are).

Both also hold `untouched.md` and the rubric page `wiki/rubric.md` (rules `stale-note` and `long-note`). Every note
file has six lines.

- `base`: the files as first written.
- `A`: line 2 of every note file, `untouched.md` too, becomes `TODO stale note on <key>`. This is the change the first
  review reads (`base..A`).
- `B`: line 2 of every note file but `untouched.md` becomes two lines, so line 5 moves to line 6. This is the commit a
  re-review reads (`A..B`).

## Surfaces

1. **The review check through the package's entry** (`packages/checks-review/src/index.ts`): `reviewFill(reviewer)
   .run(spec, ctx)`, as `tests/acceptance/87/review` drives it, with a stand-in second model.
   - First round (`sent-back.test.ts`): the stand-in answers one finding per file, each `{file, line: 2, rule:
     'stale-note', quote}` with the file's name as written on disk. It never reads the diff. Read from the result:
     `sendBack.items[].sites` and `dropped`.
   - Re-review (`still-open.test.ts`): `spec.since` names commit `A` and two items sent back on it, one citing line 2 of
     the file under test and one citing line 2 of `untouched.md`; the stand-in answers no finding. Read from the
     result: `open`. This is where `hunks` and `follow` show through the entry: by the design, an earlier item stays
     open while the commit reviewed leaves every line it cites as it was. Commit `B` changed the first item's line and
     left `untouched.md` alone, so `open` must hold the second item only. The second item is the control: a check that
     keeps nothing open fails it.
2. **`hunks`, `follow` and `diffOf` of `packages/checks-review/src/diff.ts`** (`hunks.test.ts`), a deeper path than the
   entry. The entry exports none of them at the base, and the criterion names `hunks` and `follow`, the issue the
   file. The tests call `hunks(diffOf(checkout, A, B, 0))`, the package's own `-U0` diff of commit `B`, and
   `follow(file, line, hunks)`, with the signatures the base has. The module is imported inside each test, so
   `sent-back.test.ts` and `still-open.test.ts` don't depend on it.

Expected values come from git and from the files, never from the package's reader: the names a change touched are
`git diff --name-only -z <from> <to>`, which writes names raw; the line a kept line lands on is found by reading the
file in the work tree at `B`.

## Wrong programs

- **#3856.6309d4d3**: the merge base. Its `newSide` names `docs/read me.md<TAB>` and `"b/tab\tname.md"`, so each of the
  four per-name tests should fail at its `toEqual` with `sent: []` and `dropped: ["the quote isn't at <name>:2 in the
  diff"]` where `sent: [[<name>, 2, <quote>]]` and `dropped: []` are expected. The whole-change test should fail at
  its `toEqual` with `["plain.md", "untouched.md"]` against git's six names.
- **#3856.5f2b0bc8**: the merge base. `hunks.test.ts`: the names test should fail at its `toEqual` (the base's names
  for the four odd files carry a trailing tab or git's quoting); each `follow` test should fail with `{cited: 2,
  below: 5}` against `{cited: null, below: 6}`. `still-open.test.ts`: each of the four tests should fail at its
  `toEqual` with both items open against the item on `untouched.md` alone.
- **#3856.b685f0e8**: a keep-working criterion. It holds on the base, so all eight of its tests should pass there and
  the merge base proves nothing for it. Its wrong program is a planted twin that the implementing change adds
  (`twins/<twin>/lines.json` and `twins.json`), not this job: a reader that loses plain names, for example one that
  unquotes every name or cuts the prefix more than once (`a/b/notes.md` read as `notes.md`). This job could not write
  it, since in line form its `find` lines are lines of an implementation that doesn't exist yet.

## What this suite does not prove

- **Other names git quotes.** A backslash, a newline, a control character, or a name with bytes outside ASCII beside a
  tab or a quote (written raw inside the quotes under `core.quotePath=false`, as octal escapes otherwise). The criteria
  name spaces, tabs and double quotes only.
- **Renames, copies, added and deleted files.** Every file here is modified in place, so `--- ` and `+++ ` name the
  same file. `/dev/null` sides and `rename from`/`rename to` lines are not reached.
- **Names with a trailing space, or a line of content that looks like a header** (the base's own
  `packages/checks-review/test/diff.test.ts` covers a removed line starting `-- `).
- **`reviewBeforeCloses`** (the post-close passes), which judges findings through the same reader, and the result's
  `read` and `failures[].file`; no test reads them.
- **A second model's real answer.** The stand-in names each file as it is on disk. Whether a model reading git's
  quoted header cites the name quoted or raw is outside this issue.
- **The package's diff under another git configuration** than the one the suite's machine has; the tests leave the
  package's own git calls as they are.
- **That the deep path stays.** If the implementing change moves or renames `hunks`, `follow` or `diffOf`,
  `hunks.test.ts` fails at its import, away from an assertion, and goes to a blind redraft; `still-open.test.ts`
  still reads the criterion through the entry.

## What I could not decide

- Whether criterion 2 should be read through the entry only. I kept both: the re-review's `open` through the entry,
  and `hunks`/`follow` by the path the issue names.
- Whether the name holding a space, a tab and double quotes together belongs: no criterion names the combination. I
  kept it, since git quotes it by the same rules.
- The test timeout of 60 s on every test (the default 5 s is short for a first test that makes a repository on a busy
  machine). It bounds a hang and is marked `// deadline:` where it is set.
