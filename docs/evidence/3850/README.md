# Evidence for #3850: a merge list needs no signed tag

The behavior landed in PR 3852 (`7a38fa678`, blind suite `282e9ad69`, list flip `bd091a9ab`) and PR 3853 (the ask
route). Both said `Part of #3850`: the before and trace lanes had not run. These runs are those lanes. Run on the Mac,
2026-12-07, in a fresh GitHub clone; Node and git only.

## The run-only commit

`a867cea05`, never pushed: PR 3852's head tree (`bd091a9ab^{tree}`) over its base `4d8a9eb04`, message
`Closes #3850 (run-only: PR 3852 head tree over its base)`, with `refs/remotes/origin/main` set to that base. One
commit, so the lanes read one issue. Then `node scripts/proof.mjs before trace`.

| File | What ran |
|---|---|
| `lanes-before-trace-a867cea0.txt` | `node scripts/proof.mjs before trace` on `a867cea05`: exit 0, wall time 1316 s. The lane's 14 `BAY`/`BUILD` lines are cut. |
| `suite-main-a6fed84d.txt` | `node --test tests/acceptance/3850/guard.test.mjs` on main `a6fed84d0`: 9 of 9 pass. |

## Criteria → tests → wrong program → reading

| Criterion | Tests in `tests/acceptance/3850/guard.test.mjs` | Fails on | Before lane |
|---|---|---|---|
| 1 `#3850.734944bb` | 2 | the merge base | both failed there at their assertion |
| 2 `#3850.3fe661fe` | 1 | twin `merge-lifts-refusal` | failed at its assertion |
| 3 `#3850.157e48c4` | 2 | twin `change-list-decides` | both failed at their assertion |
| 4 `#3850.ef618a4c` | 2 | twin `merge-beside-key` | both failed at their assertion |
| 5 `#3850.44e03343` | 2 | the merge base ("answers true"), twin `ceiling-any-list` ("answers false") | both failed at their assertion |

Trace: `PASS trace: Closes #3850: each of its 5 criteria has a tagged test that ran, passed and failed on a wrong
program`.

## Checked by hand

- This repo's `.deepbuild/approvers` is the one line `merge` on main (`bd091a9ab`, PR 3852).
- `AGENTS.md` line 24: a PR that changes the canvas or the app carries screenshots or a video from the real app,
  before and after, posted on the PR for the owner.
- `docs/technical-design.md`, The edit guard: who approves is the list at the merge base, keys or the one line
  `merge`, by which the person who merges approves and the guard prints each guarded edit; an edit refused even as an
  approved proposal is refused under either list.

## Not run here

- The twins on main's tree. They are whole files of PR 3852's base's shape (`tests/acceptance/3850/README.md`), so
  laid over today's `proof-approvals.mjs` and `proof-guard.mjs` they prove nothing new; the suite itself passes on
  main.
