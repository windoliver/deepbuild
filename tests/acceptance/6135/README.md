# Acceptance tests for #6135: a branch that builds the web player takes main with one command, and lands with no dist file resolved by hand and no join written by hand

Issue #6135: every pull request that builds the web player (`node scripts/player-wasm.mjs`) conflicts with every other one on the files that build writes under `crates/deep-player/web/dist`, and the later one resolves them, builds again and joins `refs/player/<set>` by hand. The owner ruled route 2 of the issue: one command, `node scripts/player-merge.mjs`, merges main and builds the player again.

Written first, blind, on December 19, 2026, at the base `c045b57061` (origin/main, "Merge pull request #6126"), by a job that never saw an implementation; `scripts/player-merge.mjs` does not exist at the base. Per AGENTS.md the implementing agent doesn't edit these files; a dispute goes to a blind redraft of this job (design: Dogfooding). Lean: one test a criterion.

## What was read

- The issue as it read on December 19, 2026: What happens now, Evidence, Options, three acceptance criteria and Proof. It had no comments.
- The design: `docs/technical-design.md`, `### Decided for the web player`, with the owner's ruling as an uncommitted row, "How a branch that builds the web player takes main (#6135)"; and `docs/parallel-proof.md` section 12b, which the issue links.
- The interface fixed before the work (Interface, below).
- At the base, for surfaces only: `scripts/player-wasm.mjs`, `scripts/player-sets.mjs`, `scripts/player-shaders.mjs`, `scripts/repo-rules.mjs` (its `player-sets` and `player-shaders` checks and their report lines), `scripts/lanes.mjs` (the lint lane runs `repo-rules.mjs`), `crates/deep-show/build.rs`, `scripts/proof-change.mjs`, `scripts/proof-runs.mjs` (twins), `scripts/twins-lint.mjs`, `scripts/alone-lint.mjs`, `scripts/lease`, `.gitignore`, `crates/deep-player/web/dist/sets.json` and `shaders.json`, and suite 4076 for the house shape.

Code was read only to learn the surfaces. Every expected value comes from the issue, the design row or the interface.

## Interface

As the brief fixed it:

- `node scripts/player-merge.mjs` takes no arguments. It runs in a branch's checkout whose remote `origin` holds `main` and `refs/player/<set>` for `figure`, `game2d` and `full`, and merges `origin/main` into the checked-out branch.
- It needs the toolchain `player-wasm.mjs` needs only when it builds.
- Output lines start `PASS player-merge: `, `FAIL player-merge: ` or `BLOCKED player-merge: `. Exit 0 when the merge is committed (or main is already in the branch), 1 when a conflict outside `crates/deep-player/web/dist` is left for a person, 2 when it is BLOCKED.
- When it built, its last line names the push: `git push origin refs/player/figure refs/player/game2d refs/player/full` (the sets it moved), and that push is a fast-forward of origin's refs.
- `player-wasm.mjs`, `player-sets.mjs`, `player-shaders.mjs` and `repo-rules.mjs` keep their rules, output and exit codes.

## Files

| File | Criterion | What it runs |
|---|---|---|
| `landing.test.mjs` | `#6135.13afedc5`, `#6135.141039e7` | the two-branch landing in a scratch origin, then the copy of main's own `node scripts/repo-rules.mjs` three times |
| `design.test.mjs` | `#6135.dee69763` | the rows under `### Decided for the web player` in `docs/technical-design.md` |
| `helpers.mjs` | | the scratch origin, its clones, git, the lease and the landing, run once and shared by both landing tests |
| `twins.json`, `twins/` | `#6135.13afedc5`, `#6135.141039e7` | two planted wrong programs (Wrong programs) |
| `lane.json` | | alone, and `landing.test.mjs` slow (Run) |
| `BASE-FAILURE.txt` | | what each file does on the base, by reasoning; not run |

## Run

```sh
node --test tests/acceptance/6135/design.test.mjs
node --test tests/acceptance/6135/landing.test.mjs
```

