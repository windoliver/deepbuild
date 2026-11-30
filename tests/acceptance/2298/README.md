# Acceptance tests for #2298: licenses and advisories read before a release

Written first, blind, on 2026-11-29, by a job that saw no implementation of #2298. Its inputs:

- **Issue #2298**, its live body (it has no comments): the Scope, the six criteria and the Proof line.
- **The design sections the issue links** (`node scripts/design-section.mjs --issue 2298 --all`): How it installs; Threats, and what stops each one; Built to be hard to get wrong; How we know version 0 works.
- **The base commit `76c7deb945f173527b3ea59b064cae47690b689d`** (`origin/main`), read for the rules and the surfaces the tests go through: `AGENTS.md`, `CONTRIBUTING.md`, `GLOSSARY.md`, `docs/adr/0001-code-carries-no-comments.md`, `docs/parallel-proof.md` (section 12a, and what it says of timed and slow files), `scripts/repo-rules.mjs` and `scripts/repo-rules.json`, `scripts/fetch-lock.mjs` and `scripts/fetch-lock.json`, `scripts/lanes.mjs` and `scripts/lanes-lists.mjs`, `scripts/preflight.mjs`, `scripts/open-issues.mjs`, `scripts/benchmark.mjs` (`fingerprint`, `judgeLimit`), `benchmarks/budgets.json`, `scripts/proof-change.mjs` and `scripts/proof-runs.mjs` (criterion IDs, tags, the before lane), the lints a new suite's files meet, the commit that added `advisories.ignore` (#2326, `4f89a3bbf`) with `reports/2326.md`, and the suites 1114, 1143, 1832, 2326, 2403, 3033, 3454, 3622 and 3698 for form.

Per AGENTS.md the implementing agent doesn't edit these files. A dispute goes to a blind redraft by this job.

## Run

```sh
npm ci      # once, if node_modules is missing: the suite draws its generated cases with fast-check
node --test --test-concurrency=1 --test-reporter=spec tests/acceptance/2298/*.test.mjs
```

It needs Node 24, git and cargo. Cargo is looked for on `PATH`, then in `/opt/homebrew/opt/rustup/bin` and `~/.cargo/bin`. The run is offline. On the base it took 45 s on a 20-core Windows 11 ARM64 machine (`BASE-FAILURE.txt`), about half of it two runs of the repo rules on the checkout.

`budgets.test.mjs` is the suite's one timed file (`lane.json`), so `scripts/affected.mjs` runs it only with `--timed`; the lanes run the other seven files alone, as `lane.json` asks.

Every fixture is made at run time in a scratch folder under the system's temporary folder (`da2298-*`), removed when the test process exits. Nothing is written to the checkout. Every process a fixture test starts gets a `HOME` (and `USERPROFILE`) of its own in that folder, no `DEEP_*` or `GIT_*` variable of the caller's, `CARGO_NET_OFFLINE=true`, `npm_config_offline=true` and proxies that refuse every connection, so a program that reaches for the network fails; it keeps the machine's toolchain through `RUSTUP_HOME`, `CARGO_HOME` and `RUSTUP_TOOLCHAIN`, the channel `rust-toolchain.toml` pins. Messages write the temporary folder `<tmp>`, the checkout `<checkout>` and every home folder `~`.

## Criteria and tests

IDs are `#2298.` and the first 8 hex digits of the SHA-256 of the criterion's text, trimmed, white space collapsed (`scripts/proof-change.mjs`, `criterionId`). Each tagged test carries its ID as the first word of its title.

