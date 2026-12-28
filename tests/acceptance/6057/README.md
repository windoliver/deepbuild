# Acceptance tests for #6057: one cause, one Flaky issue; a stopped tick keeps what it filed

A blind job wrote these tests from three inputs only: issue #6057 as given to it, AGENTS.md (the issue links no design
section), and the base commit `5b65c3fad3`. At the base I read `scripts/main-watch.mjs` (`run`, `runAt`, `aloneLanes`,
`failsInRound`, `save`, `file`), `scripts/lanes.mjs` (`reportResults`, how a node --test failure's message becomes its
note), `scripts/throttle.mjs` (a test's own table), `scripts/lease`, `scripts/proof-runs.mjs` (`twinOverlay`) and
`scripts/twins-lint.mjs`, and `tests/acceptance/1873/` and `3064/` for their shape. The helpers are written here and
import no other suite's.

## How to run

```sh
node --test 'tests/acceptance/6057/*.test.mjs'
```

Two tests, offline. They need git, Node 24, npm and this checkout's `npm ci` (`lanes.mjs` imports `typescript`), and
no package build. Each runs
`node scripts/main-watch.mjs tick` (this checkout's) in a clone of a fixture repository whose first commit holds this
checkout's `scripts/`, with a lanes shim whose `checks` hold only a unit lane, `node --test tests/*.test.mjs`. HOME and
TMPDIR are a temporary folder per test, so the tick's state is `~/.deepbuild/main-watch/<key>.json` there and the
throttle keeps a table of the test's own. Stand-ins, first on PATH: `gh` (issues are lines in a file; `issue create`
answers with a URL), `claude` and `codex` (record and change nothing) and `deep` (`deep lease --` runs the command).

## What each test proves

| Criterion | ID | Test | What it asserts |
|---|---|---|---|
| Failures of one run that share their message are rerun together and filed as one issue that lists each test. | `#6057.deaaf8fa` | `grouped.test.mjs` | Four fixture tests fail on their first run with one message and pass after. One tick files exactly one issue, its title or body names each of the four test IDs, and the fixture's workspace build, which the tick runs before every run of the lanes, runs fewer than four times after the main run |
| `state.filed` is saved as soon as an issue is filed. | `#6057.bfa5954e` | `saved.test.mjs` | Two fixture tests fail with different messages; whichever is rerun second hangs. While the tick hangs in that rerun, its saved state maps the first test's ID to the one issue filed; the tick's process group is stopped by its PID, the state still holds it, and a second tick (the hang released, both failing first again) files no second issue naming that test |

## Planted wrong programs (twins.json)

Kept as lines over `scripts/main-watch.mjs`, so their `find` lines must still be in the change:

- `unique-messages` (`#6057.deaaf8fa`): `runAt` records each failure's message prefixed with its own ID, so no two
  failures share a message. `grouped.test.mjs` fails: the tick files four issues.
- `saves-at-exit` (`#6057.bfa5954e`): `save` writes the state only when the process exits. `saved.test.mjs` fails:
  the state holds no `filed` entry while the tick runs.

At the base both tests fail for the issue's reasons (`BASE-FAILURE.txt`). The job also checked the tests against a
sketch of a fix of its own, never committed, on which both pass, and each twin laid over that sketch.
