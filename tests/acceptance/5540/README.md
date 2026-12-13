# Acceptance tests for #5540: the #1687 loader review re-recorded for the changed hub inputs

Drafted blind from these inputs only: issue #5540's body as saved for this job, `AGENTS.md`, `docs/technical-design.md`
(Dogfooding, Wrong programs, Criteria in a checked shape, the edit guard) and the base commit
`d880e61fa92b0a8c2928d262bbe7ce3c56a5578e`, where I read `tests/acceptance/1687/ac3-redraft/` (`README.md`,
`REVIEWED-LOADERS.md`, the `ISSUE-*-PROVENANCE-REVIEW.md` files, `graph.mjs`, `reviewed-loaders.mjs`,
`reviewed-loaders.json`, `ac3.test.mjs`), `tests/acceptance/5533/`, `scripts/proof-change.mjs`, `scripts/proof-runs.mjs`
and the diffs of `packages/hub/src/plant.ts` and `server.ts` from `26e41a8914` to `e8ff7493e6` and to the base.
No other branch, worktree, PR, comment or network source was read. The implementing agent doesn't edit these tests; a
dispute goes to a blind redraft by this job.

## Run

```sh
node --test 'tests/acceptance/5540/*.test.mjs'
```

Static: the tests read source through git and parse it with TypeScript through the #1687 review's own exports
(`snapshot`, `reviewedGraph`, `changedSnapshot`, `review`). One test runs two named tests of the unchanged
`tests/acceptance/1687/ac3-redraft/ac3.test.mjs` in a child `node --test`. Nothing builds, starts a hub or uses the GPU.

## Criteria and their tests

IDs as `scripts/proof-change.mjs` computes them: the text after `- [ ] `, trimmed, white space collapsed, SHA-256,
first 8 hex digits.

| ID | Criterion (short) | Test |
|---|---|---|
| `#5540.637d9c91` | independent review of the changed loader inputs and guards, recorded without weakening the checks | `ac1-review-recorded.test.mjs`: (1) `graph.mjs`, `reviewed-loaders.mjs` and `ac3.test.mjs` equal the base's, no input or site frozen at the base is dropped, and the recorded review reports no problem for the current tree; (2) against the recorded review, `plant.ts` without the four live-picture plant names and `server.ts` without `live.release` each add exactly that file's input problem |
| `#5540.82ac9ad8` | AC3 completeness and its planted loader oracle pass, including rejection of unreviewed inputs | `ac2-completeness-and-oracle.test.mjs`: (1) the #1687 suite's `AC3 completeness` and `oracle: reviewed loaders reject ...` tests both report `ok`; (2) the current tree passes the recorded review, and each frozen input changed or removed, and a new unreviewed `import(name)` loader, each add their problem |

A review is not taken on its word: no test reads a provenance markdown file. A re-recorded table counts only through
what the #1687 checker computes from the tree.

Twins (#1832), laid over the change because the before lane lays the change's whole test tree, this folder's and
`tests/acceptance/1687/` included, over the merge base, where the re-recorded table makes these tests pass:

| Twin | Wrong program | Criteria |
|---|---|---|
| `plant-name-unreviewed` | `plant.ts` gains a fifth live-picture plant name nobody reviewed | both |
| `role-entry-unreviewed` | `server.ts` gains a `live.unreviewed` role entry nobody reviewed | both |
| `hub-loader-unreviewed` | `packages/hub/src/asks-clock.ts`, not a frozen input, gains `export const loadUnreviewed = (name: string): Promise<unknown> => import(name);` after its last line, a computed loader nobody reviewed | `#5540.82ac9ad8` |

Each makes the recorded review report a problem for the tree: tests 1, 3 and 4 fail on their completeness assertion. Test
2 fails because the twin's input problem is already there, so its mutant adds none. A wrong review can't be a twin: it
lives under the test paths, which a twin never edits.

## Results on the base

`BASE-FAILURE.txt`, run once on `d880e61fa9` (Node v24.22.0): 4 tests, 0 pass, 4 fail, each at a `node:assert`
assertion. The recorded review reports five changed inputs (`host.ts`, `plant.ts`, `core.ts`, `server.ts`,
`core-worker.ts`) and a changed computed loader; the plant and role mutants add no problem; the #1687 completeness test
and loader oracle both report `not ok` with `BLOCKED: computed loader review is incomplete`.

## Limits

- The byte-equality of the three #1687 check files is strict: an owner-approved change to them would need a redraft.
- The plant and role mutants are string edits of the current tree's text; if those lines move, the test's own
  "actually planted" assertion fails rather than passing vacuously.
- Correctness of the reviewer's prose finding is not checked; only that the table it records is complete and still rejects.
