# Acceptance tests for #6061: a landing BLOCKED on a program the host lacks

Written blind, from issue #6061, the design and the base commit (main `2f549b7ecb`), by a job that never saw an
implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding).

| ID | Criterion | Test |
| --- | --- | --- |
| `#6061.b21e3c49` | A work run whose landing reads BLOCKED because `deep-js-list` isn't built shows, in `deep work show` and the issue's newest `work.state`, the words `cargo build -p deep-js-list` | `held.test.ts`, first test |
| `#6061.3f0b45d6` | That run starts one attempt on the issue, not three, and raises at most one ask, which names the same command | `held.test.ts`, second test |

Each test's title is its criterion's ID and full text (`#6061.` and the first 8 hex digits of SHA-256 of the
criterion's text, white space collapsed, as `scripts/proof-change.mjs` computes it). Both read one run, opened once.

## What was read

- The issue's text, and the record it cites: `docs/evidence/6027/without-deep-js-list.txt` and
  `with-deep-js-list.txt`.
- `docs/technical-design.md`: the **Work runs** bullet, "Attempt and plan" (the paragraph on each attempt's agent,
  model and cause, and the breaker's ask), the unblock ask paragraph, "Where they reach you", "How runs become one of
  five verdicts" (BLOCKED carries cause, owner, since), "Dogfooding", "Tests written blind" and "Wrong programs".
- `AGENTS.md`, `GLOSSARY.md`, and `tests/acceptance/1832/README.md` for the form of a twin kept as lines.
- `tests/acceptance/1332/` (README, `helpers.ts`, `forge.ts`, `fixtures/agent.mjs`, the tests) and `../29/h-d.ts`,
  imported by path, not copied or edited.
- At the base, for surfaces and twins only: `packages/checks-command/src/listing.ts` (`program()`, `HelperNotBuilt`),
  `packages/checks-command/src/index.ts` (a run whose helper isn't built is `missing`; a command that starts no test
  tool is judged by its exit status and lists nothing), `packages/evidence/src/helper.ts`, `packages/hub/src/paths.ts`,
  `packages/hub/src/landing.ts` (`heldWhy`), `packages/hub/src/work.ts` (`deep work show`, `work.state`,
  `work.attempt`, the breaker), `packages/verdicts/src/engine.ts` (a missing run's BLOCKED row,
  `missing <cause>, owner <owner>`), `packages/gate/src/claim.ts` and `checkouts.ts` (a missing run's owner).

## The world

#1332's world (`World.open` of `../1332/helpers.ts`): the fixture forge, the shop repo, the hub's checkout, the played
Claude Code (`fixtures/agent.mjs`, plan `work` for each issue: it writes `src/i<n>.txt`, commits, pushes and opens a
pull request `Closes #<n>`), deep-hook in the agents' hooks, and `deep` as you run it. Two issues:

- **#100**, with #1332's check `.deepbuild/checks/i100.sh`, `node --test tests/acceptance/100/i100.test.mjs`. Judging
  a `node --test` run lists the file's tests with `deep-js-list`, so its landing reads BLOCKED.
- **#101**, the clock: its one requirement's check is `.deepbuild/checks/i101-exit.sh`, a `node -e` that exits 1 when
  `src/i101.txt` says BROKEN. It starts no test tool, so nothing lists tests and it lands PASS with no `deep-js-list`.
  It is added to main in one commit after `World.open`, and the hub's checkout is pulled before the run.

The run is `deep work "work through #100 and #101 with Claude Code, one at a time" --repo <checkout> --json`, answered
yes with `deep inbox answer`.

**The hub runs from code with no `deep-js-list`.** The checkout this suite runs in has `deep-js-list` built, and the hub
finds it three folders above its listing module. So, after `World.open`, the world stops the hub it started (by PID)
and starts `deep hub run` again on the same root and environment from a code root inside the world's folder
(`<world>/code`): every entry of this checkout linked, but `packages/*/dist` copied (Node resolves a module's
`import.meta.url` to its real path, so a link would lead back here), `node_modules` rebuilt as links with each
workspace link (`@deepbuild/*` → `../../packages/*`) kept relative so it lands in the copy, and `target/debug` holding
links to every helper this checkout built except `deep-js-list` (deep-hook and deep-evidence among them). Nothing of
this checkout's `target/` is moved, renamed or deleted. No `.git` is linked. A missing deep-hook or deep-evidence, a
hub that doesn't start, or an approval that can't be raised reads `BLOCKED:`.

**What the world proves before any assertion.** The run's landing for #100 reads BLOCKED (`landing.made`), and the
`verdict.made` of that claim reads BLOCKED with a reason naming `no deep-js-list is built under <world>/code/target`:
the listing module's own message, from the copy. Otherwise the world throws `BLOCKED:` quoting the newest verdicts
and landings. The test then waits (2 s reads of the record) until #101's newest `work.state` reads `PASS`, up to
30 minutes.

## What each test drives and reads

1. **`#6061.b21e3c49`**: once the world has run, `deep work show --repo <checkout> --json` (run with `deep` as you
   run it, in the checkout) prints a row for #100 (the shallowest object naming issue 100 with a string `word`,
   #1332's `rowsOf`), and that row's JSON holds `cargo build -p deep-js-list`. The record's newest `work.state` whose
   `data.issue` is 100 holds the same words in its data.
2. **`#6061.3f0b45d6`**: #101 landed (its newest `work.state` reads `PASS`) within the 30 minutes; the played agents'
   own logs hold one start on #100; the record holds at most one `ask.created` besides the run's approval, and each
   one's data holds `cargo build -p deep-js-list`.

## Readings of what the criteria leave open

- **"Starts one attempt"** is read off the played agents' own logs (#1332's reading of a start), which the hub can't
  edit.
- **"Not three"** is judged once the run has had its chance to start another: one at a time, #101 can start only once
  #100 gives up its slot (design, Work runs: "a task waiting on a person gives up its slot"), and the pass in which
  #101's attempt ends with its landing is the pass that would start #100 again, before it records #101's `PASS`.
  Waiting for #101's `PASS` is therefore an event, never a fixed wait. A run that never lets #101 land within 30
  minutes fails the second test at its first assertion.
- **"Raises at most one ask"**: every `ask.created` in the record but the run's approval, which is the run itself, not
  one it raises. The clock issue raises none on a run that works (#1332's AC1 world: the approval is the only ask).
- **"Names the same command"**: the ask's recorded data holds `cargo build -p deep-js-list`.
- **"Shows in `deep work show`"**: the row's JSON, any field of it (`word`, `waits_on`, `why` or another).
- The record's path in a reason may be scrubbed; the world's own reading only needs `no deep-js-list is built under`
  followed by a path ending in `/code/target`.

## Twins (`twins.json`), one per criterion, kept as lines

| Twin | Criterion | The wrong program | Where the test fails |
| --- | --- | --- | --- |
| `reason-names-no-command` | `#6061.b21e3c49` | `listing.ts`'s message for a missing `deep-js-list` keeps `no deep-js-list is built under <root>/target` but ends `; build it first`, naming no command | the first test, at `deep work show's row for #100 ... names cargo build -p deep-js-list` (`toContain`) |
| `missing-owned-by-agent` | `#6061.3f0b45d6` | a missing run's owner, in `gate/src/claim.ts` and `gate/src/checkouts.ts`, is the agent, not you: the verdict still reads BLOCKED on the same message, now `owner agent`, a reason the verdict gives the agent | the second test, at `the run starts one attempt on #100, not one per send-back` (`toBe(1)`): a run that sends the agent back starts three |

Neither twin touches a line a change for this issue has reason to edit (`heldWhy`, the work run's attempts and rows).
Both keep the world's own reading (BLOCKED, naming `no deep-js-list is built under <world>/code/target`), so they fail
at the criterion's assertion, never `BLOCKED`. `missing-owned-by-agent` assumes the change reads the owner the verdict
gives (the issue's "a reason the verdict gives to you, not to the agent"); a change that holds every BLOCKED change
alike would not fail on it.

## What the base does

At the base the world sets up and both tests fail at their own assertion (`BASE-RUN.txt`, 125 s at a one-minute load
of 292 to 449). #100's verdict reads BLOCKED with `missing no deep-js-list is built under <world>/code/target; run cargo
build -p deep-js-list first, owner you`, yet three attempts start on it within 18 s, and its row in `deep work show`
is `{"issue":100,"word":"needs you","waits_on":"you","why":"3 attempts were replaced"}`, naming no command. #101 lands
after the breaker's ask, so the second test passes its first assertion and fails at `expected 3 to be 1`.

## Run them

```sh
export PATH="$HOME/.local/share/fnm/node-versions/v24.22.0/installation/bin:$PATH"   # the repo's Node
npm ci && npm run build --workspaces                                  # the hub runs a copy of packages/*/dist
cargo build --locked -p deep-hook -p deep-evidence                    # deep-js-list is left out of the copy, built or not
node scripts/throttle.mjs test --wait 240 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6061 --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/6061/tsconfig.json
```

The world lives under `/tmp/dh1332-*` (#1332's world, a short path for the hub's socket), HOME set there, removed at
the end. Every process is stopped by its PID: the hub this folder started and what runs under it, then #1332's own
cleanup. It runs alone (`lane.json`). Vitest with `--root` leaves `node_modules/.vite/` here; delete it after a run.
