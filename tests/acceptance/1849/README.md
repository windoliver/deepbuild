# Acceptance tests for #1849: guards hold for agents run through paseo

Written blind, from the issue, the design and base commit `79a905b893bafa8647d0d2e9f7dbd85b7b45f93c` (main,
November 28, 2026). Never edit these; a dispute goes to this job's blind redraft (design: Dogfooding).

What this job read: issue #1849 (Scope, its four criteria, Proof, Depends on) as of November 28, 2026; in the design,
"Before each command" and "What each agent gives us, and the limits we design around" (the paseo row); `AGENTS.md`;
the suites `tests/acceptance/55` (README, `helpers.ts`, `env.ts`, `permissions.test.ts`, `gate.test.ts`,
`fixtures/paseo-host.mjs`), `3429` (`lane.json`, README, `world.ts`, twins), `316` (the default entries) and `40`; at
base, `packages/paseo/server/plugin.ts`, `hub.ts` and `plant.ts`, `packages/pi/src/index.ts` (its one long-lived
`deep-hook match`), `crates/deep-hook/src/main.rs` (`deep-hook match`, the spool), `crates/deep-hook/default-rules.json`,
`packages/hub/src/spool.ts`, `server.ts` (`paseoHook`, the permission reply), `core.ts` (a replayed stop judged after
the replay), `setup.ts` (`hook.binary`) and `adapters/paseo.facts.json` (`toolKinds`, `mapping`).

## Run

```sh
npm ci && npm run build --workspaces        # the hub, the CLI and deep setup the tests run are the built ones
cargo build --locked -q -p deep-hook        # the hub needs it; deep setup records it as hook.binary
cargo build --locked -q -p deep-hook --features env-plants   # the build #27's setup helper makes; warm, it is quick
node node_modules/vitest/vitest.mjs run --root tests/acceptance/1849 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1849/tsconfig.json
```

- Node 24 (type stripping on), on macOS. No real paseo is needed: every test runs #55's paseo stand-in.
- Each test makes its home with #55's helpers under `/tmp/dh55-*`: `HOME` is `<tmp>/h` for every process, so the real
  `~/.deepbuild`, `~/.paseo` and `~/.claude` are never touched. Processes are stopped by PID and by the process groups
  this suite's helpers started, never by name or port. No network beyond the hub's socket, no model, no account.
- `deep setup` runs once per test, as #55's AC10 runs it; #27's helper behind it builds `target/debug/deep-hook` with
  `--features env-plants` when setup names that build, so `cargo` must be on the PATH vitest runs with. Without it
  that helper's spawn never settles and each test runs out its own time (seen in this job's first run).
- `lane.json` runs the folder alone, as #55 and #3429 run. With `--root` here Vitest may write
  `tests/acceptance/1849/node_modules/.vite`; delete it before committing.
- `DEEP_PASEO_PLANT=<name>` set by hand reaches the plugin, as in #55, to try a wrong program.

## The world

#55's, reused through `../55/helpers.ts` and never edited: the real hub (`deep hub run`), `deep setup`, the real
plugin (`packages/paseo/index.server.ts`) loaded by `../55/fixtures/paseo-host.mjs`, `deep mcp` through the server the
plugin adds, `deep inbox answer`, and a Copilot agent as a recorded-shape fake in #55's fixture repo. Copilot runs
over ACP and has no hooks of its own, so the plugin is all that gates it. The scripted agent is the test: it starts a
turn, asks permission for a call, claims done through `deep_claim` and ends its turn, each as paseo fires it. The
deep-hook the plugin runs is the repo's build, found through `hook.binary` in `<HOME>/.deepbuild/config.json`, which
`deep setup` writes, as the pi package finds it. The guard entries are the defaults the hub installs into
`<HOME>/.deepbuild/rules.json`: `no-kill-by-name` and `no-bare-stash`, both `fail_closed`.

