# Acceptance tests for #5632: #532's `inChrome` cleans up its Chrome profile without losing the result

These were written first and blind, from three things only: issue #5632, the design, and the base commit `8695da84c7`.
The job that wrote them never saw an implementation, and none existed. The implementing agent doesn't edit these
files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The whole issue: its two criteria, the quoted `ENOTEMPTY` failure, and the lines it names in #532's helpers.ts
  (590–592).
- AGENTS.md, and from docs/technical-design.md: Proof, the four invariants, Dogfooding, "Proven on the base" and the
  five verdicts.
- At the base: tests/acceptance/532/helpers.ts (`inChrome`, `CHROME`), tests/vitest-setup.ts, vitest.config.ts,
  scripts/wait-ratchet.mjs, and other suites' README, tsconfig.json and BASE-FAILURE.txt for their shape.

## The surface

The surface is `inChrome(source, requests, timeoutMs)`, exported by tests/acceptance/532/helpers.ts and named by the
issue. It is called the way #532's suite and its importers call it.

- **Chrome.** `CHROME_BIN` (helpers.ts reads it once, when the module loads) points to `fake-chrome.ts`'s
  stand-in. The stand-in takes Chrome's flags, writes into its `--user-data-dir`, reads `/requests.json`, posts
  `/results` (`userAgent: fake-chrome/5632`, one `{echo: request}` per request) and keeps running until it is killed.
  Real Chrome is never started.
- **Process exit and the filesystem.** These are OS boundaries the issue is about, so the test models them:
  - `#5632.73ebe401`: Chrome's group exits half a second after it is signalled. A spy on `process.kill` delivers the
    group's first terminating signal through a `sleep 0.5; kill -KILL` child, so the group really is alive until
    then. The ways a profile can be removed (`rmSync`, `rm`, `fs.promises.rm`, `node:fs/promises` `rm`) see a
    `deep-532-chrome-*` folder as still being written while any process of that group is alive and not a zombie
    (`ps`). In that state they throw `ENOTEMPTY`, as the issue's failure does. With `maxRetries`, they hold that
    state for at most rm's own retry budget (the sum of `i × retryDelay`) and then remove the folder for real.
  - `#5632.80f231b6`: nothing is modelled. The stand-in leaves a read-only folder holding a file in the profile, so
    the real `rmSync` can't remove it and fails with `ENOTEMPTY` on its own.
- **What each test expects.**
  - `#5632.73ebe401`: `inChrome` resolves with the replies, and the profile is gone afterwards. Both kinds of fix the
    criterion allows pass: one that waits for the group to exit, and one that retries.
  - `#5632.80f231b6`: `inChrome` still resolves with the replies, the profile folder is left in place, and something
    written to the console, stdout or stderr names the folder (its `deep-532-chrome-…` name).

Each test was checked against twin copies of helpers.ts in a throwaway clone (never committed). Both tests pass
with each of these cleanups:

- wait for Chrome's `exit`, then `rmSync` inside `try`, with a `console.warn` naming the profile;
- `rmSync` with `maxRetries: 10` inside `try`, writing to stderr;
- `await rm(…, { maxRetries: 10 })` from `node:fs/promises`, with `console.error`.

Each of these twins fails exactly one test:

- a cleanup with only `try` and a warning fails `#5632.73ebe401`: the profile is left behind;
- a cleanup that waits and then swallows the error silently fails `#5632.80f231b6`: nothing names the folder.

## How to run

From the checkout root, with Node 24.22.0. The suite is fast and untimed, starts no real Chrome, and needs no
`lane.json`:

    npx vitest run tests/acceptance/5632

In a checkout where `@deepbuild/config-eval` isn't built, vitest.config.ts can't load. In that case, run:

    NODE_OPTIONS=--conditions=development npx vitest run --configLoader native tests/acceptance/5632

BASE-FAILURE.txt holds the base run.
