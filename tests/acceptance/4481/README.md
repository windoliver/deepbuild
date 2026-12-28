# Acceptance tests for #4481: a native oxc_parser test lister retires checks-command's typescript runtime dependency

Written first, blind, from issue #4481 as saved for the job (title and body: opening paragraph, Epic/Parent/Design
line, Runs on line, Scope, two acceptance criteria, Proof line and Depends on), the design sections it links (Numbers
version 0 has to hold, with "Every task carries its own budgets" and "The reference Macs") and base commit `f3f4f4d75`
(`f3f4f4d75167bfd9df952b93b4e537c35652e7c3`), by a job that never saw an implementation, a diff of one, or any other
worktree, branch, stash or pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding).

## Files, one per criterion

| File | Criterion | Tests |
|---|---|---|
| `ac1-dependency.test.ts` | AC1 `#4481.454ffe59`: no `typescript` in `packages/checks-command/package.json` `dependencies`; `listSource` and `focusesTests` list the feature files as the base lister does in a process where `typescript` can't be imported; planted: the base's `package.json` and lister | 3 |
| `ac1-identical.test.ts` | AC1 `#4481.454ffe59`: the base lister's `{test, file, line, tagged, names}` and `focusesTests` on every test file in the repo, and on the feature files | 2 |
| `ac1-budget.test.ts` | AC1 `#4481.454ffe59`: ≥ 25× p50 speedup over the base lister, 20 passes a side, and one long-lived `deep-js-list` peaking under 5 MB | 1 |
| `ac1-planted.test.ts` | AC1 `#4481.454ffe59`: planted `skips-nested` and `ignores-only` fail the identity judge, and the real lister passes it | 2 |
| `ac2-suites.test.ts` | AC2 `#4481.3b377c7a`: every `packages/checks-command` test that passed at the base passes, and no other fails; planted: a run losing one pass and adding one failure | 2 |
| `helpers.ts` | the criterion IDs, the three listers (reference, real, planted), the repo's test files and the feature files, the identity judge, the driver call, p50, the machine check and the suites' regression judge | |
| `fixtures/reference/listing.ts`, `fixtures/reference/controls.ts` | the base's `listSource` and `focusesTests` (and the `isControl` they need) without comments, importing `typescript` from the root's dev dependency: the reference the change is compared with | |
| `fixtures/listings.ts` | one file's five listings: `' > '` (Vitest), `' '` (Jest), `' '` with `{ node: true, focus: false }` and `{ node: true, focus: true }` (node:test), and `focusesTests` | |
| `fixtures/driver.ts` | a Node process that loads one lister and either lists files (with `typescript` imports refused when asked) or times 20 passes after a warm-up, then reads the peak of every `deep-js-list` process it started | |
| `fixtures/features/*.test.ts.txt` | five sources the rules name: nesting four deep, `.only` / `{ only: true }` / `describe.only`, `fit` / `fdescribe`, the skipping and unsure modifiers with `tags` and `@module-tag`, and node:test's marks and focus | |
| `fixtures/planted/skips-nested.ts` | the real `listSource` with only top-level tests kept | |
| `fixtures/planted/ignores-only.ts` | the real `listSource` and `focusesTests` given the source with `.only`, `fit`, `fdescribe` and `only:` taken out | |
| `fixtures/base-report.json` | the `packages/checks-command` suites' passed and failed tests at the base, read once on this machine | |
| `lane.json`, `tsconfig.json` | why the folder runs alone, its timed and slow files; the type check, as #4354's | |
| `BASE-FAILURE.txt` | the suite run once at the base | |

## The surface under test

- `listSource(source, file, joiner, how?)` and `focusesTests(source, file)` from
  `packages/checks-command/src/listing.ts`, the public entry the issue keeps, with the joiners and options
  `listedIn` in `packages/checks-command/src/index.ts` passes at the base. No wire protocol of `deep-js-list` is
  assumed: the tests call these two functions and nothing else of the implementation.
- `packages/checks-command/package.json`, read as JSON.
- The `deep-js-list` process, only in `ac1-budget.test.ts`, found as a descendant of the driver whose program is named
  `deep-js-list`, after 20 passes. Its peak is macOS `footprint`'s `phys_footprint_peak` for that PID
  *(ours: the physical footprint, which counts what the process dirtied, the way the design's memory budgets read
  processes)*; on Linux `/proc/<pid>/status` `VmHWM`.
