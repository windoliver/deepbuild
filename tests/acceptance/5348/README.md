# Acceptance tests for #5348: release-stage's planted-variable check and JS blanking match digit-named plants

Written first, blind, from issue #5348 (its body: What happens, Scope, the two acceptance criteria), AGENTS.md and base
commit `fe5c2e690b`, by a job that never saw an implementation. The issue links no design section
(`node scripts/design-section.mjs --issue 5348` prints none). Never edit these; a dispute goes to this job's blind
redraft (design: Dogfooding). The test file holds no comments, so what it would say is here.

What this job read at base: `scripts/release-stage.mjs` (what `--here` builds and stages, its JS blanking
`process\.env\.(DEEP_[A-Z]+_PLANT)\b` over `deepbuild/packages/**/*.{js,cjs,mjs}`, and its check `DEEP_[A-Z]+_PLANT`
over every file of the staged packages), `scripts/lease`, `scripts/plant-lint.mjs` (a package names a plant variable
only as a `process.env.<name>` read, which the stage strips, or in its `plant.ts`), `packages/hub/package.json`,
`packages/hub/src/jobs.ts` (its `process.env.DEEP_454_PLANT` read), a search of the staged root folders and every
package's `src` for digit-named plants (only `packages/hub/src/jobs.ts` names one; `packages/jobs` is no workspace the
CLI loads, so the stage doesn't reach it), and for the format `tests/acceptance/5297` and `tests/acceptance/2137`.

## The surface assumed

- **"A staged tree that reads `process.env.DEEP_454_PLANT`"** is a tree the stage lays out in which a file still reads
  the variable after the stage's own blanking: a JS blanking that matches digits rewrites a `process.env.DEEP_454_PLANT`
  dot read in a workspace's built JS, so such a read never reaches the check. The test plants one built file the
  shipped hub's `dist/` holds, `packages/hub/dist/deep5348-planted.js`, whose one line is
  `export const plantedJobOf = () => process.env['DEEP_454_PLANT'];`: a read of that variable written the way
  `plant-lint.mjs` says the stage can't strip, which only the check can catch. A fix that strips bracket reads as well
  fails this test; this job judged it shouldn't, since the issue asks for digits in the two patterns, not a wider read.
- **"Refuses … and names the file"**: `release-stage.mjs` exits non-zero and its stderr holds
  `packages/hub/dist/deep5348-planted.js` (the base's message writes it as `deepbuild/packages/hub/dist/…`).
- **"A release build of this checkout"** is this checkout as `--here` stages it: the workspaces built with
  `npm run build --workspaces --if-present`, and the cargo release builds `--here` makes itself in `target/release`.
- **"No staged file names a `DEEP_<X>_PLANT`"**: no regular file under `<dir>` (`deepbuild/`,
  `deep-hook-<platform>-<arch>/`, `built-<platform>-<arch>/`, `stage.json`; symlinks not followed), read as bytes,
  matches `DEEP_[A-Z0-9_]+?_PLANT`, which holds the base check's `DEEP_[A-Z]+_PLANT`.
- **"Passes"**: exit 0 and `<dir>/stage.json` written.

## Run

From the repo's root, with the locked dependencies installed and the workspaces built (`npm ci --no-audit --no-fund`,
then `DEEP_LEASE_WAIT=60 scripts/lease npm run build --workspaces --if-present`):

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/5348/stage-digit-plants.test.mjs
```

Each stage runs as `scripts/lease node <script> --out <tmp>/deep5348-<label>-*/stage --here` with
`DEEP_LEASE_WAIT=60`, `RUSTC_WRAPPER` cleared and `CARGO_TARGET_DIR` the checkout's `target/`, where `release-stage.mjs`
reads its binaries. No grant in that wait fails the test as `INCONCLUSIVE: no build grant …`; a built CLI or hub
missing, a throttle that can't run, a stage that stops before its check (a non-zero exit whose stderr never says
"plant"), or no base script from git fails it as `BLOCKED: …`, never a pass.

There are three stages, run in this order: this checkout as built (first, so the cold cargo builds happen before
anything is planted), this checkout with the planted hub file, and the base's `release-stage.mjs` (from
`git show fe5c2e690b:scripts/release-stage.mjs`, written to `<tmp>/deep5348-base-script-*`, run with the checkout as its
working folder) with the same plant. The planted stage's result is judged by both criteria. The planted file is
written just before a planted stage and removed in a `finally` after it; `packages/hub/dist` is ignored by git, so a
file left by a killed run shows in no `git status` and would ship in the next stage, which is why the lane runs the
folder alone. Temp folders are `<tmp>/deep5348-*`, removed after the file. Cold, the first stage takes up to an hour.

## Criteria to tests

Each test's name starts with its criterion's ID: `#5348.` and the first 8 hex of SHA-256 of the criterion's text,
trimmed, white space collapsed (the same recipe gives #5297's `fcb6a357` and `4b54cbf5`).

| Criterion | ID | Test | Planted twin |
|---|---|---|---|
| 1. `node scripts/release-stage.mjs --out <dir> --here` refuses a staged tree that reads `process.env.DEEP_454_PLANT`, and names the file. | `#5348.070fc370` | `… refuses a staged hub file that reads process.env['DEEP_454_PLANT'], and names that file`: the planted stage. One assertion: `{ refused: true, namesPlantedFile: true }` | `… planted twin: the base's release-stage.mjs, whose check misses digits, stages that tree without refusing it, so the judge fails it`: the base's script on the same planted checkout. The same judge must not give `{ refused: true, namesPlantedFile: true }` |
| 2. `node scripts/release-stage.mjs --out <dir> --here` passes on a release build of this checkout, and no staged file names a `DEEP_<X>_PLANT` with or without digits. | `#5348.267f3c2a` | `… passes on this checkout's release build, and no staged file names a DEEP_<X>_PLANT with or without digits`: the stage of the checkout as built. One assertion: `{ exit: 0, stageJson: true, named: [] }`, `named` listing each `<name> in <staged path>` | `… planted twin: this checkout with a staged hub file reading DEEP_454_PLANT fails the judge, refused or naming it`: the planted stage's result. The same judge must not give `{ exit: 0, stageJson: true, named: [] }`: a stage that checks digits refuses it, and one that doesn't ships the name |

## On the base

`BASE-FAILURE.txt` records the one run at the base. What the base should show, from the issue and the base sources:

- Criterion 2's test fails: the stage exits 0 and writes `stage.json`, but `deepbuild/packages/hub/dist/jobs.js` names
  `DEEP_454_PLANT` (the hub's `process.env.DEEP_454_PLANT ?? this.d.plant`, which neither base pattern matches), and
  `named` lists it.
- Criterion 2's twin passes: the planted stage exits 0 and names `DEEP_454_PLANT` in `jobs.js` and in
  `deep5348-planted.js`.
- Criterion 1's test fails: the planted stage exits 0, `{ refused: false, namesPlantedFile: false }`.
- Criterion 1's twin passes: at the base, the base's script is the checkout's, and it refuses nothing.
