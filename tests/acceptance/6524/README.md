# Acceptance tests for #6524: listing an issue's tagged test files reads only the files that can carry its tags

Drafted blind from issue #6524 as saved for this job, AGENTS.md, `docs/parallel-proof.md` section 5 ("Proof-run cost
cuts inside one run") and its paragraph on a suite's own `lane.json`, `docs/technical-design.md` ("Wrong programs",
"Dogfooding") and the base commit `2a7ed60c4e0f95c60ddc60bd23b1d42b6e5abbf6`, which has no implementation of the
issue. The code read there is `scripts/proof.mjs`, `scripts/proof-runs.mjs` (`prepareRuns`, `before`, `runCargo`,
`runTests`, `laneLists`), `scripts/proof-change.mjs` (`tagsWithImports`, `testImports`, `relativeImports`, `moduleOf`,
`isTestFile`, `isRustTestFile`, `rustTags`, `readIssue`), `show` in `scripts/proof-approvals.mjs`, `crates` and
`listed` in `scripts/lanes.mjs`, and the suite of #6497. The job ran none of these tests: what is said below of the base
is read from its code.

## Surface

`listing.test.mjs` runs this checkout's `node scripts/proof.mjs before` in a scratch repository of issue #9524 and reads
the lane's lines. Its tagged tests hold their tag in four ways: `own.test.mjs` in its own name; `helper.test.mjs`
through `import { TAG } from './tag-helper.mjs'`; `by-path.test.mjs` through
`await import(new URL('./tagged-by-path.mjs', import.meta.url))`, a call naming a relative path that `relativeImports`
does not see; and `criterion.rs`, a Rust test file named `criterion_<id>_…`. Beside them sit 200 test files under
`tests/plain/` that hold no tag and name no file. Each JavaScript test asserts that `src/answer.mjs` answers 42, which
the scratch merge base's 41 fails at the assertion, so each reads
`PASS before: <file> › <name>: failed on the merge base at its assertion`, as on the base today. The scratch tree has a
`Cargo.toml` whose crate names no `[[test]]` for `criterion.rs`, so the Rust file reads
`BLOCKED before: tests/acceptance/9524/criterion.rs: cannot run on the change: no [[test]] target of a crate names it`
whenever the lane lists it; it needs `cargo metadata` on the PATH, and builds nothing. The lane runs once for a change
that names #9524 and adds every test, and once for a change that names no issue and touches only `own.test.mjs` and
`src/answer.mjs`.

The line the issue adds is read as the one line starting `before:` (or `<STATE> before:`) that holds the words
`listed`, `read` and `in full` and exactly two numbers; the number nearer the start goes with whichever of `listed` and
`read` comes first.

`tree.test.mjs` copies every file under the test paths of the checkout it runs in into a scratch repository, whose
own `scripts/lanes.mjs` puts `tests/`, `packages/` and `crates/` in `byHand`, so the before lane runs no test and prints
`before: <path>: by hand, from the byHand list in scripts/lanes.mjs, so not run here and proves nothing` for each file
it lists. It runs the lane for a change naming #28, #47 and #18 in turn, and compares each list with the test files of
the checkout for which `tagsWithImports(root, null, path)` returns a tag of that issue.

## Criteria

| ID | Test | Wrong program | On the base commit |
|---|---|---|---|
| `#6524.6dc15113` | `listing.test.mjs`, first and second | twins `misses-the-helper-tagged-test`, `misses-the-path-tagged-test` | passes; on the first twin the first test fails naming `helper.test.mjs`, on the second the second test fails naming `by-path.test.mjs` |
| `#6524.26dc2f53` | `listing.test.mjs`, third | the merge base, or twin `reads-every-test-file-in-full` | fails: no line with the two numbers |
| `#6524.3f901b7a` | `listing.test.mjs`, fourth | the merge base, or twin `counts-every-test-file-as-touched` | fails: no line with the two numbers |
| `#6524.4bb961f5` | `tree.test.mjs` | twin `proof-loses-a-helper-of-18` | passes; on the twin it fails naming `#18 missing tests/acceptance/18/mapping/record.test.ts` and the other files that take their tag only from that helper |

The first three tests share one run of the lane for #9524.

`misses-the-helper-tagged-test` and `misses-the-path-tagged-test` make `show` read `tag-helper.mjs` or
`tagged-by-path.mjs` as missing, so the listing loses the test that takes its tag only from that file.
`reads-every-test-file-in-full` appends `'#9524.';` to every `.test.mjs` file `show` reads from the worktree, a text
that holds `#<issue>.` but no tag. `counts-every-test-file-as-touched` puts every test file in `prepareRuns`'s
`touched`. `proof-loses-a-helper-of-18` makes `show` read `tests/acceptance/18/mapping/helpers.ts` as missing only in
a process started as `proof.mjs`, so the lane loses it and the test's own `tagsWithImports` keeps it.

## Running it

`node --test tests/acceptance/6524/listing.test.mjs tests/acceptance/6524/tree.test.mjs`, with the repository's
packages installed (`tree.mjs` imports `scripts/proof-change.mjs`, which imports `typescript`), on macOS or Linux with
Node 24 and cargo. It needs no network, GPU, hub or build. `lane.json` runs the folder alone and lists
`tree.test.mjs` as slow: it calls `tagsWithImports` on every test file and runs the lane three times over the copied
tree, about two minutes of one core each on the merge base. Each run removes its temporary folder.

## Not proven here

- `reads-every-test-file-in-full` assumes the narrowing reads files through `show` from the worktree and keeps a file
  whose text holds `#<issue>.`; `counts-every-test-file-as-touched` assumes `prepareRuns` keeps its `touched` line.
  Neither is built while the merge base proves its criterion, as it does today, having no such line.
- Whether the Rust test runs under cargo is outside the listing; its state line here is the one a listed Rust file
  gets when no crate names it.
- The seconds before the first bay claim are a reading the PR records, never a criterion.
