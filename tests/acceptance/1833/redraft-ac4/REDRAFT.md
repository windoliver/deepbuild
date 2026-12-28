# #1833 AC4 blind redraft: the planted updater is a feature build of deep-app

AC4's wrong-program test, redrafted blind at base `1c55869618` with #1833's first suite (`1d11d25434`, tests only).
Written from issue #1833 (`gh issue view 1833`: its scope, criteria and proof; no comments or linked pull requests),
the design section it links (How it installs: its Installs and updates paragraph; and Wrong programs, found by a
search), `AGENTS.md`, the first draft (`../README.md`, `../helpers.ts`, `../update-signature.test.ts`, `../lane.json`,
`../tsconfig.json`), `crates/deep-app/Cargo.toml` (its plant features), `scripts/release-stage.mjs` (its
`DEEP_<X>_PLANT` refusal, lines 136-203), `scripts/lease`, and for form `tests/acceptance/1454/helpers.ts` (its feature
build), `tests/acceptance/3569/helpers.ts` (a cargo build through `scripts/lease`), `tests/acceptance/1097-redraft-defaults/REDRAFT.md`
and `tests/acceptance/1809/redraft-ac4/` (lane file and tsconfig). No branch, pull request, diff, other worktree or
session was read.

**What reached this job beyond its inputs.** The dispute, in its instructions: that a shipped release app reads no
planted program's variable, with the Cargo.toml features and the release-stage refusal as the reason, and the plant's
pinned form below. I checked both reasons at the base, not the implementation.

**How the tree got here.** This job's worktree started at `origin/main` (`1454b7ab18`) without the first suite. It was
moved to `1d11d25434`, the first suite's commit on `1c55869618`. A second commit with the same message,
`91a761a881`, on the same parent, holds the same `tests/acceptance/1833/` files (`git diff --stat` of that path only,
empty); nothing else of it was read.

## What the redraft replaces

| Original (path › describe › it) | Criterion | Why the old expectation no longer holds | Replaced by |
| --- | --- | --- | --- |
| `tests/acceptance/1833/update-signature.test.ts` › AC4 #1833.95e1859e after an update the app is still the release's signed app › AC4 #1833.95e1859e (wrong program) an updater that re-signs the new app ad hoc (DEEP_APP_PLANT=updater-resigns-ad-hoc) fails, naming the designated requirement | #1833 AC4, `#1833.95e1859e` | It sets `DEEP_APP_PLANT=updater-resigns-ad-hoc` on the previous signed release's own `DeepBuild.app` and runs its `--update-from`. No shipped build carries a planted program: deep-app's wrong programs are read only in a build with their cargo feature, each "in no shipped build" (`crates/deep-app/Cargo.toml`), the design puts a plant "behind a build feature a release build refuses to compile" (Wrong programs), and `scripts/release-stage.mjs` refuses a release whose packages name a `DEEP_<X>_PLANT` variable. A right program's release app ignores the variable, updates and keeps the requirement, so the judge finds nothing and the test fails on a right program | `tests/acceptance/1833/redraft-ac4/update-signature.test.ts` › the same describe › the same it title with ` (redraft ac4)` |

## The plant, pinned

- **`plant-updater-resigns-ad-hoc`**, a cargo feature of `crates/deep-app`, in no shipped build, read with
  `DEEP_APP_PLANT=updater-resigns-ad-hoc`: its `--update-from <release folder>` signs the new app ad hoc and skips the
  check that the new app keeps the running app's designated requirement. The variable only picks this plant inside
  the feature's build; a build without the feature never reads it.
- **Built** from this checkout, debug, `cargo build --locked -q -p deep-app --bin deep-app --features
  plant-updater-resigns-ad-hoc` through `scripts/lease`, into `target/redraft-1833-ac4/`, a target folder of its own.
  A build that fails reads BLOCKED with cargo's output, and names the missing feature when Cargo.toml lacks it.
- **Used as the updater of the previous release's installed app:** the previous release's `DeepBuild-<version>.zip`
  is unpacked as the first draft does (`unpackApp`), its `Contents/MacOS/deep-app` is removed and the planted build
  copied in its place, and that binary runs `--update-from $DEEP_1833_RELEASE` with Finder's environment and the
  variable, so the bundle it runs from is the installed previous app. It must exit 0, as the first draft's `update`
  requires.
- **Judged** by the first draft's own judge: `releaseSignature` (the release's app signed with the Developer ID,
  notarized, its requirement and assessment read) and `differences` (the updated app's designated requirement and
  spctl assessment against the release's), copied exactly from `../update-signature.test.ts`, since a test file
  can't be imported without running its tests. The test passes only when a difference names the designated
  requirement, as the original's assertion and message say.

## Kept as they are

- The describe title, word for word; the it title, the original's with ` (redraft ac4)`; the criterion ID.
- The settings and readings: `DEEP_1833_RELEASE`, `DEEP_1833_PREVIOUS_RELEASE` and `DEEP_1833_DEVELOPER_ID`, read in
  the original's order through `../helpers.ts` (`onMac`, `release`, `developerId`), imported unchanged, so a missing
  release or identity reads BLOCKED naming it, before anything is built.
- The update's run (`finderEnv`, the 10-minute cap, the exit-0 requirement), the judge and the final assertion.
- One change in the scene besides the updater: the temp HOME the update runs with is made (`mkdirSync`); the original
  names it and leaves it for the app to make.
- Not redrafted: AC4's right-program test, and every other file of `../`. The original's wrong-program test is not
  edited; a person approves running it by hand with this one in its place.

## Run

```sh
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1833/redraft-ac4 --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1833/redraft-ac4/tsconfig.json
```

With the first draft's settings (`../README.md`, Settings) and cargo on PATH (`/opt/homebrew/opt/rustup/bin` is put
first). No workspace build is needed. The base run is in `BASE-RUN.txt`.
