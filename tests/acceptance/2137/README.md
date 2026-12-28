# Acceptance tests for #2137: the interface lane, the closure lint, the loop facts and planted programs in shipped TypeScript

Written first, blind, from the issue (its body, its four acceptance criteria and the owner's one comment), the design
and base commit `91f756592`, by a job that never saw a fix. Never edit these; a dispute goes to this job's blind
redraft (design: Dogfooding). The test files hold no comments (the comment ratchet's ceiling for a new acceptance file
is 0), so what they would say is here.

What this job read: the issue and its comment; `AGENTS.md`; in `docs/technical-design.md`, Wrong programs, Dogfooding,
Repo guards, and the outlines of the three sections the issue links; at base, `scripts/release-stage.mjs`,
`scripts/npm-launcher.mjs`, `scripts/app-runtime.mjs`, `scripts/api-surface.mjs`, `scripts/canvas-closures.mjs`,
`scripts/lanes.mjs`, `scripts/lanes-lists.mjs`, `packages/cli/src/main.ts` (`debugBundle`),
`packages/hub/src/codex-loops.ts`, `packages/hub/src/stop-judging.ts` (`codexStop`), the two facts files and the
corpus session; for the format, `tests/acceptance/39` (its helpers and `loops.test.ts`), `139/apisurface.test.ts`,
`19/status/bundle.test.ts`, `3862` and `3867`.

## Run

From the repo's root, under Node 24, each file on its own:

```sh
node node_modules/vitest/vitest.mjs run tests/acceptance/2137/ac1-staged-plants.test.ts
node node_modules/vitest/vitest.mjs run tests/acceptance/2137/ac2-interface-lane.test.ts
node node_modules/vitest/vitest.mjs run tests/acceptance/2137/ac3-closures-blocked.test.ts
node node_modules/vitest/vitest.mjs run tests/acceptance/2137/ac4-loop-facts.test.ts
```

In a checkout whose packages are not built the root `vitest.config.ts` does not load; criterion 3's file and criterion
4's list test need no build and run as `node node_modules/vitest/vitest.mjs run --root tests/acceptance/2137
ac3-closures-blocked` (then delete `tests/acceptance/2137/node_modules`, Vitest's cache).

| File | Needs | Time |
|---|---|---|
| `ac1-staged-plants.test.ts` | `npm run build --workspaces`; cargo, for the release builds of deep-hook and deep-show that `release-stage.mjs --here` starts in `target/release` | slow: up to 60 min cold |
| `ac2-interface-lane.test.ts` | cargo and `cargo-semver-checks` (`cargo install cargo-semver-checks --locked`); about 60 MB under `/tmp` for the scratch repo, and the lane's own rustdoc target under the system's temp folder | slow: a rustdoc build per compared crate and side |
| `ac3-closures-blocked.test.ts` | nothing | under a second |
| `ac4-loop-facts.test.ts` | the list test: nothing. The replay: `npm run build --workspaces`, `target/debug/deep-hook`, perl (#39's stand-in `codex`) | under a minute |

`lane.json` says the folder runs alone (binary) and names the two slow files. Temp folders are `/tmp/da2137-*`
(#39's helpers use `/tmp/dh39-*`); each test removes its own.

## Criteria to tests

Each test's name starts with its criterion's ID: `#2137.` and the first 8 hex of SHA-256 of the criterion's text.

| Criterion | ID | Test | On the base |
|---|---|---|---|
| 1. No shipped TypeScript program picks a planted wrong program from an environment variable | `#2137.11098ec6` | `ac1-staged-plants.test.ts`: stages this checkout as built (`node scripts/release-stage.mjs --out <dir> --here`), byte-searches every file of the package folders `stage.json` lists for `DEEP_HUB_PLANT`, `DEEP_CLI_PLANT` and `DEEP_PI_PLANT`, puts the staged deep-hook package where npm installs it (`deepbuild/node_modules/@deepbuild/deep-hook-<platform>-<arch>`), and runs `node deepbuild/bin/deep.mjs debug bundle` with `DEEP_CLI_PLANT=bundle-raw-logs` in a temp home whose `~/.deepbuild/logs/hub.log` holds its control token. One `expect`: the bundle holds the log's other line, not the token, and no variable name was found | not run by this job. The issue: the bundle holds the value and all three names are found |
| 2. The interface lane compares every canvas module crate | `#2137.1da38802` | `ac2-interface-lane.test.ts`: copies this checkout's files (tracked, and new ones git does not ignore) into a scratch repo with one commit, makes one top-level `pub fn` of `crates/deep-canvas-vector` `pub(crate)` without committing, runs `node scripts/api-surface.mjs --root <scratch>`. One `expect`: a stdout line starting `FAIL api` holds the function's name as a word, and no line starts `PASS api` | not run by this job. The issue: it prints PASS |
| 3. The closure lint is BLOCKED when it finds no schema to read | `#2137.410fc323` | `ac3-closures-blocked.test.ts`: a temp root holding `packages/contracts/canvas-registries.json` and no `canvas-schemas` folder; `node scripts/canvas-closures.mjs closures --root <root>`. One `expect`: a stdout line starts `BLOCKED closures`, none starts `PASS closures`, exit 3 | fails at its `expect`: `PASS closures: 0 lists in 0 canvas schemas each carry a closure`, exit 0 |
| 4. The loop facts cover every Codex version the adapter facts cover | `#2137.24cd3160` | `ac4-loop-facts.test.ts`, two tests. The lists: `agents.codex.versions` of `adapters/loops.facts.json` equals `versions` of `adapters/codex.facts.json`. The replay: the corpus's `0.166.0-alpha.5.1/goal` session through a real hub and `deep-hook codex <event>`, as #39's AC29 replays 0.160's; at each of its three Stops, what the hub holds of the session (its `session.reading` events, its status row, its last `agent.stop` data) | the list test fails at its `expect`: the loop facts lack `0.166.0-alpha.5.1`. The replay was not run by this job. The issue: the one reading is the past-the-loop-facts one |

## How the tests fail

- A step a test needs and cannot take (no built packages, a stage that fails, no bundle written, no
  cargo-semver-checks, a hub that does not start) throws an `Error` starting `BLOCKED:`, so the test fails and never
  passes on what did not run.
- Each criterion's values are judged in one `expect` on one object, so a base failure shows every value at once (for
  criterion 1, the token in the bundle and the three names; for criterion 3, the line and the exit code).
