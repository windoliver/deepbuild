# #3850 — a merge list: the owner's merge approves, and the guard lists each guarded edit

Blind acceptance job, against base `66c732f30a05865ef8973c306f4e312e6f4dffa5`. It saw the issue, the design and the
base commit only: no implementation, other branch, pull request or session note. Everything it wrote is in this
folder; nothing is committed and no shipped file is changed. A dispute goes to this job's blind redraft (AGENTS.md,
Proof).

## Read

- Issue #3850 in full: Behavior, the five criteria, the hand-checked list.
- `AGENTS.md`; `docs/technical-design.md`: Criteria to tests; Wrong programs; The edit guard, from the first commit;
  Dogfooding.
- Base `scripts/proof.mjs`, `proof-approvals.mjs` (`signersIn`, `readApprovals`), `proof-guard.mjs` (the list's own
  guard, `judge`, the test and link edits), `proof-change.mjs` (`readChange`, `readIssue`, `criterionId`),
  `benchmark.mjs` (`approvedItems`), and in `proof-runs.mjs` how the before lane reads `twins.json`, lays a twin and
  judges "failed at its assertion". `scripts/comment-ratchet.mjs` and `scripts/wait-ratchet.mjs` for their rules.
- `tests/acceptance/3166/` and `tests/acceptance/1326/` for conventions. Nothing is imported from either.

## Criteria → tests → wrong programs

IDs computed from the issue body by `criterionId`'s rule: `#3850.` + the first eight hex digits of the SHA-256 of
each checkbox's text, trimmed, white space collapsed. All tests are in `guard.test.mjs`; each name starts with its ID.

| Criterion | Tests | Wrong program it fails on |
|---|---|---|
| 1 `#3850.734944bb` | two: a skipped tagged test under a merge list, no tag, exits 0 with a PASS line naming the file and ending `for review at merge (<commit>)`; two skips in two commits are each listed with their own commit | **The merge base**: it reads `merge` as a key it can't read and fails both the list and the edit, exit 1 where 0 is asserted. |
| 2 `#3850.3fe661fe` | one: under a merge list, a tagged test file replaced by a symbolic link exits 1 with a FAIL line naming the file | `twins/merge-lifts-refusal`: a merge list approves every guarded edit, one refused even as an approved proposal included. |
| 3 `#3850.157e48c4` | two: keys at the base, the change makes the list `merge` in one commit and skips a test in the next; the same in one commit. Exit 1, FAIL lines naming the list and the test's file, no PASS line naming either | `twins/change-list-decides`: the list that says merge is read from the change's working tree, not the merge base. |
| 4 `#3850.ef618a4c` | two: `merge` beside a key line at the base, in both orders, with a skipped test: exit 1, FAIL lines naming the list and the test's file; the same list with an unguarded change: exit 1, FAIL naming the list | `twins/merge-beside-key`: any list holding the line `merge` is a merge list. |
| 5 `#3850.44e03343` | two: under a merge list `approvedItems(root, base, head).includes(item)` is true for four items; with keys at the base and no tag it is false, also when the change itself makes the list `merge` | "answers true": **the merge base**, which holds no item. "answers false": `twins/ceiling-any-list`, whose `approvedItems` answers true whatever the list. |

On the base: 9 tests, 3 fail at an assertion (criterion 1's two, criterion 5's "answers true"), 6 pass, none crashes.
`BASE-FAILURE.txt` holds that run in full and, for each twin, the run in which its criterion's tests fail.

### The twins

`twins.json` maps each criterion ID to its twin; `twins/<name>/scripts/…` holds whole replacement files the before
lane lays over the finished change. None replaces a file under the test paths. The three guard twins each hold
`scripts/proof-approvals.mjs` and `scripts/proof-guard.mjs`: the base's files taught one reading of the merge list
(`isMergeList`, `approvals.merge`, a `for review at merge` PASS line, a tagged test made a link refused outright),
with one wrong part its header comment states; the file without the wrong part is there so the two agree.
`ceiling-any-list` holds `scripts/benchmark.mjs`, the base's with `approvedItems` always answering true.