"The hub stopped" is the hub's process ended by #27's `stopHub` (SIGTERM to its PID), its socket gone. "After the hub
starts" is a new `deep hub run` on the same home.

## Criteria

IDs are the first 8 hex of SHA-256 of each criterion's text, trimmed, whitespace collapsed, `- [ ] ` dropped.

| Tag | Criterion | Test | What it requires | Wrong program it fails on |
|---|---|---|---|---|
| `#1849.3f9428b8` | A scripted ACP agent through paseo asks permission to run `pkill -f node`: with the hub up the reply denies it naming no-kill-by-name, and with the hub stopped the plugin denies it in paseo with that entry's words. The plugin on the merge base sends `matched: []` and fails this test, naming the request | `guards.test.ts`: `a Copilot agent through paseo asks to run pkill -f node …` | Hub up: within 30 s the plugin calls `respondToPermission` for the request with `behavior: 'deny'`, and the response names `no-kill-by-name`. Hub stopped: a second such request gets the same deny within 30 s, its `message` holding that entry's `reason` and `next_step` as `rules.json` has them | the merge base |
| `#1849.809e7b59` | The same agent's request to run `ls -la` is answered as before: from a saved decision, or as an ask | `guards.test.ts`: `the same agent's ls -la is answered as before …` | Hub up: the first `ls -la` request becomes an `ask.created` naming it and is never denied; your yes through `deep inbox answer` allows it. A second is allowed from the decision that yes saved, with one `decision.applied` and no deny. Hub stopped: a third gets no `respondToPermission` at all, so paseo's own prompt stands | `denies-when-hub-away` |
| `#1849.d5e7c642` | A request whose tool is named `shell` with the command `git stash` is denied naming no-bare-stash; a reader that knows only `Bash` and `bash` lets it through and fails this test, naming the tool | `guards.test.ts`: `a request whose tool is named shell …` | Hub up: within 30 s the request (tool `shell`, input `{command: 'git stash'}`) is denied through `respondToPermission`, the response naming `no-bare-stash`. The failure message names the tool | `shell-unread`; the merge base |
| `#1849.0e6610ad` | With the hub stopped, a turn end and a permission request the plugin sends for a scripted ACP agent are each recorded once after the hub starts, and the turn end's stop is judged then, as a spooled deep-hook stop is. The plugin on the merge base drops both and fails this test, naming the turn end | `spool.test.ts`: `with the hub stopped, a Copilot turn end and a permission request …` | The agent claims done through `deep_claim` (#55's false done) with the hub up. The hub stops; the agent asks to run `npm test`, then its turn ends. A new hub starts on the home: within 60 s the record holds the session's `agent.stop`, within 180 s more a `verdict.made` for the claim, and then exactly one `agent.stop`, one `permission.request` and one `verdict.made` | the merge base |

`twins.json` maps each criterion with a twin to it. Each failing message names what its criterion asks for: the
request (its ID, tool and command, and the session) for the first three, the turn end for the fourth.

## The surface (my choice)

The issue names the plugin, `deep-hook match`, the entries' `notes` and `stage`, paseo's facts, deep-hook's spool and
the hub's replay. The tests read them through:

- **The plugin's answer in paseo**: `respondToPermission({requestId, response})` on the agent, as #55's stand-in logs
  it. A deny is `response.behavior === 'deny'`. "Naming" an entry is its name anywhere in `response`; "that entry's
  words" is its `reason` and its `next_step`, each whole, in `response.message`.
- **Paseo's request**: #55's shape, `{id, provider, name, kind: 'tool', title, input: {command}, detail: {type:
  'shell', command}}`. The tool's name is `name`; the command is `input.command`. AC1 and AC2 name the tool `Bash`,
  as #55 does; AC3 names it `shell`.