| Criterion | ID | File | Tests |
|---|---|---|---|
| AC1: on main the reading passes and prints what it read; GPL-3.0-only fails, `MIT OR GPL-3.0-only` passes, `MIT AND GPL-3.0-only` fails | `#2298.84ee5732` | `ac1-main.test.mjs` | *on this checkout the repo rules … read the licenses … pass, and print …* |
| | | `ac1-expressions.test.mjs` | *in a fixture workspace a locked crate under GPL-3.0-only fails …*; *over generated expressions …* (48 crates, seed 2298); *from the Scope: a locked crate with no license field fails …* |
| AC2: the GPL crate two levels below a listed crate still fails, naming it and its chain | `#2298.60dc3cf1` | `ac2-transitive.test.mjs` | *a GPL crate two levels below a crate the rules list fails …* |
| AC3: MPL-2.0 passes by `dev_allow` only through a dev-dependency; exception rows; a stale row | `#2298.890f54b1` | `ac3-development-only.test.mjs` | *a crate under MPL-2.0 passes by dev_allow when only a dev-dependency reaches it …* |
| AC4: the advisories step's six cases on a fixture snapshot | `#2298.76c82258` | `ac4-advisories.test.mjs` | *against a fixture snapshot the advisories step fails a lock at 1.1.0 …*; *over generated versions …* (24 crates and 24 npm packages, seed 2298) |
| AC5: BLOCKED for a missing and for an old snapshot; runs at 14 days | `#2298.69c686df` | `ac5-snapshots.test.mjs` | *as the release preflight runs it, the advisories step reads BLOCKED …* |
| AC6: the two budgets on the reference Mac | `#2298.bab2e4ed` | `budgets.test.mjs` (timed) | *the license reading adds under 2 s …*; *the advisories step takes under 30 s …* |
| The five planted wrong programs | none | `plants.test.mjs` | five tests, one a plant; they pass on the base and carry no ID, since they prove the judges, not a criterion |

## The surfaces the tests assume

The implementation is built to exactly these. Everything else is free.

### 1. `scripts/repo-rules.json`

- `licenses: { allow: [string], dev_allow: [string], exceptions: [{ package, version, license, why }] }`, as the issue writes it. Each of the four fields of a row is a non-empty string.
- `advisories: { ignore: [{ id, package, why, issue }] }`. The base already holds the key, with an empty list. `issue` is the issue's address, `https://github.com/windoliver/deepbuild/issues/<n>`, as the rows #2326 landed wrote it.

### 2. The license reading is a check of the repo rules, named `licenses`

- It runs inside `node scripts/repo-rules.mjs`, the command the lint lane already runs (`checks` → `lint` in `scripts/lanes.mjs`), and prints as that script's checks do: lines `<STATE> licenses: <message>`, with STATE one of `PASS`, `FAIL`, `INVALID`, `BLOCKED`, `NOTE`.
- **It passes** when the output holds at least one `PASS licenses: ` line and no `FAIL`, `INVALID`, `BLOCKED` or `INCONCLUSIVE licenses: ` line.
- **A package fails** on a `FAIL licenses: ` line that holds its name and version as `<name> <version>` (`<name>@<version>` and `<name> v<version>` are read too) and its expression exactly as its manifest writes it. No `PASS licenses: ` line stands beside a failure.
- **The chain** is on that same line: the name of every crate between the workspace's own crate and the failing one, the crate the rules list among them. Their order and the words between them are free. A crate that is no part of the chain isn't named on the line.
- **A stale exception row** is a `FAIL licenses: ` line that holds the word `stale` and the row's `<package> <version>`.
- **An exception row used** is named as `<package> <version>` on a `PASS licenses: ` or `NOTE licenses: ` line.
- **What it read**, on its `PASS` and `NOTE` lines when it passes: `<n> crates`, `<m> npm packages` and `<k> distinct expressions` (`distinct license expressions` is read too), each number in digits, with or without thousands commas.
- A third-party crate is a `[[package]]` of `Cargo.lock` with a `source`; a third-party npm package is an entry of `package-lock.json`'s `packages` under `node_modules/` that is no `link`. A development-only npm package carries the lock's `dev: true`.
- It finds its workspace as `scripts/repo-rules.mjs` does on the base, the folder above `scripts/`, and reads that workspace's `scripts/repo-rules.json`, `Cargo.lock` (through `cargo metadata --locked --offline`, run from inside the workspace so its `.cargo/config.toml` holds), `package-lock.json` and each installed package's `package.json` under `node_modules/`.

### 3. A fixture workspace

`buildWorkspace` (`helpers.mjs`) makes one for each case, as `<scratch>/workspace`, a git repository with one commit:

