# @deepbuild/checks-command

## What it is for

The first-party command check kind (#30). It runs a check's shell command in its checkout, hermetically, through host@1 (#236), and reports a closed run outcome, never a verdict: the exit, the scrubbed output, and from the tools' own reports (Vitest, Jest, node:test, pytest, go test) the tests that ran, every attempt, where each failure failed and the files read. `commandCheckKind(host)` fills the check.kind@1 slot. The hub holds the kind in its kind table (`packages/hub/src/kinds.ts`) and runs a claim's command checks through `runCommandCheck`; `@deepbuild/checks-journey` answers a command spec through it.

## Where new code goes

- `src/index.ts`: the run (`runCommandCheck`, `runAddedTests`, `commandCheckKind`), and the readings a result's key holds of the programs a command names (`programReadings`, #2060).
- `src/report.ts`: reading a run's evidence files back; `src/listing.ts`: the tests a file holds, listed from its source; `src/shell.ts`: what a command hides (masks, untraced programs, detached children), and a shell script it runs as `sh file`, read as the command (the hub's drafted checks); `src/seeded.ts`: stand-in detection.
- `src/controls.ts`: the control each Vitest and node:test file gets in a run's checkout, which the report must show failed at its line (#1099's part #33 needs). A file that focuses tests gets a focused control; a control a config's or script's filter leaves out fails the run, naming the filter, or leaves it uncounted when no test was left out (#2081). A control's failure never sets the tool's exit, so a step chained after the tests runs and any failing exit fails the run.
- `runtime/`: reporters and tracers loaded into the run's processes. A new test tool's reporter goes here.
- Tests: `test/` for regressions; the acceptance suite is `tests/acceptance/30/`.

## What it may import

Extension layer. It reaches `@deepbuild/conformance`, `@deepbuild/evidence`, `@deepbuild/gate` and `@deepbuild/supervisor` through their package entries, plus `node:` built-ins. It builds no sandbox, and every process of a check's run goes through the host it is given; the one process it starts itself is `deep-js-list` (`crates/deep-js-list`), the lister `src/listing.ts` asks. It never imports the hub, the CLI or the app.

## Deviations

- `runtime`: plain `.mjs` and Python files, not compiled TypeScript, because they are loaded into every process of a check's run through `NODE_OPTIONS`, `PYTHONPATH` and `PYTEST_PLUGINS` (see each file's header).
- `src/listing.ts`: starts `deep-js-list` once, outside the host, and keeps it for the process's life: it reads no checkout and runs none of a check's code, only the sources it is sent, and lists the tests each Vitest, Jest or node:test file holds, so a test left out fails the run (#4481). It runs the one in this platform's deep-hook package, else this checkout's newest build under `target/`.