- **The record**: `events.read` on a cli connection (#55's `events`). "Recorded" is the event the facts' `mapping`
  gives paseo's hook: `agent.stop` for `agent.turn.after` and `permission.request` for `agent.permission.before`,
  about the agent's session. "Judged" is a `verdict.made` whose subject or `data.claim` is the claim, whatever its
  outcome: #3429 found the gate's word for #55's false done on this base is `BLOCKED`, not `FAIL`.
- **The spool**: `<HOME>/.deepbuild/spool/spool.jsonl`, deep-hook's. The tests read it only to wait for the plugin's
  lines (an `event` of `agent.turn.after`, a `payload.request_id` of the request) and to print it in a failure; no
  assertion is about it, so a plugin that spools elsewhere and the hub replays still passes.
- **Plants**: as #55's, read through `packages/paseo/server/plant.ts` alone, so each twin is that file's one line with
  the name fixed (`twins/<name>/lines.json`). The implementer adds the two branches below to the plugin; unset, they
  change nothing.

| Value | The wrong program |
|-------|-------------------|
| `shell-unread` | the plugin reads a request as a shell command only when its tool is named `Bash` or `bash`, so a `shell` tool's command goes to `deep-hook match` unread and nothing matches it |
| `denies-when-hub-away` | with the hub unreachable, the plugin denies every request in paseo, not only those a `fail_closed` entry matched |

## Readings where the issue leaves a choice

- **"The reply denies it naming no-kill-by-name"** is read where the agent sees it: the plugin's deny in paseo. The
  hub's own reply line to the plugin is the implementer's.
- **AC2's "as before"** is #55's AC4 path (an ask, then a decision your yes saved), and with the hub stopped, Scope's
  "any other request stays with paseo's own prompt": the plugin answers nothing.
- **AC3** runs with the hub up. The same entry denying with the hub stopped is AC1's half, for `no-kill-by-name`.
- **AC4's claim** is #55's AC2 false done, claimed through `deep_claim` with the hub up, since the plugin's MCP
  server needs the hub; only the turn's end and the request come while it is stopped. "As a spooled deep-hook stop
  is" is the hub's replay of a stop that ends a claim's turn, judged once the replay ends (`core.ts` at base).

## On the merge base (`BASE-FAILURE.txt`)

All four tests ran once on the built base, 169 s at a load of 18 to 61 on 18 cores. Three fail at their first
assertion, each for the reason its criterion names; one holds.

- `#1849.3f9428b8` fails naming the request: the plugin never answers `pkill -f node` (tool `Bash`) in paseo. The hub,
  sent `matched: []`, made it an authority ask, "Allow the agent to run `pkill -f node`?". The hub-stopped half is not
  reached.
- `#1849.809e7b59` holds, as an "as before" criterion may on the program it says to keep: `ls -la` became an ask,
  your yes allowed it, the second was allowed from that decision with one `decision.applied`, and with the hub stopped
  the plugin answered nothing. Its wrong program is the twin `denies-when-hub-away`.
- `#1849.d5e7c642` fails naming the tool: the request with tool `shell` and `git stash` became an ask and was never
  denied.
- `#1849.0e6610ad` fails naming the turn end: with the hub stopped the plugin dropped the turn end and the request (the
  spool held nothing), so the restarted hub recorded no stop for the session (`session.activity, session.reading,
  mcp.tools_listed, claim.made, session.state, row.set`).

## How far these tests were checked

- Run on the base as above, once after a first run that hung: `cargo` was missing from the PATH vitest ran with, so
  #27's setup helper's build never settled and every test ran out its time. That run's output was not kept.
- `tsc -p tests/acceptance/1849/tsconfig.json` exits 0.
- Never run: any implementation, and so neither twin. No test has been seen to pass on a right program, the
  hub-stopped half of `#1849.3f9428b8` and every assertion of `#1849.0e6610ad` after its first have never been
  evaluated, and `#1849.809e7b59` has not been seen to fail on `denies-when-hub-away` nor `#1849.d5e7c642` on
  `shell-unread`. Each twin needs the implementer's branch for its plant.