- `scripts/`: a copy of this checkout's whole `scripts/` folder, with `scripts/repo-rules.json` and `scripts/fetch-lock.json` replaced by the fixture's. So **the code under test imports only `node:` built-ins and files under `scripts/`**, as `scripts/repo-rules.mjs` and `scripts/fetch-lock.mjs` do on the base: a fixture's `node_modules` holds only the fixture's packages.
- `Cargo.toml` (a workspace of one member), `app/Cargo.toml` (the crate `da2298-app`, whose dependencies are the rows of the fixture's `deps`), `Cargo.lock` written by `cargo generate-lockfile --offline`, and `.cargo/config.toml`, which replaces crates.io with the directory source `<scratch>/registry`. Each fixture crate sits there as `<name>-<version>/` with its `Cargo.toml`, an empty `src/lib.rs` and a `.cargo-checksum.json`, so the lock gives it `source = "registry+https://github.com/rust-lang/crates.io-index"` and a checksum, and `cargo metadata --locked --offline` reads its `license` from its own manifest.
- `package.json`, `package-lock.json` (lockfileVersion 3) and `node_modules/<name>/package.json` for each fixture npm package; `.gitignore` leaves `node_modules` out, as the repo's does.
- `scripts/repo-rules.json`: `licenses` with the issue's thirteen in `allow`, its two in `dev_allow` and the case's `exceptions`; `advisories.ignore` with the case's rows; `deps` with a row for each dependency `app/Cargo.toml` and `package.json` declare, in the base's own form; `allowedFindings: []`.
- The repo rules are run there as `node scripts/repo-rules.mjs` from the workspace's root. Only their `licenses` lines are read: the other checks say what they say about a folder that is no DeepBuild checkout.

### 4. The advisories step

- `scripts/lanes.mjs`'s `releaseLanes`, the base's list of the lanes only the release preflight runs, holds an entry named `advisories` with at least one command, each naming its script by its path from the checkout's root (`[process.execPath, 'scripts/<file>.mjs', …]`), as every lane's does. No entry of `checks` is named `advisories` or runs one of its commands.
- The tests run those commands in order from a fixture workspace's root, as `runLanes` runs a lane from the checkout's, with the environment the release preflight gives a lane: `DEEP_PREFLIGHT=release`, and `DEEP_OPEN_ISSUES` naming a JSON file of the run's open issues, `[{ "number": 2298, "body": "…" }]` (`scripts/open-issues.mjs`). `DEEP_FETCH_NETWORK` is unset.
- It reads the workspace it runs in: `Cargo.lock`, `package-lock.json`, `scripts/repo-rules.json` and `scripts/fetch-lock.json`.
- It prints lines `<STATE> advisories: <message>`.
- **It passes** when it exits 0 with at least one `PASS advisories: ` line and no `FAIL`, `INVALID`, `BLOCKED` or `INCONCLUSIVE advisories: ` line.
- **A match fails** on a `FAIL advisories: ` line that holds `<package> <version>` (as above), the advisory's ID and the first fixed version; the step exits non-zero and prints no `PASS advisories: ` line.
- **An ignore row used** is printed: its ID is on an `advisories` line that is no `FAIL` line.
- **A stale ignore row** is a `FAIL advisories: ` line that holds the word `stale` and the row's ID.
- **An advisory that says only that a package has no maintainer** is printed: the package's name, or the advisory's ID, is on an `advisories` line that is no `FAIL` line.
- **BLOCKED**: a `BLOCKED advisories: ` line that holds the row's `path`, and for an old snapshot its commit's day as `YYYY-MM-DD` (the day in UTC, or the machine's local day); the step exits non-zero, prints no `PASS advisories: ` line, and the first line of its output that starts with `FAIL`, `INVALID`, `BLOCKED` or `INCONCLUSIVE` starts with `BLOCKED`, which is how `runLanes` reads a lane's state.

### 5. The snapshots' rows, the cache and the archives

- **The rows** are the two rows of `scripts/fetch-lock.json`'s `files` (`{ path, url, sha256, size, credit }`) whose `url` names the repository `rustsec/advisory-db`, the advisory database for Rust crates, and `github/advisory-database`, the one that covers npm packages, each at a commit by its 40 hex characters, as `https://codeload.github.com/<owner>/<repo>/tar.gz/<commit>` does. A fixture's lock holds those two rows with the checkout's own `path` and `credit`, the commit in the URL replaced by the fixture's, and `sha256` and `size` those of the fixture archive. The planted steps bring rows of their own.
- **The cache** is the lock's own: `~/.deepbuild/fetched/<path>`, under the home folder of the step's process (`HOME`, or `USERPROFILE` on Windows). The tests point the step at a fixture cache by that variable alone. A snapshot absent from the cache is a row whose file isn't there.
- **An archive** is what `git archive` writes for a commit, gzipped: a pax global header whose comment is the commit's ID, one top folder `<repo>-<commit>/`, and every entry's modification time the commit's time. **The snapshot's commit date is that time.** `git get-tar-commit-id` reads the fixture's commit, and tar unpacks it.
- **The Rust archive** holds `crates/<crate>/<ID>.md`: a fenced `toml` block with `[advisory]` (`id`, `package`, `date`, `url`, and `informational = "unmaintained"` on the advisory that says only that a crate has no maintainer) and `[versions]` (`patched = [">= 1.2.0"]`, or `patched = []`), then a title and a paragraph.
- **The npm archive** holds `advisories/github-reviewed/<yyyy>/<mm>/<ID>/<ID>.json`: one OSV record with `id`, and `affected: [{ package: { ecosystem: "npm", name }, ranges: [{ type: "ECOSYSTEM", events: [{ introduced: "0" }, { fixed: "1.2.0" }] }] }]`.
- These two layouts are written from the two databases' published form as this job knows it, with no network. If the real archives differ, the fixture is wrong and goes to a redraft.

### 6. The run's date

The step reads the machine's clock; no flag or variable gives it a date, since a way to give one would be a way to pass an old snapshot. The tests date the snapshot instead: a fresh one is committed a day before the fixture is made, the 15-day one 15 days and an hour before, the 14-day one 14 days less an hour. The hour is room for the seconds between making a fixture and the step's read, so the step may count the age in seconds or in calendar days.

### 7. The budgets

- `scripts/benchmark.mjs`'s `fingerprint` and `judgeLimit`, run in a child process, judge both: five runs after a warm-up, each with the one-minute load at its start and end. PASS passes and FAIL fails. Anything else fails with a message that starts `INCONCLUSIVE:` (or `BLOCKED:`), never a pass. Off a reference Mac the test takes one reading after the warm-up and reports it with the load.
- **What the license reading adds** is the time of `node scripts/repo-rules.mjs` on this checkout less the time of the merge base's repo rules over the same checkout: the merge base's `scripts/` folder, unpacked from `git archive` into a scratch folder, with its `repo-rules.mjs` told its root is this checkout (each `import.meta.url` in it replaced by the checkout's script's address). The two are run in pairs, and a pair's difference, never below 0, is one run.
- **What the advisories step takes** is the time of its commands on this checkout with `DEEP_PREFLIGHT=release`, against the snapshots in the machine's own cache. With a snapshot missing or old there the step reads BLOCKED and so does the test.

## Readings where the issue leaves a choice

1. **Where the reading runs.** The Scope says "the repo-rules check reads the license", so the reading is a check of `scripts/repo-rules.mjs`, not a script beside it. Its name, `licenses`, is the key's.
2. **What a fixture crate is.** A crate the lock holds from the registry, served offline by a directory source: `cargo metadata --locked --offline` reads it as it reads a crate of main's lock.
3. **AC1's three cases** are one crate, `da2298-subject` 0.3.0, a direct normal dependency, in three workspaces.
4. **The generated expressions** follow the Scope's rules and no more: one license; two to four joined by `OR`, by `AND` or by a slash (`/` and ` / `, both of which main's lock uses); an `OR` chain in parentheses; an `AND` of licenses and parenthesized `OR` chains; an `OR` of licenses and parenthesized `AND` chains. A license is one of the thirteen, `Apache-2.0 WITH LLVM-exception` as one name, or one of ten the list lacks, `GPL-2.0-only WITH Classpath-exception-2.0`, `MIT-0` and `BSD-3-Clause-Clear` among them. `AND` beside `OR` with no parentheses is never drawn, since the issue states no precedence, nor an allowed license with another exception. fast-check draws them from the seed in the test's message; the failing ones are listed shortest first.
5. **AC2's chain** is `da2298-app` → `da2298-listed` 1.4.0 (a row of `deps`) → `da2298-between` 0.7.0 → `da2298-leaf` 2.1.0 (GPL-3.0-only), beside `da2298-bystander` 0.5.0, a second listed crate that is no part of it. The test first requires `PASS deps: ` in the same run, so the crate above is one the rules list.
6. **AC3's reaches.** `da2298-weak-copyleft` 1.0.0 (MPL-2.0) is a dependency of `da2298-harness` 1.0.0 (MIT), which `da2298-app` declares as a dev-dependency, a normal dependency, a build dependency, or under `[target.'cfg(target_os = "freebsd")'.dependencies]`, a target no machine this suite runs on is. The row is tried in each of the three failing reaches. "After the lock moves" is the same workspace with the crate at 1.0.1 and the row still naming 1.0.0.
7. **AC4's lock** holds the crate `da2298-flawed` and the npm package `da2298-flawed-package` at the same version (1.1.0, 1.2.0 or 1.10.0), and `da2298-orphan` 0.4.0. The snapshot holds `RUSTSEC-2026-9801` (patched `>= 1.2.0`), `GHSA-2298-cfgh-jmpq` (fixed 1.2.0) and `RUSTSEC-2026-9802` (unmaintained, on `da2298-orphan`). The lock at 1.1.0 must fail both packages. The stale case is the two ignore rows over the lock at 1.2.0.
8. **"An open issue"** is the row's `issue` address with its number in the run's open issues (`DEEP_OPEN_ISSUES`). The step has no network, so no test plants a closed one.
9. **AC5** takes each snapshot absent in turn and each aged 15 days in turn, the other fresh; at 14 days both are that old.
10. **The generated versions** are 24 pairs of a locked and a first fixed version, each part drawn from 0, 1, 2, 9, 10, 11, 20, 99 and 100, equal pairs among them, for 24 crates and 24 npm packages in one lock.
11. **The count of distinct expressions** must be printed; its value isn't checked, since the issue doesn't say what makes two expressions one.

## Where the base tree and the issue disagree

The issue's reading was made on `331b68be` (Nov 11). On the base, `76c7deb9` (Nov 29):

1. **Crates.** `Cargo.lock` holds 1,249 third-party crates, 1,214 from the registry and 35 from five git repositories; the issue says 1,239, 1,202 and 37 from four. `ac1-main.test.mjs` counts the lock it runs on and requires that number, so it needs "1,249 crates" on the base.
2. **npm.** `package-lock.json` holds 578 third-party packages, as the issue says, 571 of them with npm's `dev` mark where the issue says 572.
3. **MPL-2.0.** Nine crates are under MPL-2.0 alone, not three: `cbindgen` 0.28.0, `dwrote` 0.11.5 and `option-ext` 0.2.0, and `symphonia`, `symphonia-bundle-mp3`, `symphonia-codec-alac`, `symphonia-common`, `symphonia-core` and `symphonia-metadata`, all 0.6.1, which `deep-codecs` reaches through a normal dependency. With three rows alone the reading can't pass on this tree. The test requires the issue's three rows and reads any further row as the reading must: named as used on a `PASS` or `NOTE` line. Whether the six get rows or leave the lock is not this suite's to decide.
4. **`advisories.ignore`** is already in `scripts/repo-rules.json` (#2326), empty; `deps` holds 726 rows across 118 files where the issue says 470 across 81.
5. **The repo rules' own budget.** `benchmarks/budgets.json` already holds the task `repo-rules` (`node scripts/repo-rules.mjs`, p50 1 s, p95 2 s, 50% margin against the merge base), which a reading that adds up to 2 s would break. This suite reads only the criterion's two numbers and requires no task.
6. **What holds.** Every third-party crate and package carries a license; six expressions use a slash; the twelve `lightningcss` packages are under MPL-2.0 and `caniuse-lite` under CC-BY-4.0, all with the `dev` mark; the thirteen allowed licenses satisfy every other expression.

## How each test fails on a wrong program

On the base every tagged test fails at its own assertion because the feature is missing (`BASE-FAILURE.txt`). The five programs the criteria name are in `plants/`, in test code, and `plants.test.mjs` runs each criterion's judge on its plant:

| Plant | Criterion | What it gets wrong | Where its judge fails it |
|---|---|---|---|
| `plants/any-allowed-name.mjs` | AC1 | passes an expression that contains an allowed name | the `MIT AND GPL-3.0-only` case alone, where it prints `PASS licenses`; and, at seed 2298, 10 of the 48 generated expressions |
| `plants/direct-rows-only.mjs` | AC2 | reads only the crates and packages `deps` names | it passes the fixture workspace, and the judge finds no `FAIL` line for the GPL crate |
| `plants/dev-allow-for-all.mjs` | AC3 | applies `dev_allow` to every package | the normal, build and other-target cases, where it prints `PASS licenses`, and never the dev-dependency |
| `plants/versions-as-text.mjs` | AC4 | compares versions as text | the lock at 1.10.0 alone, which it fails as below 1.2.0; and, at seed 2298, 4 of the 48 generated packages |
| `plants/pass-with-no-snapshot.mjs` | AC5 | leaves out a snapshot that isn't in the cache | the two absent cases, where it prints `PASS advisories` |

The first three are entries to `plants/planted-reader.mjs`, the last two to `plants/planted-step.mjs`; each entry names its one fault, and neither module runs without one. A plant is laid into a fixture workspace as `scripts/repo-rules.mjs`, or as the step's script, and run by the same commands as the real program, with rows of its own for the two snapshots. The suite has no `twins.json`: a twin kept as lines needs lines of an implementation that doesn't exist yet, and a whole file is what the twins lint refuses.

Before this suite was saved, the same two modules with no fault, laid over a copy of the base's `scripts/` in a temporary folder with an `advisories` release lane and two rows, passed the eight fixture tests (AC1's three, AC2, AC3, AC4's two and AC5); `judgeMainReading` was run on written outputs, and the merge base's repo rules over this checkout printed what this checkout's print. That folder is deleted.

## What the suite does not prove

- **AC1 on main:** that the count of distinct expressions is right, and that each exception row is needed. The test reads what the reading prints.
- **From the Scope, with no criterion:** a license-file crate passing by an exception row (the row's `license` for such a crate isn't stated); a soundness fault failing as a vulnerability does; a cached archive whose hash isn't its pin; a withdrawn advisory; a prerelease version, several patched ranges or an `unaffected` range; a crate from a git source; moving the pin with the lock's fetcher; the signed approval tag.
- **The chain's order.** Only its crates' names are read.
- **No network at all.** The tests give no route to one and switch cargo and npm offline; a program that opened a socket of its own without a proxy would not be caught.
- **The budgets** anywhere but a reference Mac on mains power, where they read INCONCLUSIVE. On a change whose merge base already holds the reading, the first measures what that change adds, which for an unrelated change is nothing. No task of `benchmarks/budgets.json` names the criterion, so the budget window lists it as unmeasured.
- **The real databases.** The step's read of the real, large archives is timed by the budget test and judged by nothing here.

## Files

- `helpers.mjs`: the environment, the processes, the state lines, the lanes as `scripts/lanes.mjs` declares them, the fixture workspace.
- `snapshot.mjs`: the fixture archives, their rows and the cache.
- `judges.mjs`: one judge a criterion, each returning the cases it found wrong.
- `generated.mjs`: the generated expressions and versions.
- `timing.mjs`: the budget judge and the merge base's repo rules.
- `plants/`: the five planted programs.
- `lane.json`: the folder runs alone, and `budgets.test.mjs` is timed.
- `BASE-FAILURE.txt`: the run on the base.
