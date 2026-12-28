# Acceptance tests for #6061: a landing BLOCKED on a program the host lacks (blind redraft a)

Written blind from issue #6061, the design and the base commit (main `2f549b7ecb`), by a job that never saw an
implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job (design: Dogfooding).

| ID | Criterion | Test |
| --- | --- | --- |
| `#6061.b21e3c49` | A work run whose landing reads BLOCKED because `deep-js-list` isn't built shows, in `deep work show` and the issue's newest `work.state`, the words `cargo build -p deep-js-list` | `held-on-a-missing-lister.test.ts`, the first test |
| `#6061.3f0b45d6` | That run starts one attempt on the issue, not three, and raises at most one ask, which names the same command | `held-on-a-missing-lister.test.ts`, the second test |

## What was read

- Issue #6061 (its text, Scope, both criteria and Proof) and the record it cites, `docs/evidence/6027/` (both files).
- `docs/technical-design.md`: the **Work runs** bullet, "Each attempt records its agent", "An unblock ask is not a
  question", **Where they reach you**, How runs become one of five verdicts, Dogfooding, Tests written blind, Wrong
  programs. `AGENTS.md`, `GLOSSARY.md`.
- `tests/acceptance/1332/` (README, `helpers.ts`, `forge.ts`, `fixtures/agent.mjs`, its tests), the world the issue's
  Proof names, and the folders it imports by path (`../29/h-d.ts`, `../1331`, `../1325`, `../46`).
- At the base, for surfaces and the twins' places only: `packages/checks-command/src/listing.ts` (`program()`),
  `packages/hub/src/work.ts` (the issue rows and `work.state`, `work.attempt`, the breaker), `packages/hub/src/landing.ts`
  and `landing-judge.ts` (`landing.made`, the held reason), `packages/verdicts/src/engine.ts` (a missing run's BLOCKED
  reason), `packages/gate/src/claim.ts` and `checkouts.ts` (a missing run's owner), `scripts/lanes.mjs` and
  `scripts/alone-lint.mjs`.

## The world

#1332's world, imported whole and unchanged, with `deep-js-list` left unbuilt. The hub finds `deep-js-list` beside the
built listing module, in the platform package, or under `target/{release,debug}` of the tree its code runs from, so the
world can't run the hub from this checkout, whose `target/debug` holds one that other runs share. `code-root.ts` makes
a code root under `/tmp/dh6061-*`: a clone (`cp -c`) of every top-level folder of this checkout but `node_modules`,
`target`, `tests` and `known-failures`, of the five suites #1332's world imports, a `node_modules` whose third-party
entries link to this checkout's and whose `@deepbuild/*` link to the root's own `packages/*`, as npm's relative links do,
and a `target/debug` holding copies of `deep-hook` and `deep-evidence` only. The test then imports #1332's `helpers.ts`
from that root, so its `REPO`, its CLI (`packages/cli/dist/main.js`), its `deep-hook` and the hub it starts are the
root's. A root that still holds a `deep-js-list` anywhere `program()` looks, or a checkout without `deep-hook` or
`deep-evidence` built, throws `BLOCKED:`. The root is removed at the end.

The run: one issue, #100, with #1332's one requirement on `.deepbuild/checks/i100.sh` (`node --test`), worked by the
played Claude Code (`work`: it writes, commits, pushes and opens a pull request `Closes #100`). `deep work "work through
#100 with Claude Code, one at a time" --repo <checkout> --json` raises the approval, answered yes with `deep inbox
answer`. Before any assertion about the run, the world is shown to be the one the issue names: the record's first
`landing.made` `judged` for #100 reads `BLOCKED`, and its claim's `verdict.made` reasons hold `no deep-js-list is built
under`. Anything else throws `BLOCKED:` naming the verdict.

The scene then waits on the record, up to 20 minutes, for the first `work.state` for #100 after that judgement that
leaves it waiting on you (`word` `needs you`, or `waits_on` naming you).

## What each test drives and reads

- **`#6061.b21e3c49`**: the record's newest `work.state` for #100 (`events.read`), its whole data, holds
  `cargo build -p deep-js-list`; then `deep work show --repo <checkout> --json`, #100's row (#1332's `rowsOf`), holds it.
- **`#6061.3f0b45d6`**: the issue reached a state waiting on you; the record holds one `work.attempt` `started` for #100,
  and one played agent started on it (its own log); at most one `ask.created` besides the approval, and each such ask's
  data holds `cargo build -p deep-js-list`.

Both tests read one run (the second reuses the first's scene).

## What the base does

`BASE-RUN.txt`: the world's check holds (#100 judged BLOCKED, `no deep-js-list is built under …`), then the run
sends the agent back twice and its breaker asks: #100's newest `work.state` reads `3 attempts were replaced`, and the
record holds three attempts. Both tests fail at their own assertions, the first at its `work.state` words, the second
at its attempt count.

## The twins

Kept as lines (`twins.json`, `twins/<twin>/lines.json`, the form of `tests/acceptance/1832/README.md`).

| Twin | Criterion | The wrong program | Where the test fails |
| --- | --- | --- | --- |
| `missing-helper-names-no-command` | `#6061.b21e3c49` | `listing.ts` says `no deep-js-list is built under <root>/target; build its crate first`: the BLOCKED reason names no command | the first test's `expect(…newest work.state…).toContain('cargo build -p deep-js-list')`, "#100's newest work.state names the command to build the lister" (the world's check still passes: BLOCKED, `no deep-js-list is built under`) |
| `missing-run-owned-by-agent` | `#6061.3f0b45d6` | a missing run's owner is the agent, not you (`packages/gate/src/claim.ts` and `checkouts.ts`), so the verdict gives its BLOCKED to the agent and the run sends it back | the second test's `expect(attempts.length).toBe(1)`, "the run starts one attempt on #100, not one per send-back", with three attempts |

## Readings of what the criteria leave open

- **"Shows the words"**: the text of #100's newest `work.state` event's data, and of its `deep work show` row, holds
  `cargo build -p deep-js-list` exactly, wherever in it.
- **When "newest" and "one attempt" are read**: once the issue waits on you after its BLOCKED judgement (the design:
  a task waiting on a person gives up its slot; the issue: "its issue waits on you, naming the reason"). On the base that
  state comes only after the third attempt and the breaker's ask. A run that never leaves the issue waiting on you fails
  the second test's first assertion after 20 minutes.
- **Attempts** are the record's `work.attempt` `started` events for the issue, and the played agent's own starts.
- **An ask the run raises** is any `ask.created` other than the approval; "names the same command" is its data holding
  `cargo build -p deep-js-list`. None at all passes "at most one".

## Run them

```sh
export PATH="$HOME/.local/share/fnm/node-versions/v24.22.0/installation/bin:$PATH"
npm ci && npm run build --workspaces
cargo build --locked -p deep-hook -p deep-evidence
node scripts/throttle.mjs test --wait 240 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6061-redraft-a --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/6061-redraft-a/tsconfig.json
```

The suite runs alone (`lane.json`: it copies helpers from `target/debug` and starts a hub). Vitest with `--root` leaves
`node_modules/.vite/` here; delete it after a run.
