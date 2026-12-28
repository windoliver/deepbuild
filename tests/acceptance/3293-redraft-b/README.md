# Blind redraft (b) for #3293.5e7eda0a: #3178 AC1 runs in the before lane

Drafted blind from:

- issue #3293's body, saved verbatim for this job;
- `AGENTS.md`, `docs/technical-design.md` (Dogfooding) and `docs/parallel-proof.md` ("Binaries for tests");
- the base commit `03dd57e0064c72f44e739857122c8c46b74dbd2a`, where I read `scripts/proof-binaries.mjs`
  (`selectBinaries`, `placeHubBinaries`), `scripts/proof-runs.mjs` (`runTests`, `twinOverlay`), `scripts/proof.mjs`,
  `tests/acceptance/3178/suites.test.ts`, `tests/acceptance/27/redraft-3178/world.ts` (`setupHome`) and
  `tests/acceptance/1832/README.md` (the line form of twins).

## The surface

The criterion's verdict depends on one thing the lane decides: whether the copy the before lane runs
`tests/acceptance/3178/suites.test.ts` in has `deep-hook` (and `deep-show`) in its `target/debug/`. `runTests` in
`scripts/proof-runs.mjs` asks `selectBinaries` which binaries to build and which files are hub files, then calls
`placeHubBinaries(copy, bin, hub.includes(file) ? target : [])` before running the file. The tests call those two
exported lane functions on this checkout, as the lane does, with stand-in built files in a temporary `bin/` and a
temporary copy whose `target/debug/` holds only `deep-hook.d` (the state the issue describes). A real before-lane run
needs a cargo build and the hub's timed suites, which this job may not run; it is the issue's own Mac run.

## Running

```sh
node --test 'tests/acceptance/3293-redraft-b/*.test.mjs'
```

About 2 s. It runs `cargo metadata --offline` (through `selectBinaries`), no cargo build, no hub, no timer. In the
lane this file names `tests/acceptance/3178/suites.test.ts`, so the lane gives it the hub's binaries too: one build,
never a different verdict.

## Criterion → test → assertion → wrong program

| Criterion | Test (`before-lane.test.mjs`) | Asserts | Wrong programs (twins) it fails on |
|---|---|---|---|
| `#3293.5e7eda0a` | `#3293.5e7eda0a the before lane runs tests/acceptance/3178/suites.test.ts with deep-hook and deep-show built into its copy's target/debug/` | the lane counts the 3178 file a hub file with `deep-hook` and `deep-show` in its target, and after `placeHubBinaries` the copy's `target/debug/` holds this side's `deep-hook` and `deep-show` | `no-named-test-files`, `own-folder-only`, `hub-binaries-not-placed` |
| `#3293.5e7eda0a` | `#3293.5e7eda0a every binary a file run by a row of tests/acceptance/3178/suites.test.ts needs from target/ is given to that file` | the seven rows are there, at least one file the rows run (row files and redraft folders, found as the 3178 file finds them) needs `deep-hook`, and every target binary any of them needs is in the 3178 file's target | `no-named-test-files`, `own-folder-only` |

Twins (line form, each editing `scripts/proof-binaries.mjs` at one place):

- `no-named-test-files`: `selectBinaries` follows no test file named by path, as before #3293.
- `own-folder-only`: it follows a named test file only inside the naming test's own folder.
- `hub-binaries-not-placed`: `placeHubBinaries` copies every name except `deep-hook` and `deep-show`.

## Run results (this machine, 2026-12-18)

- Base `03dd57e0`: `node --test tests/acceptance/3293-redraft-b/before-lane.test.mjs`: 2 pass, 0 fail. The base
  already holds the follow of named test files, so this suite passes there.
- `no-named-test-files` laid by hand: both fail at assertions ("the lane runs tests/acceptance/3178/suites.test.ts in
  its group with no hub binaries", and "the lane gives … target [], short of what the files its rows run need").
- `own-folder-only` laid by hand: both fail at the same assertions.
- `hub-binaries-not-placed` laid by hand: the first fails ("the copy's target/debug/ holds no deep-hook"), the second
  passes.
- After each, `scripts/proof-binaries.mjs` was restored and compared byte for byte (`cmp`): identical.
- `node scripts/comment-ratchet.mjs` and `node scripts/wait-ratchet.mjs` print BLOCKED in this git-less export (no
  merge base; git can't list files). The suite has no comment lines and no timers.
