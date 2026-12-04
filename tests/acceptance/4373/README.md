# Acceptance tests for #4373: a direct Rust CDP runner in place of the Playwright journey driver

Written first, blind, by a job that never saw an implementation of #4373. On December 2, 2026, at the base commit
`23d454aa` (origin/main), it read:

- issue #4373 (Scope, its four checkbox criteria) and its epic #4366
- `node scripts/design-section.mjs --issue 4373` (the design's Scope and Privacy sections) and
  `docs/technical-design.md`'s Wrong programs rule
- `AGENTS.md`
- `packages/checks-journey` (its public entry `src/index.ts`, `src/run.ts`, `src/journey.ts`,
  `runtime/driver.mjs`, `package.json`)
- the #37 suite (`helpers.ts`, `budgets.test.ts`, `evidence.test.ts`, the fixture app and its journeys), #1907's
  README, `twins.json` and `twins/`, #69's `timing.ts`, `scripts/proof-change.mjs` (criterion IDs),
  `scripts/proof-runs.mjs` (twins) and `scripts/lanes-lists.mjs` (`lane.json`)

The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job.

The tests reach the package only through `packages/checks-journey/src/index.ts` (`runJourney`), through #37's
helpers (`openWorld`, `checkout`, `runOptions`, `journeyPath`, `testSecret`, `blocked`), and on #37's sample app.
They don't copy #37: AC2's "every existing acceptance test passes identically" is #37's suite (and #1907's) run
unchanged against the new runner.

## Criteria

| Criterion | What | Tests | At the base |
|---|---|---|---|
| AC1 `#4373.59e918c8` | `playwright` out of production dependencies; zero Node.js driver processes; zero CDP TCP ports (`--remote-debugging-pipe` only) | `pipe.test.ts` (2) | both fail |
| AC2 `#4373.b1ca8919` | the existing suites pass unchanged; a planted runner that resolves an ambiguous locator to its first match, or ignores a secret typed into a non-password field, fails | `locators.test.ts` (2), twins `first-match`, `secret-field-ignored` | both pass; each twin fails its test |
| AC3 `#4373.1fe1dc3f` | on the reference Mac, per-journey startup + overhead at least 200 ms lower at p50; peak non-Chromium driver RSS under 15 MB | `budgets.test.ts` (1) | BLOCKED off a reference Mac |
| AC4 `#4373.bfbde832` | journeys on virtual time (`Emulation.setVirtualTimePolicy`) record the same motion on repeated runs | `virtual-time.test.ts` (1) | fails |

### AC1, `pipe.test.ts`

- `no production dependency of packages/checks-journey is playwright`: none of `dependencies`,
  `optionalDependencies`, `peerDependencies` or the bundled lists names `playwright` or `playwright-core`.
- `a real journey run starts a browser on --remote-debugging-pipe, no Node.js driver process, and the browser
  listens on no TCP port`: `cart-total` passes while the test samples the process table back to back, each sample
  starting when the one before it ends. Among the
  processes the run started under this one, no Node.js process other than the stack's `server.mjs` appears, a
  browser appears with `--remote-debugging-pipe` on its command line, none has `--remote-debugging-port`, and
  `lsof -iTCP -sTCP:LISTEN` on the browser's PIDs lists nothing.

### AC2, `locators.test.ts`

- `a click whose locator matches three buttons fails its step naming the three and runs nothing after it, while the
  same journey naming its button passes`: `fixtures/journeys/ambiguous-click.yaml` clicks `{ role: button }` on
  `/errors` (buttons One, Two, Confirm). Its steps end `open` passed, `press` failed and `after` unrun, the run
  fails, and a failure message says `3 elements`. `named-click.yaml`, the same journey clicking Confirm by name,
  passes. That run guards against a runner that just fails every click.
- `a secret typed into the plain Username field marks the screenshots from that step on and the video incomplete`:
  `secret-in-username.yaml` fills the leased `TEST_PASSWORD` into Username (`type="text"`). The run passes, the `open`
  screenshot is `complete`, the `user` and `sign-in` screenshots are `incomplete` (the design's Privacy rule), and
  so are the video and the run's `redaction`.

The two planted runners are in `twins/README.md`.

### AC3, `budgets.test.ts`

`on the reference Mac, a cart journey run takes at least 200 ms less at p50 than on the merge base's Playwright
runner, and the driver beside Chromium peaks under 15 MB`. It runs only when #69's `environmentProblem()` returns
null, which needs a Mac15,7 (M3 Pro, 36 GiB) or a Mac15,12 (M3, 16 GiB) on mains power, with Low Power Mode off,
thermal state nominal and load under the core count. Anywhere else it fails `BLOCKED` naming why; report that as
INCONCLUSIVE. On the reference Mac it exports the merge base's `packages/checks-journey` with `git archive` (as
#1907 does), runs `cart-total` once as a warm-up and five times through each side on the same world, and asserts:

- the base's p50 wall time per `runJourney` minus the change's is at least 200 ms. The stack, browser and journey
  are the same on both sides, so the difference is the driver's startup plus overhead;
- the peak summed RSS of the processes the change's run started, other than the browser, the stack and the
  supervisor's own helpers, stays under 15 MB.

Assumption: an in-process runner (a napi addon in the test's Node process) would add no process to that sum. The
test measures only separate processes, which is what the issue's "Rust CDP runner" implies.

### AC4, `virtual-time.test.ts`

`a journey run on virtual time records the same motion on every run: each step's animations, first frame and
screenshot bytes, with the mid-motion frame neither the start nor the end`. It runs
`fixtures/journeys/motion-virtual-time.yaml` (#37's `/motion` card: scroll it in, wait 150 ms, wait 1000 ms)
three times with `reducedMotion: 'no-preference'`. Each run must pass. The reveal step records an animation, and the
three steps' screenshots differ from each other, so the 150 ms frame is caught mid-motion. Each step's
`animations`, `firstFrame` and the SHA-256 of its screenshot are equal across the three runs. On wall-clock time,
the 150 ms screenshot lands at a different point in the 700 ms fade on each run.

**Assumption, named:** neither the issue nor the design says how a journey asks for virtual time. This test takes the
smallest surface: a top-level journey key `virtual_time: true`. At the base, `journey.ts` refuses it
(`virtual_time is not a journey key`), so the run fails. If the change spells it another way (an option on
`JourneyRunOptions`, virtual time always on), that is a dispute for a redraft, not an edit here.

## Running

Build the workspace once (`npm ci --ignore-scripts`, then `npm run build --workspaces --if-present`); the browser
is Playwright's Chromium at the base and whatever the change ships after it. Then:

```
scripts/lease node node_modules/vitest/vitest.mjs run tests/acceptance/4373 --no-file-parallelism
```

`lane.json` runs the folder alone. `budgets.test.ts` is timed; it and `virtual-time.test.ts` are slow.

`BASE-FAILURE.txt` is the output at the base, on a Mac17,10 (not a reference Mac): AC1's two tests and AC4's test
fail at their assertions, AC3 fails `BLOCKED`, and AC2's two tests pass. Each AC2 twin, laid over the base by hand,
fails its test at its assertion (`twins/README.md`).

## Edit on December 3, 2026: the wait ratchet

Made blind, at the base `b5dae8039`, by a job that never saw an implementation of #4373, before the folder landed.
`node scripts/wait-ratchet.mjs` (the lint lane) flagged `helpers.ts:80`, the sampler's `await sleep(25)` between
samples, and a new suite's ceiling is zero. The sampler now waits for each sample to finish (`ps`, then `lsof` when a
browser is up) and starts the next one at once, until the run's promise settles. Each sample is an event the loop
awaits, so there is no fixed wait and no `// deadline:` marker, which would be a comment. It samples at least as often
as before, so it sees no less. At the base, `pipe.test.ts` still names the base's Node.js driver
(`packages/checks-journey/runtime/driver.mjs`) among the processes the run started, and the run passes with a browser
seen. Nothing else changed: criterion IDs, titles and every other check are as they were.