- The `packages/checks-command` suites, run as `vitest run packages/checks-command` from the repo root with the JSON
  reporter, compared test by test with `fixtures/base-report.json`.

## Readings where the issue leaves a choice

- "Every existing test file in this repo": every file `git ls-files` lists matching `\.(test|spec)\.[cm]?[jt]s$`,
  7,890 at the base, fixtures included *(ours: a file's tool isn't known from its name, so each file is listed all
  five ways)*. The test also needs more than 1,000 of them, so an empty list can't pass.
- "Identical": `JSON.stringify` of each listing equal to the base lister's, order and absent `names` included.
- The reference is the base's lister copied into `fixtures/reference/`, so it doesn't change when `listing.ts` does.
  `ac1-identical.test.ts` passes at the base, where the two are the same code; it proves no regression, and the
  planted twins show its judge can fail.
- "Retiring the typescript runtime dependency" is read two ways: the `dependencies` key, and a driver process whose
  module loader refuses `typescript` running the real `listSource` and `focusesTests` to the base lister's listings
  *(ours: a lister that still loads the compiler from the root's `node_modules` would keep the dependency in fact)*.
- "≥ 25× p50 speedup": one pass is `listSource(source, file, ' > ')` and `focusesTests(source, file)` over every test
  file, each source given a unique last line so no cache answers; one warm-up pass, then 20 timed passes a side in
  separate Node processes, the base lister first. Speedup is the base's p50 over the change's.
- "< 5 MB peak RAM": 5,000,000 bytes, decimal, as #37's suite reads the perf lane's MB; read from the one long-lived
  `deep-js-list` after the change's 20 passes. Exactly one such process must serve them ("starts once").
- Timing: the design counts a time only on a reference Mac on mains power, Low Power Mode off, thermal state nominal;
  a run off one, or with the 1-minute load past the cores, is skipped `INCONCLUSIVE` with its readings, never PASS.
  The memory peak doesn't depend on load, so only the machine gates it. This Mac is a reference Mac (Mac17,10, M5
  Max, 64 GiB), shared with other sessions, so most runs here read the timing `INCONCLUSIVE` by load. Each run logs
  the machine, the load at start and on both sides, all 40 times, both p50s and the peak.
- The planted listers wrap the real `listSource` so each spoils exactly one thing, and run on the feature files, where
  each spoil shows. `skips-nested` must differ on `nested.test.ts` in the Vitest, Jest and node:test listings and
  never in `focusesTests`; `ignores-only` must differ on the focused files' Vitest, focused node:test and
  `focusesTests` listings and never on `nested.test.ts`. Each test then expects no difference for the real lister.
- "Zero regressions across the packages/checks-command suites": a test that passed at the base must pass, and a test
  that failed at the base may still fail. At the base on this machine 42 of 58 pass; the 16 that fail need pytest
  plugins, pnpm or go this machine lacks (`fixtures/base-report.json`). A run on a machine with those tools passes more,
  which is no regression. The check runs from the repo root so the root's `vitest.config.ts` and setup apply, as they
  do in the unit lane; a package's `dist/` must be built first (`npm run build --workspaces`), as at the base.
- `twins.json` isn't written: the planted listers are wrappers of the changed `listing.ts`, not lines of it a blind
  job can see, and the tests import them beside the real lister.

## Run them

```sh
npm ci
npm run build --workspaces
cargo build -p deep-js-list
NO_COLOR=1 npx vitest run tests/acceptance/4481 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4481/tsconfig.json
```

The `deep-js-list` binary is the implementation's to build and find (`target/debug/deep-js-list` or
`target/release/deep-js-list`); this suite builds no Rust. No hub, network, model or GPU is used. The
`packages/checks-command` suites take about 4 minutes, the repo-wide identity check about 1 minute at the base, and the
budget about 3 minutes at the base, all under load.

## What the implementer adds outside this folder

`crates/deep-js-list/` with the `deep-js-list` binary; `listSource` and `focusesTests` that start it once and keep the
base's results; `typescript` out of `packages/checks-command/package.json` `dependencies` (and the package README's
deviation for it); the release shipping the binary beside deep-hook.