Because they are whole files of the base's shape, they assume the finished change keeps the calls made today:
`readApprovals(root, change, issue)` and `guard({ root, change, issue }, approvals, say)` from `proof.mjs`, the names
`proof-change.mjs` re-exports from `proof-approvals.mjs`, and `benchmark.mjs`'s exports. If the work adds a name
another script imports from one of these three files, or edits them for another reason, the twins need a redraft by
this job (as `lines.json` edits, once the change's lines exist).

Each twin was proven on a scratch copy of the base (its `scripts/`, `package.json`, a link to `node_modules`, this
suite), its files laid over, the suite run there. A reference reading of the issue, kept outside the repository,
passes all nine the same way, and each twin laid over it fails only its own criterion's tests.

## Choices the issue left open

1. **Surface.** This checkout's `node scripts/proof.mjs guard`, run in a scratch repository whose merge base
   (`origin/main`) holds `.deepbuild/approvers`, two tagged tests in two files and a marker `scripts/proof-guard.mjs`;
   and `approvedItems` of this checkout's `scripts/benchmark.mjs`, imported in a child `node` whose working folder is
   that repository. No commit names an issue, so none is fetched.
2. **"Holding only the line `merge`".** The file is `merge` and a newline. Comment lines, blank lines, other case
   and surrounding spaces are not exercised.
3. **Criterion 1's line.** Some `PASS guard:` line includes the test's file path and ends
   `for review at merge (<commit>)`, where `<commit>` is 7 to 40 hex digits that begin the skipping commit's ID, with
   or without the word `commit` before them as the base's lines have it. Exit 0 and no FAIL, BLOCKED, INVALID or
   INCONCLUSIVE guard line. The second test reads "prints each guarded edit" from Behavior: one such line per edit.
4. **Criterion 2.** The link replaces `tests/first.test.mjs`, points at `../stand-in.mjs` holding the same text, and
   is committed (git mode 120000). Asserted: exit 1 and a `FAIL guard:` line naming the test's file. A PASS line
   listing the same file's deletion for review beside it is allowed; the criterion asks only that it still fails.
5. **Criterion 3, "fails too".** A FAIL line names the test's file and no PASS line does; likewise the list.
6. **Criterion 4, "approves nothing by merge".** Shown by a skipped tagged test that still fails by name, in both
   line orders, and by the list failing with a change that holds no guarded edit. A signed tag by the listed key
   under such a list is not exercised.
7. **Criterion 5, "any item".** Four strings: a budgets file path, a `<path> › <entry>` form, a test path and a free
   sentence. `head` is the change's last commit by full ID. "A list of keys and no tag" is also asked of a change
   that itself replaces the list with `merge`, since the list at the merge base is still one of keys.
8. **Keys.** `authenticator.mjs` makes an in-memory `sk-ssh-ed25519@openssh.com` key for a list line. No test signs
   a tag: every criterion is about a change with none.

Not covered, since no criterion names it: uncommitted guarded edits under a merge list, a merge list reached by a
merge commit, a signed tag present under a merge list, the gate tag, and the hand-checked items (this repo's own
list, AGENTS.md, the design's text).

## Found while writing

- On the base a tagged test file replaced by a symbolic link reads as that test "deleted", an ordinary guarded edit an
  approved proposal lifts; only `scripts/known-failures.json` made a link is refused outright. Criterion 2 calls the
  link "an edit the guard refuses even as an approved proposal", so the work has to refuse it under a merge list.
- The issue's heading is `## Acceptance criteria`; `readIssue` splits on `### Acceptance criteria`, so the trace lane
  would read no criterion from the issue as written.

## Run

Needs Node 24, git, and the repo's installed dependencies (`scripts/proof-change.mjs` imports `typescript`). No build.

```sh
node --test tests/acceptance/3850/guard.test.mjs
```

About 10 to 20 s: eight guard runs and three `approvedItems` asks. Every child process gets a temporary HOME and an
allowlisted environment: no SSH agent, key, git config or `DEEP_*` variable of the person running it. Scratch
repositories live under the system temp folder as `d3850-*` and are removed after each test. A fixture that can't be
built asserts `BLOCKED`.

## Limits

- The base run shows these tests refuse the wrong programs above. It doesn't show an unseen implementation passes.
- The PASS line's exact words beyond `for review at merge (<commit>)` and the file's path are not asserted.
- This worktree has no `node_modules` of its own: `typescript` resolved from the checkout above it, which the twin
  copies link to as well.