Plain `node:test` and Node built-ins, Node 24, with git, and for `landing.test.mjs` all that `scripts/player-wasm.mjs` asks: cargo with the workspace's dependencies fetched, the wasm32-unknown-unknown target, LLVM's tools for the pinned toolchain, wasm-bindgen at the lockfile's version and clang. The checkout must hold `refs/player/*` reaching the commits its `sets.json` names (`git fetch origin '+refs/player/*:refs/player/*'`); without them the test throws `BLOCKED`.

- **The scratch origin.** `<tmp>/deep-6135/origin.git` (`<tmp>` is the system's temporary folder, realpathed), made anew each run: a bare repository whose `objects/info/alternates` names the checkout's shared object folder (read, never written). Its `main` is one commit, parent the checkout's `HEAD`, whose tree is the checkout's files as they are on disk: every file `git ls-files --cached --others --exclude-standard` lists, so a change not yet committed is in it. `refs/player/*` are fetched into it from the checkout.
- **The branches.** `<tmp>/deep-6135/clones/a` and `clones/b`, `git clone --shared` of the origin, each fetching `+refs/player/*:refs/player/*`, made anew each run, with a test committer. Branch a appends a WGSL function to the first `.wgsl` the checkout's `shaders.json` lists for `full`, branch b to the second. Each commits, builds with `node scripts/player-wasm.mjs` and commits what the build changed in the tracked files under `crates/deep-player/web/dist` (`git add --update`, as the root `.gitignore` ignores `dist/` and git refuses `add --all` of an ignored path).
- **The landings.** Branch a runs `node scripts/player-merge.mjs` (main is already in it), pushes the `refs/player/<set>` its build's last line names, and lands: `git push origin HEAD:refs/heads/main`, a fast-forward. Branch b then runs `node scripts/player-merge.mjs`, pushes the refs its last line names, and lands the same way. No push is forced, and the suite writes no file under dist and no commit on `refs/player/<set>` itself. `clones/main`, a third clone made after both land, is main.
- **Builds.** Each clone's builds get a target folder of their own, `<tmp>/deep-6135/target-a` and `target-b`, kept between runs, as each clone's paths enter its build's flags. `/opt/homebrew/opt/rustup/bin` leads PATH. Each `player-wasm.mjs` and `player-merge.mjs` run goes through `scripts/lease`; one the throttle gives no grant throws `INCONCLUSIVE: …`.
- **Time.** Not measured: no build ran here. Three release wasm32 builds of the three sets, two of them cold in a fresh target, at tens of minutes each under load (suite 4076's brief). The limits are 10 h for each landing test, marked `// deadline:`. The landing runs once per file run and both landing tests read it.
- **Lanes.** `lane.json` puts the suite alone (`shared: the cargo target folders and the scratch origin under <tmp>/deep-6135`) with `landing.test.mjs` slow.
- Nothing is written in the checkout and nothing is pushed anywhere but the scratch origin.

## Criteria and tests

Each test's name starts with its criterion's ID, as the brief gave it.

| ID | Criterion | Test | On the base |
|---|---|---|---|
| `#6135.13afedc5` | Two branches off one base each change a different `.wgsl` that the `full` set links, and each follows the route the owner rules. They land in turn with no file under `crates/deep-player/web/dist` resolved by hand and no commit on `refs/player/<set>` written by hand | `landing.test.mjs`, first test: every step of the landing exits 0 (each build, each `player-merge.mjs`, each push of `refs/player/<set>`, each landing push); branch b's `player-merge.mjs` prints a `PASS player-merge:` line and no FAIL or BLOCKED one, leaves no unmerged path and nothing uncommitted, and commits a merge whose parents are branch b's build and main with branch a landed; no tracked file under dist holds a conflict marker; its last line names a push of `refs/player/full`; main is branch b's merge; each origin `refs/player/<set>` moved on from branch a's push and reaches the commit main's `sets.json` names; that `full` commit is neither main's before nor branch b's own | fails: branch a's `node scripts/player-merge.mjs` exits 1, `Cannot find module` |
| `#6135.141039e7` | Once the route's last step has run, main's `player-sets` and `player-shaders` rules PASS, and its `full` set's `player_bg.wasm` holds both branches' shader texts. The same landing fails when either side's dist files are taken as they are, and the failure names the other side's shader | `landing.test.mjs`, second test: in main's clone, `node scripts/repo-rules.mjs` prints only PASS lines for `player-sets` and `player-shaders` (shown as a diagnostic); the laid `full/player_bg.wasm` holds both shader files as main has them; then with branch b's dist files, and then with main's before branch b landed, checked out over main's: the repo rules exit non-zero, a `FAIL player-shaders:` line names `crates/deep-player/web/dist/full/player_bg.wasm` and the other branch's shader, and none names the side's own | fails: the landing stops at branch a's `player-merge.mjs` |
| `#6135.dee69763` | The design records the ruling under Decided for the web player, with the routes not taken and why | `design.test.mjs`: a row under `### Decided for the web player` names `player-merge.mjs`, `refs/player/` and `player-wasm.mjs`, and after "not taken" names the main watch's tick, a digest, a merge driver, and why (`since` or `because`) | fails: the base's one row names no `player-merge.mjs` |

## Wrong programs

- **The base** fails every test (`BASE-FAILURE.txt`).
- **Twins** (`twins.json`; each `twins/<name>/lines.json` edits lines of `scripts/player-wasm.mjs` the base holds, which the interface keeps). Each wrongs only the build `player-merge.mjs` runs, read as the one that runs while git's `MERGE_HEAD` is set, so the branches' own builds stay right. The proof lanes run twins only for a criterion the base didn't already fail, and the base fails both, so these are for a run by hand.
  - `merge-build-drops-tip` (`#6135.13afedc5`, a merge that skips the join): during a merge the build puts each set's new bytes on a parentless commit instead of the ref's tip, so branch b's push of `refs/player/<set>` is not a fast-forward and is refused; the first test fails at that push, the join left for a hand.
  - `merge-skips-build` (`#6135.141039e7`, a merge that skips the build): during a merge `player-wasm.mjs` exits 0 at once, so the merge keeps main's dist files, built without branch b's shader; the second test fails at main's `player-shaders` line, `FAIL player-shaders: crates/deep-player/web/dist/full/player_bg.wasm was built with <branch b's shader> as an older text than the checkout's`.
  - If `player-merge.mjs` merges without `MERGE_HEAD` (plumbing only), neither twin wrongs anything and both would pass: a redraft then moves the trigger.

## Readings where the issue leaves a choice

1. **"Each follows the route the owner rules".** The design row: each branch builds with `player-wasm.mjs` for its own proof and commits the dist files, takes main with `player-merge.mjs` where it would run `git merge origin/main`, and pushes the `refs/player/<set>` named, then lands. Landing is a fast-forward push of the branch to the scratch origin's `main`.
2. **"No file resolved by hand, no commit written by hand".** The suite writes neither; every step it runs is the route's, and it holds what they leave: no unmerged path, no marker, a committed merge, and pushes that are fast-forwards (none forced).
3. **"Main's player-sets and player-shaders rules PASS".** The lint lane's `node scripts/repo-rules.mjs` run in main's clone; only its `player-sets` and `player-shaders` lines are read, as a scratch clone may lack what other checks read (installed packages).
4. **"Holds both branches' shader texts".** The laid `full/player_bg.wasm` holds each changed `.wgsl` file whole, as main has it, the way `player-shaders.mjs` reads a shader.
5. **"Either side's dist files taken as they are".** The tracked files under dist of branch b's build commit, then of main with branch a landed, checked out over the merged tree; the repo rules lay the bytes they name from git. "Names the other side's shader": a `FAIL player-shaders:` line names the full set and the other branch's shader path.
6. **"Under Decided for the web player, with the routes not taken and why".** A row under that heading names the route taken and, after "not taken", the other three routes the issue and the design row name, and a reason.

## Not covered here

- Exit 1 for a conflict outside dist, and exit 2 for BLOCKED cases: the interface states them, the criteria don't.
- A branch whose player change is all Rust, which the issue notes the shaders rule can't see.
