# Acceptance tests for #4410: deep show --watch re-renders a canvas document on every save

Written first and blind, on December 3, 2026, at the base `813bf1947` (origin/main), by a job that saw only issue
#4410, the design and the base commit. No other branch, worktree, pull request or stash was read. Per AGENTS.md, the
implementing agent doesn't edit these files. A dispute goes to a blind redraft by this job (design: Dogfooding).

## What was read

- The issue (`gh issue view 4410`): its problem, Scope, four acceptance criteria and Proof. `AGENTS.md`. The design
  section the issue links (`node scripts/design-section.mjs --issue 4410`: The canvas core; Document check).
- At the base: `packages/hub/src/show.ts` (`showCommand`, its usage and exit table), `packages/hub/src/canvas.ts` and
  `hub-canvas.ts` (`show`, the world file `DEEP_HUB_TEST_SHOW`), `crates/deep-show/src/hub.rs` and `hub/reply.rs` (the
  reply's `rev`, `outcome`, `issues` and the revision diff `changed`/`unchanged`/`created`/`removed`),
  `crates/deep-canvas/src/show.rs` (`whole_diff`), `scripts/proof-change.mjs` (`criterionId`, `readIssue`, `tagsIn`),
  `scripts/proof-runs.mjs` (`twinOverlay`, `wrongProgram`, `atAssertion`), `scripts/lanes-lists.mjs` (`laneLists`).
- Sibling suites, for their surfaces and helpers: `26/` (temporary homes, `childEnv`, `run`), `393/` (the board
  document builders, `PANELS`), `806/` (a hub started with a world file, cleanup by PID), `2494/` and `1723/` (a plain
  `deep show` against a live hub), `4406/` and `3461/` (twins named before their fix exists), `1832/` (the line form).

## The surface under test

The built CLI, `node packages/cli/dist/main.js show --doc <id> --document <file> --watch --json`, run as a child of the
test process (so it acts as you, under no agent) against a real hub, `deep hub run`, in a temporary home under
`/tmp/dh4410-*` (short, so the socket path fits in 104 bytes). The hub is #806's `startHub` with a world file naming
the panel and the seven documents the suite draws. Before any test, one plain `deep show` of the figure must come back
`presented`, or every test fails `BLOCKED`: that both warms the hub's canvas core (its first call took 6.8 s here) and
shows the fixture is one the hub presents. Each file starts its own hub; each test draws its own document.

The document is a three-item board (#393's `board`, `rect`, `label`): a backdrop, a bar and a caption. Each save
changes only the caption's text, so an updated result is told apart from a repeat of the first by the canvas core's
own diff: the first result has `created` `back, bar, caption`; each later one has `changed` `["caption"]` and a higher
`rev`. Captions are words with no digits: a caption showing a number with no source is refused `number_unsourced`.

## Criteria and tests

Each ID is `#4410.` and the first 8 hex digits of the SHA-256 of the criterion's text, trimmed, white space collapsed
(`criterionId` in `scripts/proof-change.mjs`, through `readIssue`). Each test's name starts with its IDs.

| ID | File | What it asserts | On the base |
|---|---|---|---|
| `#4410.255c6a92` (initial, in place, rename) and `#4410.4f4e784b` (planted) | `watch.test.ts` (1) | One JSON line, `presented`, `created` the three items, the process still running. Two in-place writes (`writeFileSync` on the file): after each, the next line within 500 ms, `presented`, `changed` `["caption"]`, a higher `rev`, still running. Stopped with `SIGTERM`, it has printed exactly three lines | FAIL: exits 2 with usage, no line |
| same | `watch.test.ts` (2) | The same, with each save written to a sibling temporary file and `renameSync`'d over the document | FAIL: as above |
| `#4410.753ea352` (malformed) | `malformed.test.ts` | After the initial result, a save of truncated JSON prints something on stderr; the process is still running and has printed no line when the next valid save is made, and that save's line is `presented` with no issues and `changed` `["caption"]`. Stopped with `SIGTERM`, it has printed exactly two lines | FAIL: as above |
| `#4410.aea1768c` (signals, `--claim`) | `signals.test.ts` (1, 2) | After the initial result and one save's updated result (so the process is watching), `SIGINT` (then, in its own test, `SIGTERM`) to the process's PID ends it within 500 ms with exit code 0 and no signal | FAIL: as above |
| same | `signals.test.ts` (3) | `--watch --claim <id>` exits 2, prints nothing on stdout and prints `Usage: deep show ` on stderr; then the same command without `--claim` gives its initial result and an updated one for a save, and has printed exactly two lines when stopped | FAIL: the `--claim` half passes on the base (all of `--watch` is usage there), and the test fails at the second half |

`#4410.4f4e784b`'s "existing `deep show` tests pass unchanged" is other suites' own runs; the implementer runs them and
the edit guard holds them unchanged. The suites that run `deep show` at the base: `tests/acceptance/806/`, `1723/`,
`1731/`, `2494/`, `3517/`, `324/` (`figure.test.ts`), `1812/` (the exit table and usage rows), `3461/` and
`3461-redraft-once/` (flags given twice and once), and `packages/cli/test/cli.test.ts` (`deep show --help names every
flag`). Of these, `3461/`'s, `1812/`'s and `cli.test.ts`'s read the usage line, so they see a new `[--watch]` there.

## Readings where the issue leaves a choice

- **"An updated result"**: a new JSON line on stdout whose `changed` is `["caption"]` and whose `rev` is higher than the
  line before's. The issue names no field; these are the canvas core's own diff and revision.
- **"A passing result"**: `outcome` `presented` with an empty `issues`. Without `--check` the reply carries no `result`,
  so `PASS` is read as `presented`, as `show.ts`'s exit table already does.
- **"Exactly one" result per save**: counted at the next event, with no quiet window: when the next save is made no
  extra line may have come since the last one, and once the process is stopped with `SIGTERM` the lines must number
  one for the initial file and one per valid save. A watcher that re-runs twice for one save (no debounce, or a
  `change` and a `rename` event each firing) fails at one of these counts. The issue's "debounced ~50 ms" is read
  through this, not timed itself.
- **Watching from the initial result on**: each test saves as soon as the initial line arrives, so the watch must be
  armed by the time that line is printed; a save just after it must not be lost.
- **"Within 500 ms"**: from the return of the write or the rename in the test process to the line's arrival on the
  test's pipe, with no scheduling slack. A run that misses it prints its reading with the load. Both timed files are
  listed `timed` in `lane.json`. The malformed criterion names no bound, so its valid save waits up to 10 s.
- **"Prints an error to stderr"**: any text on stderr after the malformed save; its wording isn't checked.
- **"Exits cleanly"**: exit code 0 with no signal. "Leaving no hanging handles" is read through the 500 ms exit: an open
  watcher or socket keeps Node alive.
- **`--watch --claim` "exits 2 with usage"**: stderr holds `Usage: deep show `, as `show.ts`'s `USAGE` starts.
- **Not tested here**: the non-JSON summary line (no criterion names its words), and frame time in it.

## The planted wrong programs

`twins.json` names `exits-after-first-render` and `misses-atomic-rename` under `#4410.4f4e784b`, and `twins/README.md`
says which rule each breaks and where each test fails on it. Their `lines.json` hold the fix's own lines, so the
implementer writes them. Both were checked here against a throwaway stand-in, as `twins/README.md` says.

## On the base

All six tests fail at their assertions (`BASE-FAILURE.txt`): the base reads `--watch` as an unknown flag and prints its
usage, exit 2, so `expectInitialResult` sees no line. The suite itself was checked against a throwaway stand-in for
the built `packages/hub/dist/show.js` (a minimal correct watcher, then each twin's mode): all six passed on the correct
one at a load of about 190 on this Mac; the twins failed as `twins/README.md` says. The base build was put back after.

## How it runs

With Node 24 or later, from the repo root:

```sh
npm ci
scripts/lease npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -q --bin deep-show
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -q -p deep-hook
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/4410 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4410/tsconfig.json
```

The tests build nothing: the hub fails to start, `BLOCKED`, without `deep-hook`, and the warm-up fails `BLOCKED`
without `deep-show`. About 20 s. Alone, by its own `lane.json`: each file starts a hub that runs this checkout's
`target/` binaries. No network, no model. Every process the suite starts is stopped by its PID, and the `dh4410-*`
folders are removed after each file.