- Failure messages write the machine's and the test's home folders as `~`, and never print the control token.

## Readings

- **"A release-staged install"** is read as the two packages `scripts/release-stage.mjs --here` lays out from this
  checkout as it is built, with the deep-hook package placed where npm would install it, as `scripts/app-runtime.mjs`
  does. The full stage (`release-pack.mjs`: `npm ci`, a workspace build and zig-linked Linux builds in a clean checkout
  of a commit) is not run: it stages a commit, not the work under test. A fix that keeps the plants out only in the
  full stage's own build step, and not in what `--here` lays out, fails this test; this job judged that the criterion
  means it to, since the app's runtime folder ships what `--here` stages.
- **"A scrub-list value"** is the hub's control token, in `~/.deepbuild/control.token`: `deep debug bundle` holds it
  among the values it scrubs. It is searched for as written (raw), in the bundle's bytes and its inflated text.
- **"The bundle does not hold that value"** is asked of a bundle that does hold the log: the same log's other line
  must be in it, so a bundle with no logs does not pass.
- **"A byte search of the staged packages"** reads every regular file under each folder `stage.json` lists
  (`deepbuild`, `deep-hook-<platform>-<arch>`), the bundled third-party packages and the binaries included; symlinks
  are not followed, and `built-<platform>-<arch>` (release-verify's copy) is not a package.
- **Nothing is asked of the checkout's own build**: how an unstaged `deep` or hub selects a plant is left as it is (the
  owner's comment: the 205 suites that set `DEEP_HUB_PLANT` against the checkout keep working).
- **"An uncommitted removal of a public function"** is a `pub fn` at the top level of a file of the crate made
  `pub(crate)`: gone from the public API while the crate still compiles. The function is chosen from the crate as the
  checkout holds it: one no `pub use` line names, from `src/lib.rs` first, the longest name first. **"Naming the
  function"** is a `FAIL api` line holding that name as a whole word; the line's other words are not held.
- **"A root with no packages/contracts/canvas-schemas folder"** holds the repo's `canvas-registries.json`, so the
  missing schema folder is the one thing wrong with it. The words after `BLOCKED closures` are not held.
- **"They are equal"** compares the two lists as sets of versions, sorted; their order is not held.
- **"Its goal reading"**: the session's one goal record says `active` in its first turn and no later record changes
  it, so at each of the three Stops what the hub holds must match `/goal[^"]*active/i` (#39's AC29 pattern; today's
  reading is `Codex goal: active, looping`) and must not match `/past the loop facts/i`. Where the reading shows
  (a `session.reading` event, the status row or the stop's data) is not held. The session's fourth turn, an Interrupt,
  is replayed and nothing is asked of it.
- **Left out, as unstated:** the heartbeat readings on 0.166, the goal store's shape, whether `deep-canvas-drawn` and
  `deep-canvas-seams` are compared, the plant lint's reach over the TypeScript packages (Scope, not a criterion).

No twins or `twins.json` here: each criterion is a fix, and its wrong program is the merge base.
