# Acceptance test for #3293 AC3 (`#3293.5e7eda0a`), blind redraft a

Criterion: **#3178 AC1 runs in the before lane.** Given PR #3249's change (or main after it), when
`node scripts/proof.mjs before` runs `tests/acceptance/3178/suites.test.ts`, then none of its rows is INCONCLUSIVE
because `deep-hook` isn't built.

## Sources

- issue #3293's body, as saved for this job
- the base commit `03dd57e0064c72f44e739857122c8c46b74dbd2a`: `AGENTS.md`, `docs/technical-design.md` (Dogfooding),
  `docs/parallel-proof.md` ("Binaries for tests"), `scripts/proof-binaries.mjs` (`selectBinaries`,
  `placeHubBinaries`), `scripts/proof-runs.mjs` (`runTests`, `twinOverlay`), `tests/acceptance/3178/` and
  `tests/acceptance/27/redraft-3178/world.ts` (`setupHome`), `tests/acceptance/1832/README.md` (the line form)

## The surface

A full `node scripts/proof.mjs before` run of `tests/acceptance/3178/suites.test.ts` builds the workspace and starts
hubs (its `lane.json` marks it `alone`), which this suite may not do. The issue names the cause of the INCONCLUSIVE
rows: the lane's `runTests` takes the test's hub binaries from `selectBinaries`, and puts them in the bay's
`target/debug/` with `placeHubBinaries` only for files in its `hub` list ("Binaries for tests": tests that name
neither package run with no hub binary in the copy). With no `deep-hook` there, the rows' `setupHome` throws BLOCKED
and the lane reports INCONCLUSIVE. So the test drives the lane's own two calls on the real checkout's 3178 file:

1. `selectBinaries(checkout, ['tests/acceptance/3178/suites.test.ts'])` must give `target` holding `deep-hook` and
   `deep-show`, and `hub` holding that file.
2. In a stand-in bay whose `target/debug/` holds only `deep-hook.d` (the state the issue saw), placing that selection
   as the lane does (`placeHubBinaries(bay, bin, hub.includes(file) ? target : [])`) must leave `target/debug/deep-hook`
   and `deep-show` there, the paths `setupHome` checks.

It reads `cargo metadata --offline` only; it builds nothing and starts no hub.

## Run

```sh
node --test tests/acceptance/3293-redraft-a/before-lane.test.mjs
```

## Criterion → test → assertion → wrong program

| Criterion | Test | Asserts | Wrong programs (twins.json) |
|---|---|---|---|
| `#3293.5e7eda0a` | `#3293.5e7eda0a the before lane selects deep-hook and deep-show for tests/acceptance/3178/suites.test.ts` | the 3178 file's `target` holds `deep-hook` and `deep-show`; its `hub` holds the file | all three |
| `#3293.5e7eda0a` | `#3293.5e7eda0a the bay that runs tests/acceptance/3178/suites.test.ts holds a built deep-hook in target/debug/` | after the lane's placement the bay has `target/debug/deep-hook` and `deep-show` | all three |

Twins, each one edit to `scripts/proof-binaries.mjs`:

- `literal-files-unfollowed`: a string literal naming a test file is no longer followed (the behaviour the issue saw
  on main `c1a98fec9`).
- `package-tests-only`: only `packages/*/test/**` files named as literals are followed, not `tests/**`.
- `hub-without-hook`: the hub's binaries are only `deep-show`, so `deep-hook` is never selected or placed.

## Results (this Mac, 2026-12-18)

- Base `03dd57e00`: 2 pass, 0 fail (under 1 s). Selection was
  `{"target":["deep-hook","deep-show","deep-evidence"],"hub":["tests/acceptance/3178/suites.test.ts"]}`.
- Each twin laid by hand: both tests fail at an `AssertionError`; for the first test,
  `literal-files-unfollowed` and `package-tests-only` give `target []`, `hub-without-hook` gives
  `target ["deep-show","deep-evidence"]`. The file was restored byte for byte after each (`cmp`).
- `scripts/comment-ratchet.mjs` and `scripts/wait-ratchet.mjs` print BLOCKED in the git-less export (no merge base;
  `git ls-files` fails), so they were not run to a verdict. The test file has no comment lines and no timers.
- Not run: `node scripts/proof.mjs before` itself, which builds and starts hubs.
