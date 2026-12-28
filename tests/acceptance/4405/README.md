# Acceptance tests for #4405: unquoted heredocs refused, releases and reviews read past page 1

Written first and blind, on December 2, 2026, at the base `d7acdcfe7` (origin/main, whose `packages/hub/src/forge.ts`
is as at `9333e75cf`), by a job that saw only issue #4405, the design and the base commit. No other branch, worktree,
pull request or stash was read. Per AGENTS.md, the implementing agent doesn't edit these files; a dispute goes to a
blind redraft by this job (design: Dogfooding). The code files carry no comments; what they do is said here.

## What was read

- The issue: its Scope, four acceptance criteria and Proof line. `AGENTS.md`. From `docs/technical-design.md`: Wrong
  programs, Dogfooding and Repo guards (in Built to be hard to get wrong).
- At the base: `packages/hub/src/forge.ts` (`isPrCommand`, `Forge::page`, `get`, `all`, `pull`, `released`, `merged`),
  `packages/github/src/rest.ts` (`forgeFetch`), `packages/hub/test/forge.test.ts`, #4407's and #4409's suites, and
  `scripts/proof-change.mjs` (`criterionId`), `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`) and `scripts/lanes.mjs`.

## The surface under test

`isPrCreate`, `isPrEdit` and `Forge` as `packages/hub/src/forge.ts` exports them, imported from that file, since the
hub's public entries don't export them (other suites, such as #124's, import `packages/hub/src/tools.ts` the same way).
Command strings are only handed to `isPrCreate` and `isPrEdit`; nothing runs them.

`Forge` is built as `new Forge(<stub>, undefined, 50_000)`: no token, and a budget no loaded machine reaches. The stub
forge is a `node:http` server of the test's own on `127.0.0.1`, port 0, serving GitHub-shaped JSON; nothing else is
contacted. It reads the `page` query (absent is 1) and ignores `per_page`, so a fix asking for bigger pages still gets
30 to a page, and names the next page with `Link: <http://127.0.0.1:<port>/…?page=2>; rel="next"`, an absolute URL at
the forge's own origin, as GitHub does. It answers 404 for any path it doesn't know.

- **Releases** (`releasesForge`): pull request `acme/widgets#7` is merged, `merge_commit_sha` `b…b` (40), `merged_at`
  2026-10-20. Page 1 of `/releases` is 30 published releases `v1.1.0` … `v1.30.0`, newest first, all after the merge,
  each targeting `main`, each tag ref naming an unrelated commit; page 2 is `v0.9.0`, an hour after the merge,
  `target_commitish` the merge sha, its tag ref naming it too. A fix that stops once a page predates the merge still
  reaches page 2, since nothing on page 1 does.
- **Reviews** (`reviewsForge`): the closed-pulls list holds #7 alone, by `pr-author`, merged; its `/reviews` page 1 is
  30 `COMMENTED` reviews by 30 other logins, page 2 a `CHANGES_REQUESTED` and an `APPROVED`, all with `submitted_at`.

## Criteria and tests

Each ID is `#4405.` and the first 8 hex digits of the SHA-256 of the criterion's text, trimmed, white space collapsed
(`criterionId`). Each test's name starts with its ID. `it.each` cases are tests of their own, not subtests.

| ID | File | What it asserts | On the base |
|---|---|---|---|
| `#4405.40912e3d` (unquoted) | `heredoc-unquoted.test.ts` (6) | For each of `isPrCreate` (`gh pr create --title x …`) and `isPrEdit` (`gh pr edit 42 …`): `false` for `--body "$(cat <<EOF\n$(echo https://github.com/a/b/pull/999)\nEOF\n)"`, `--body "$(cat <<EOF\n`id`\nEOF\n)"` and `--body-file - <<EOF\n$(touch /tmp/pwn)\nEOF` | FAIL, all 6: `expected true to be false` |
| `#4405.c2240d9d` (quoted) | `heredoc-quoted.test.ts` (12) | For each of the two: `true` for `<<'EOF'`, `<<"EOF"` and `<<-'EOF'` (body and terminator tab-indented), each in `--body "$(cat <<…)"` and in a bare `--body-file - <<…`, the body holding `$(echo https://github.com/a/b/pull/999)`, `` `id` `` and `Closes #83` | PASS, all 12, as the criterion says ("still"); its wrong program is the twin `quoted-heredoc-refused` |
| `#4405.13f1f38a` (releases) | `releases.test.ts` | `Forge.pull` on the releases stub returns `state: 'released'` | FAIL: `expected 'merged' to be 'released'`; the stub was asked for page 1 only |
| `#4405.cb4e4d50` (reviews, planted) | `reviews.test.ts` | `Forge.merged` on the reviews stub lists #7 with all 32 reviews, `{ at, state }` each, compared in time order | FAIL: it read 30; page 2's two are missing |
| | `planted.test.ts` | One test: all 6 unquoted cases `false`, all 12 quoted cases `true`, then the releases stub `'released'`, then the reviews stub's 32 reviews; so it fails on a `forge.ts` that reverts the quoted-heredoc requirement or either pagination | FAIL at its first unquoted case |

## Readings where the issue leaves a choice

- **"Unquoted `$(cmd)`"**: the issue's own live example, `$(touch /tmp/pwn)`, stands for `cmd`. It is never run.
- **Which quoted forms, in which shape**: the criterion names three delimiters and no shape; each is tried in both
  shapes Scope names (`$(cat <<…)` and bare `<<…`). `\EOF` is allowed by Scope but not named by a criterion, so it
  isn't tested.
- **"Collects reviews from every page"**: the reviews `merged()` returns for the pull request equal every review on
  both pages, read as `{ at: Date.parse(submitted_at), state }`, the shape it returns on the base. Order isn't the
  criterion's, so both sides are sorted by time.
- **"A planted `forge.ts` … fails the new tests"**: `planted.test.ts` is criterion 4's test that every such twin fails,
  and `twins.json` names the twins (`twins/README.md`). They are kept in the line form, written by the implementer.
- **No `lane.json`**: every test runs in its own process with a server of its own on port 0, builds nothing and reads
  no binary, clock gate or shared resource, so none of `binary`, `timing` or `shared:` holds and the suite stays in the
  parallel block.

## Run them

With Node 24, from the repo root, after `npm ci`:

```sh
node node_modules/vitest/vitest.mjs run tests/acceptance/4405 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4405/tsconfig.json
```

About 5 s. `BASE-FAILURE.txt` holds that run at the base. Each stub server is closed after its file.
