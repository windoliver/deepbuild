# #2124's planted wrong programs

The merge base (`84146ee88`) already reads Claude Code's facts in `packages/conformance/src/gate-play.ts` through
`readFacts('claude-code.facts.json')`, and `tests/facts-entry.test.mjs` already holds the widened pattern
(`join\([^)]*['"]adapters[/'"]`): #1686 (PR #1710) made both changes after the audit's reading at `20f19f16`. So AC4's
test passes on the merge base and is proven instead by a wrong program, kept as its wrong lines (`lines.json`,
scripts/twins-lint.mjs, the line form):

- `facts-by-path` (`#2124.be21af28`): `gate-play.ts` reads the facts by
  `readFileSync(join(REPO, 'adapters/claude-code.facts.json'))` again, the audit's spelling, and its `readFacts` import
  is dropped. `tests/facts-entry.test.mjs` on the checkout then fails, listing `packages/conformance/src/gate-play.ts`,
  so the test fails at its first `expect` (the facts-entry test passing on this checkout). The same lines as
  `tests/acceptance/1686/twins/facts-by-path`.

The other half of AC4, that the facts-entry test's pattern sees the `join(REPO, 'adapters/…')` form, can't be a twin:
a twin may not replace a file under the test paths, and `tests/facts-entry.test.mjs` is one. It was checked by hand
instead: with the pattern put back to the issue's narrow one (`join\([^)]*['"]adapters['"]`), in an APFS clone of the
checkout, the test fails at its last-but-one `expect` ("still passes": the planted by-path line in the copy's
`gate-play.ts` goes unseen).

Both were run on an APFS clone of the merge base (`cp -c -R`, no `.git` or `target/`), the twin laid by its `find`
lines matched at exactly one place, and `vitest run --root tests/acceptance/2124 --no-file-parallelism facts`
(this Mac, Nov 29, 2026, load about 120); the clone was removed after.
