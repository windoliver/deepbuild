# #2660's seventh criterion: five suites unchanged, three budgets against the merge base

Written blind for the closed-issue sweep (`scripts/closed-sweep.mjs`), which holds a criterion only when a test on main
names its ID. The first draft (`README.md`, "AC7 needs no new test") named none, so this job wrote the test from issue
#2660's body, `docs/technical-design.md` (Dogfooding; Numbers version 0 has to hold, "Every task carries its own
budgets"; Repo guards), `AGENTS.md` and the base tree at `58c845f6b`. It saw no implementation, no pull request and no
issue comment. Nothing here was run: these files hold no reading.

> `tests/acceptance/375/`, `896/`, `383/`, `160/` and `402/` pass unchanged, and `canvas-patch-settled`,
> `canvas-patch-dirty` and `terminal-60hz` in `benchmarks/budgets.json` retire no more instructions than on the merge
> base

ID `#2660.b417fd59`: `#2660.` and the first 8 hex digits of the SHA-256 of the line after `- [ ] `, trimmed, white
space collapsed (`criterionId` in `scripts/proof-change.mjs`, worked again from the issue's text).

What was read at the base besides the inputs above: the five suites' READMEs and the tests' gates they describe
(`896/settled.test.ts`, `896/redraft-3300/README.md`); `scripts/lanes.mjs` and `scripts/lanes-lists.mjs` (`byHand`,
`timed`, `redrafted`); `scripts/proof-runs.mjs` (`prepareRuns`, `twinOverlay`, `atAssertion`, `TIMEOUT`),
`scripts/closed-sweep.mjs`, `scripts/twins-lint.mjs`, `scripts/wait-ratchet.mjs`, `scripts/comment-ratchet.mjs`;
`scripts/benchmark.mjs` (`measureOnce`, `measure`, `judgeInstructions`, `judgeTask`); `benchmarks/budgets.json` and
`benchmarks/canvas.mjs` (the three tasks); the precedents `tests/acceptance/2700/budgets.long.test.mjs`,
`2661/ac7-budgets.test.mjs`, `2513-redraft-2047/` and `1832/README.md` (The line form); and, for the twins, the product
lines they replace (`crates/deep-show/src/{efficiency,input,terminal}.rs`, `crates/deep-canvas-marks/src/{layout,pathops}.rs`).

## The tests

Eight top-level tests in two files, each name starting `#2660.b417fd59`; `ac7.mjs` is their shared code.

| File | Test | Holds |
|---|---|---|
| `ac7-suites.long.test.mjs` | `… tests/acceptance/375/ passes unchanged …`, the same for `896/`, `383/`, `160/`, `402/` | The suites half |
| `ac7-budgets.long.test.mjs` | `… canvas-patch-settled in benchmarks/budgets.json retires no more instructions than on the merge base`, the same for `canvas-patch-dirty`, `terminal-60hz` | The budgets half |

**Unchanged.** Every file git holds or would add under the folder (`ls-files --cached --others --exclude-standard`,
so ignored caches like `node_modules/.vite` are out) has the blob the merge base (`git merge-base HEAD origin/main`)
holds there; none is new and none is gone. Checked first: a changed suite fails before anything builds.

**Passes.** The folder's own run as its README gives it, `vitest run --root <folder> --no-file-parallelism`
(`402/` with `CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`, as its README runs it; `DEEP_BIN_DIR` cleared so `375/`
builds its own binaries), read from vitest's JSON report. A first draft that `redrafted` in `scripts/lanes.mjs` sends to
a redraft runs as that redraft: today `896/settled.test.ts` and `896/dirty.test.ts` run as
`896/redraft-3300/settled.test.ts` and `…/dirty.test.ts`, both inside `896/` and so held unchanged too; a redraft outside
the guarded folder is BLOCKED. The report must name exactly the folder's files less the first drafts (else BLOCKED),
no test may fail (FAIL), none may fail with a message starting `BLOCKED` (BLOCKED), none may be skipped, todo or fail
with a message starting `INCONCLUSIVE` (INCONCLUSIVE: it ran nothing here), and at least one must pass. FAIL outranks
BLOCKED, which outranks INCONCLUSIVE. No report, no vitest installed or a run stopped at 3 hours is BLOCKED; the run
leads its own process group, and a stop kills the whole group, cargo and `deep-show` children included.

**Budgets.** As the perf lane judges a task: `judgeTask` from the merge base's own `scripts/benchmark.mjs` (so the
change can't move the judge), with the change's task entry on this checkout and the merge base's on the base checkout:
one warm-up round and 20 rounds a side, alternating, every child's instructions retired counted, the pairs judged by
the two seeded sign-flip tests. Only `PASS` (a rise of 2% ruled out at p under 0.01) passes; a rise FAILs; unlike
`work`, sides at different QoS, a missing count or pairs that can't tell are INCONCLUSIVE. Before measuring: the task's
`command` must be the merge base's and every file under `benchmarks/` but `budgets.json` the merge base's (else
INCONCLUSIVE: the two sides wouldn't run one task); each side's binary is built in its own tree's `target/`
(`cargo build --locked --release -p deep-show --bin deep-show` for the two canvas tasks, which then rebuild it as a
no-op inside each run; `cargo build --locked -p deep-show --bin deep-show` for `terminal-60hz`, which runs
`target/debug/deep-show` and builds nothing); `CARGO_TARGET_DIR` is cleared, since `benchmarks/canvas.mjs` reads
`<tree>/target`. A build or a measurement that fails is BLOCKED.

The base checkout is `DEEP_2660_BASE`: a git checkout of its own (a clone or `git worktree add`) whose HEAD is the merge
base and whose tracked files are unedited, with its own `target/`; unset, not a checkout of its own, this checkout
itself, at another commit or edited is BLOCKED. A program is never compared with itself: where this checkout's HEAD is
the merge base and its tracked files are unedited (main after the merge, or a branch with nothing in it), both sides
would run one program, so the test is INCONCLUSIVE before it measures, never PASS. A twin laid uncommitted in a clone at
the merge base is an edit, so it is compared with `DEEP_2660_BASE`.

## Wrong programs (`twins.json`)

Each twin is a `lines.json` (The line form), replacing product lines only, never a test file. Each line was checked to
match at exactly one place at `58c845f6b`; none is in a file the issue's table names, though `layout.rs` and
`pathops.rs` share a crate with `scene.rs`.

| Twin | Replaces | The wrong program | Fails |
|---|---|---|---|
| `gap-ignored` | `crates/deep-canvas-marks/src/layout.rs`: `width: length(gap[0]),` | auto layout drops the gap between a row's children | 375's `row.test.ts` (gap 24) → the 375 test at `ac7-suites.long.test.mjs:12` |
| `reloads-every-patch` | `crates/deep-show/src/efficiency.rs`: `let reloads = …ReloadsRevision);` | every `settle` patch reloads the whole revision, #896's planted session made the shipped one | 896's settled test (the planted session's stage under 5× the shipped one's, asserted before its reference-Mac gate) → the 896 test at `:12`; `canvas-patch-settled` and `canvas-patch-dirty` rise far above 2% → `ac7-budgets.long.test.mjs:8` |
| `patch-a-frame-late` | `crates/deep-show/src/input.rs`: `let late = if …PatchShowsAFrameLate) {` → `if true {` | every revision is drawn a frame after its latch | 383's `frames.test.ts` (a patch within 1 frame) → the 383 test at `:12` |
| `trim-offset-ignored` | `crates/deep-canvas-marks/src/pathops.rs`: trim's `offset` times 0 | a trim ignores its offset | 160's `trim.test.ts` (offset 90°) → the 160 test at `:12` |
| `terminal-30-per-second` | `crates/deep-show/src/terminal.rs`: `let capped = …Terminal30PerSecond)` → `true` | #402's planted 30-a-second terminal made the shipped one | 402's `terminal.test.ts` (each update in its own frame) → the 402 test at `:12` |
| `terminal-spins` | `crates/deep-show/src/terminal.rs`: after `t.term.feed(&chunk.bytes);` | 5,000,000 `black_box` iterations per fed chunk, 600 chunks a run, the output unchanged | `terminal-60hz` retires billions more instructions a run → `ac7-budgets.long.test.mjs:8` |

The unchanged half can't take a twin (a twin may not replace a test file). Its mutant is by hand: in a scratch clone,
change one byte of `tests/acceptance/375/README.md` and run the 375 test; it fails at `ac7-suites.long.test.mjs:8` in
seconds, before any build. All of this is read, not run.

## Run it

By hand only; the implementer adds to `scripts/lanes-lists.mjs` (this job edits nothing outside this folder):

```js
byHand.push('tests/acceptance/2660/ac7-suites.long.test.mjs', 'tests/acceptance/2660/ac7-budgets.long.test.mjs');
timed.push('tests/acceptance/2660/ac7-suites.long.test.mjs', 'tests/acceptance/2660/ac7-budgets.long.test.mjs');
```

Without them the before lane runs both files under its 20-minute cap and they fail on the change (no base checkout, or
a stopped run).

macOS throughout: the canvas tasks and 896/383/402 draw through Metal, and the suites' timing tests judge only on a
reference Mac. 896, 402, 383 and 160 gate their timing tests to Mac15,7 and Mac15,12 (896's and 402's READMEs;
`REFERENCE_MACS` in `160/helpers.ts` and `383/helpers.ts`); on any other Mac those tests skip or fail `INCONCLUSIVE`,
so the suites half reads INCONCLUSIVE there for those four, never PASS. The budgets half holds on any Mac.

Setup, once per checkout (change and base, each its own `target/`): `npm ci`, `npm run build --workspaces`, `origin/main`
fetched. Export `CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0` in the shell for every step below, so 402's settings
are everyone's and no step rebuilds the dev profile another step built.

| Part | Command, from the change's root | Built first | Rough time, unmeasured |
|---|---|---|---|
| 0, builds | `cargo build --locked --bin deep-salience --bin deep-show --bin deep-gpu --bin deep-canvas-render` and `cargo build --locked --release -p deep-show --bin deep-show`, in the change; the two `deep-show` builds in the base | | 30–60 min cold a tree |
| 1 | `node --test --test-name-pattern='375/' tests/acceptance/2660/ac7-suites.long.test.mjs` | none: 375 builds `deep-layout` and `deep-text` cold into a temporary target, twice | 20–30 min |
| 2 | the same with `'160/'` | part 0 | 10–20 min |
| 3 | `'383/'` | part 0 | 15–30 min |
| 4 | `'402/'` | part 0 (402 also builds `deep-show` feature variants) | 20–45 min |
| 5 | `'896/'` | part 0 (release `deep-show`) | 25–50 min |
| 6 | `DEEP_2660_BASE=<base checkout> node --test --test-name-pattern='terminal-60hz' tests/acceptance/2660/ac7-budgets.long.test.mjs` | part 0 in both trees | 10–20 min |
| 7 | the same with `'canvas-patch-settled'` | part 0 in both trees | 20–50 min |
| 8 | the same with `'canvas-patch-dirty'` | part 0 in both trees | 25–60 min |

Each part is one test and ends clean on its own: a suite part leaves only vitest's cache, which the test deletes; a
budget part leaves nothing but the builds. One budget's 20 paired rounds are one measurement and can't be split across
slots; a run of one command is stopped by `measureOnce` after 5 minutes (BLOCKED). The times are guesses from the
suites' READMEs and the tasks' sizes, never read on a machine.

A twin: in a scratch clone of the change (never the change's own checkout), lay its lines, then build and run the parts
it fails. One way to lay them:

```sh
node -e 'const fs=require("fs");for(const [p,l] of Object.entries(JSON.parse(fs.readFileSync(process.argv[1],"utf8")))){let t=fs.readFileSync(p,"utf8");for(const {find,wrong} of l){const f=find.join("\n");if(t.split(f).length!==2)throw Error(p+": not one match");t=t.replace(f,()=>wrong.join("\n"))}fs.writeFileSync(p,t)}' tests/acceptance/2660/twins/<twin>/lines.json
```

| Twin | Parts to run in its clone (each must fail at the assertion named above) |
|---|---|
| `gap-ignored` | 1 |
| `trim-offset-ignored` | 0 (`deep-canvas-render`), 2 |
| `patch-a-frame-late` | 0, 3 |
| `terminal-30-per-second` | 0, 4 |
| `reloads-every-patch` | 0, 5, 7, 8 (7 and 8 with `DEEP_2660_BASE`) |
| `terminal-spins` | 0, 6 |

## What this can't hold

- The suites half can be PASS only on a reference Mac its suites' own gates accept (above); elsewhere it is
  INCONCLUSIVE by design.
- "Unchanged" is held against the merge base of the checkout the test runs in; a suite a later main changes through an
  approved redraft is held as `redrafted` sends it, only where the redraft sits inside the guarded folder.
- No test here was run, at the base or anywhere, and no twin was laid or built.
