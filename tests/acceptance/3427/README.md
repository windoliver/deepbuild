# Acceptance tests for #3427: words placed in a running turn through paseo never end it

Written blind, from the issue, the design and base commit `2ff88ef0f` (origin/main, November 30, 2026). Never edit
these; a dispute goes to this job's blind redraft (design: Dogfooding).

What this job read: issue #3427 (its bullets, Scope, four criteria, Proof, References) as of November 30, 2026; in
the design, the sections `node scripts/design-section.mjs --issue 3427` prints (the paseo row of "What each agent
gives us", Adapters declare what they can do, Your words from one box); `AGENTS.md` and `CONTRIBUTING.md`; the suites
`tests/acceptance/3429` (the format, `run.ts`, `daemon.ts`, its observer), `55` (`helpers.ts`, `env.ts`,
`fixtures/paseo-host.mjs`, `gate.test.ts`, `permissions.test.ts`), `55-redraft-ac13` (`world.ts`), `27/helpers.ts`,
`2070` (a deep_ask through the plugin's MCP server) and `1501` (`DEEP_HUB_TEST_FACTS`); at base,
`packages/paseo/server/plugin.ts`, `packages/hub/src/answer-delivery.ts` (relay, `session.wait`, `session.delivered`),
`mcp-operations.ts` (deep_ask's wait), `hookmap.ts` (a provider's entry), `socket-adapters.ts`
(`DEEP_HUB_TEST_FACTS`), `adapters/paseo.facts.json`, `adapters/corpus/README.md` and paseo's sets,
`scripts/corpus-paseo.mjs`; and in `@getpaseo/server` 0.17.6, `agent-manager.js` (`steerOrReplaceActiveTurn`), its
custom-provider schema (`extends: "acp"`) and `paseo send --behavior`.

## Run

```sh
npm ci && npm run build --workspaces        # the hub and CLI the tests run are the built ones
cargo build --locked -q -p deep-hook --features env-plants   # the Claude Code test runs it; #27's setup rebuilds it
npm i --prefix <paseo> @getpaseo/cli@0.17.6
DEEP_PASEO_CLI=<paseo>/node_modules/.bin/paseo \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/3427 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/3427/tsconfig.json
```

- Node 24, on macOS. `DEEP_PASEO_CLI` is the `paseo` command of `@getpaseo/cli` at the version
  `adapters/paseo.facts.json` pins (`versions.at(-1)`, 0.17.6 at base); missing or another version, `real.test.ts`
  reads `BLOCKED`, never a skip. It needs no build: nothing of DeepBuild's runs in it.
- Every other test starts its own hub and #55's paseo stand-in under `/tmp/dh55-*` (#55's helpers); the real daemon
  lives under `/private/tmp/dh3429-*` (#3429's `daemon.ts`). `HOME` is inside that folder for every process, so the
  real `~/.deepbuild`, `~/.paseo` and `~/.claude` are never touched. The daemon listens on a free port on 127.0.0.1 with
  its relay off. Processes are stopped by PID and by the process groups the suites started, never by name or port.
- `lane.json` runs the folder alone, as #55 and #3429 run. No network beyond 127.0.0.1, no model, no account. Vitest
  may write `node_modules/.vite` here with `--root`; delete it before committing.
- In a worktree under a checkout whose `.cargo/config.toml` holds a stale `[patch]`, `cargo build --locked` refuses
  to run and the Claude Code test reads BLOCKED from #27's build. For the run in `BASE-FAILURE.txt` this job built
  deep-hook with `--offline` instead, ran the suite, and put `Cargo.lock` back byte for byte; nothing else changed.

## The worlds

- **A real paseo daemon** (`real.test.ts`): `paseo daemon run` at the pinned release, through `../3429/daemon.ts`. The
  scripted ACP agent, `fixtures/acp-agent.mjs`, is added to its `config.json` as a custom provider, `dh3427-acp`, with
  `extends: "acp"` and its command, as paseo's custom-provider schema gives it, so paseo runs it through its generic ACP
  session. It speaks the Agent Client Protocol over stdio. A prompt holding `dh3427-hold` is a turn that runs until
  paseo cancels it (`session/cancel`) or 45 s pass; any other prompt ends its turn at once; a prompt while a turn runs
  is refused as busy. It writes each prompt it takes, each cancel and each turn's end to `<cwd>/.dh3427-agent.jsonl`.
  `../3429/fixtures/observer` writes down each hook paseo fires, with its turn and outcome. The test starts the
  holding turn (`paseo run --no-wait`), waits until the agent took it and `paseo inspect` reads `running`, sends a steer
  (`paseo send --behavior steer --no-wait`), and waits until the agent took the steer's words, every turn that began
  has ended and the agent reads `idle`. DeepBuild's plugin and hub don't run here: the question is what paseo does.
- **Paseo around the plugin** (`answers.test.ts`, `relayed.test.ts`, `world.ts`): #55's world through
  `../55/helpers.ts`. The real hub (`deep hub run`), the real plugin (`packages/paseo/index.server.ts`) loaded by
  `../55/fixtures/paseo-host.mjs`, unchanged, and the agent as a fake with #55's snapshot. The session asks you through
  `deep_ask` on the MCP server the plugin gave it (a taste question with no recommendation, which waits; its call says
  "waiting" after the hub's 40 s, and the answer then goes by the plugin), and you answer with `deep inbox answer`.
- **The Claude Code session** (`relayed.test.ts`) is #55 AC13's redraft world (`../55-redraft-ac13/world.ts`,
  `idleInPaseo`): `deep setup`'s entries and deep-hook, #27's stand-in started by paseo's daemon stand-in, a session
  that asked and stopped. Its waiter is stopped (`stopWaiter`), so the plugin relays for it, as #55 AC13 has it.
- **The provider whose entry says nothing about steering** (`answers.test.ts`, `world.ts`, `quietFacts`): the hub runs
  with `DEEP_HUB_TEST_FACTS` naming a folder holding every `adapters/*.facts.json` as the checkout has them, and in
  `paseo.facts.json` one entry more, `providers["dh3427-quiet"]`: Copilot's entry with every key whose name or value
  speaks of steering (`/steer/i`) left out (a `readBy` or `conformance` that does is given a plain one). So it is an
  ACP agent the plugin gates, as Copilot's is, whose entry says nothing about steering, whatever field the fix names.
  The test is BLOCKED if Copilot's entry isn't one the plugin gates or the copy still speaks of steering.

## The recorded run

Criterion 1 ends: "If the turn runs on and takes the words, this issue closes on that run and the facts say such an
agent steers. Until the run exists, every criterion below reads BLOCKED, never PASS." This suite knows the run exists
by one thing, as #3429's does: the corpus holds it, at

```
adapters/corpus/paseo/<the version the facts pin>/steer-mid-turn/
  session.json       schema corpus.session@1, agent paseo, that version, scenario steer-mid-turn
  events.jsonl       the plugin's hook requests of ONE session of a scripted ACP agent added as a custom provider (its
                     provider none of paseo's own: claude, codex, copilot, opencode, pi, omp, acp), from its first
                     agent.turn.before to the agent.turn.after of every turn that began, the steer sent while the first
                     one ran
  transcript.jsonl   paseo's own record of the agent (paseo inspect), naming that provider
```

as `adapters/corpus/README.md` describes a set and `scripts/corpus-paseo.mjs` records paseo's (`node scripts/corpus.mjs
record --agent paseo`, with a third session there: a holding turn, a steer through paseo, the set the turns' hooks).
The recorded answer is the list of `agent.turn.after` outcomes, in order: `completed` alone is a turn that ran on; a
first turn `canceled` or `failed` and a second `completed` is a turn the steer replaced. The scenario's name and the
one-session rule are this job's choice (the issue names neither). The recording is the implementer's to make and
commit.

- `real.test.ts` runs the real daemon and compares: the recorded outcomes must be the daemon's. A recording that says
  otherwise fails there (invariant 1). If the recording reads as a turn that ran on, Copilot's entry in the facts must
  speak of steering.
- Each test of criteria 2 to 4 calls `needRun` (`run.ts`) once its own assertions hold. A program that fails the
  criterion fails at its assertion; one that holds it reads `BLOCKED` while the corpus lacks the run, and `BLOCKED`
  for good if the run shows the turn running on, since the issue then closes on that run.

## Criteria to tests

IDs are the first 8 hex of SHA-256 of each criterion's text, trimmed, whitespace collapsed, `- [ ] ` dropped.

| Tag | Criterion | Test | What it requires | Wrong program it fails on |
|---|---|---|---|---|
| `#3427.6f835c93` | On the pinned paseo's real daemon, a scripted ACP agent added as a custom provider is sent a `steer` while its turn runs, and what paseo does to that turn is recorded for the corpus (#47). If the turn runs on and takes the words, this issue closes on that run and the facts say such an agent steers. Until the run exists, every criterion below reads BLOCKED, never PASS | `real.test.ts`: `on the pinned paseo's real daemon, a scripted ACP agent added as a custom provider is sent a steer …` | Without the pinned `paseo`, or a turn that isn't running when the steer goes: BLOCKED. The corpus holds the run (above), and its turn outcomes equal the daemon's | `recording-says-it-ran-on`; the merge base (no recording) |
| `#3427.2a955e6e` | An answer to an ask of a Copilot session whose turn is running is placed once, after that turn ends, and the hub's delivery outcome for it reads `next_prompt`. The plugin on the merge base sends it mid-turn and fails this test, naming the turn it replaced | `answers.test.ts`: `an answer to an ask of a Copilot session whose turn is running …` | Answered while the snapshot reads `running`: no `send` carrying the answer within 15 s. The turn ends (snapshot `idle`): within 60 s one `send` carrying it, made at `idle`, into no dialog, no interrupt. Within 30 s a `delivery.outcome` of the ask reads `via: next_prompt`, `outcome: delivered`; no second send or delivered outcome within 5 s more | the merge base; `copilot-steered` |
| `#3427.6895fcf9` | The same answer for a Claude Code session the plugin relays for still goes in mid-turn as a steer, and the turn runs on | `relayed.test.ts`: `the answer to an ask of a Claude Code session the plugin relays for …` | Waiter stopped, a new prompt (`UserPromptSubmit`, and paseo's turn start): answered while the snapshot reads `running`, within 30 s one `send` carrying it, made at `running`, `activeTurnBehavior: "steer"`, no interrupt, no dialog. Claude Code's Stop and paseo's turn end follow; the session's record since the answer holds no `turn.interrupted`, and the plugin sent the answer once | `steers-nobody` |
| `#3427.2f1d9c3c` | A provider whose entry says nothing about steering gets words only at idle. A plugin that reads no word as yes fails, naming the provider | `answers.test.ts`: `a provider whose entry in paseo's facts says nothing about steering …` | As criterion 2's test, for provider `dh3427-quiet` (The worlds) | the merge base; `no-word-steers` |

Each failing assertion's message holds the name its criterion asks for: the turn (criterion 2: the turn's ID, and the
session's), the provider (criterion 4), the session and the turn (criterion 3). `twins.json` maps each tag to its
twins; `twins/README.md` says what each breaks.

### On the merge base (`BASE-FAILURE.txt`)

All four tests ran on the built base with `DEEP_PASEO_CLI` set; `BASE-FAILURE.txt` is the last run, 100 s at a load of
11 to 25 on this Mac.

- `#3427.6f835c93` fails at "is recorded for the corpus": the corpus holds no
  `adapters/corpus/paseo/0.17.6/steer-mid-turn`. Its message holds what the real daemon did: paseo cancelled the
  running turn (the agent's log: `cancel` 1, turn 1 `cancelled`; the observer: `agent.turn.after` `canceled`) and ran
  the steer's words as a second turn, `completed`. So on paseo 0.17.6 a steer to an ACP agent replaces its turn.
- `#3427.2a955e6e` fails at its first assertion: the plugin sent the answer while the snapshot read `running`, with
  `activeTurnBehavior: "steer"`, and the message names the Copilot session and the turn it replaced.
- `#3427.2f1d9c3c` fails the same way, naming provider `dh3427-quiet`.
- `#3427.6895fcf9` holds its assertions and reads BLOCKED from `needRun`: the recorded run is missing.

## Surfaces chosen

- **The plugin's words**: #55's stand-in logs every `send` with the agent's `status` when it was called, its
  `options`, `into` and `interrupt`. "Mid-turn" is a send while the snapshot reads `running`; "a steer" is
  `activeTurnBehavior: "steer"`; "carrying the answer" is the chosen option's label in its text. The stand-in itself
  replaces no turn: "the turn it replaced" is what paseo does with such a send, as `real.test.ts` shows on the daemon.
- **The hub's delivery outcome**: `delivery.outcome` events of the ask in `events.read` (#55's `outcomesOf`); their
  `data.via` and `data.outcome`. On the base, an answer given at idle reads `via: next_prompt, outcome: delivered`.
- **The facts**: no field name is assumed. Criterion 4 reads "says nothing about steering" as no key or value of the
  entry matching `/steer/i`; criterion 1's ran-on branch reads "the facts say such an agent steers" as Copilot's entry
  speaking of steering at all. Which field and value say it is the implementer's.
- **The turn running on** (criterion 3): no `turn.interrupted` of the session after the steer, and one send.

## Open questions

1. **Two sentences disagree about the merge base**, as in #3429: criterion 1 says every criterion below reads BLOCKED
   until the run exists, criterion 2 that the base fails its test. This suite keeps both as far as they go together:
   a program that fails a criterion fails at its assertion, one that holds it reads BLOCKED until the run.
2. **"Takes the words"**: the recording's hooks carry no prompt text, so the recorded answer is the turns' outcomes.
   That the steer's words reached the agent at all is read from the agent's own log on the daemon, and shown in the
   message, not asserted against the recording.
3. **"The facts say such an agent steers"** only matters if a recording shows a turn running on; the daemon shows it
   doesn't on 0.17.6. Its check is weak by design (Copilot's entry speaks of steering).
4. **A provider with no entry at all** is watch-only at base; the Scope says it doesn't steer either. Not tested: the
   criterion names an entry that says nothing.
5. **Criterion 3's "the turn runs on"** is read from the record and the plugin's call, since #55's stand-in replaces no
   turn; whether paseo's Claude Code session takes the steer is paseo's (its `steerActiveTurn`, read from its source).
6. **The answer as the session's next prompt**: the tests ask that it goes once the snapshot reads idle; they don't
   start the next turn with it.

## How far these tests were checked

Run, on the built base: each file alone once, then the whole suite twice, all reading the same. Between the two
suite runs the fixed waits were taken out (the agent's hold waits on paseo's cancel, bounded by a deadline; "nothing
more happens" checks wait for a second send or a second outcome, bounded at 5 s), so that `scripts/wait-ratchet.mjs`
passes on the folder; `BASE-FAILURE.txt` is the second. The real daemon ran four times in all (a scratch probe before
the test was written, the file alone, the two suite runs); each time paseo cancelled the holding turn and ran the
steer's words as a second turn. A throwaway test in this folder, run twice and
deleted, asked and answered with the turn ended first, for Copilot and for `dh3427-quiet`: the plugin sent the answer
once at `idle`, and the ask's `delivery.outcome` read `via: next_prompt, outcome: delivered`, so the assertions after
each failing first one read surfaces that exist on the base. It also showed the hub takes `dh3427-quiet`'s entry: the
session wasn't watch-only and got the answer. `tsc -p tests/acceptance/3427/tsconfig.json` exits 0; `scripts/wait-ratchet.mjs`, `comment-ratchet.mjs`,
`twins-lint.mjs` and `alone-lint.mjs` name nothing in this folder.

Never run: any implementation, guess or twin; the lanes (`scripts/proof.mjs`, `scripts/lanes.mjs`, the preflight).
No test of criteria 2 to 4 has been seen to pass.
