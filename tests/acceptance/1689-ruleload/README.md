# Acceptance tests for #1689: the hub never branches on an agent's name (rule-loading family)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces)) and base commit `6e783c747`, by a job that never saw an
implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job (design: Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no comments apart from
each timer's `// deadline:` marker, so what they would say is here.

This suite covers one family of the issue's several, which of your rules a session's start slice sends it given the
rule files its agent loads by itself, so the pull request says `Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/` holds the lint's) | - |
| AC2 | `#1689.a9974a50` | `ac2-rule-load.test.mjs` (2) | the Codex-facts test fails at its fake's assertion; the Claude Code-facts test passes (its twin fails it) |
| AC3 | `#1689.4556b56f` | none | open: the allowlist ending at must-keep branches is later work |

Each test's name starts with its criterion ID and AC number.

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`; the tests write hook lines to the hub's socket
themselves):

```
node --test --test-concurrency=1 'tests/acceptance/1689-ruleload/*.test.mjs'
```

`lane.json` runs the folder alone: each test starts a real hub (`deep hub run`), which binds the OTLP port.

## What was read

`AGENTS.md`; the issue's body; `tests/agent-name-branches.json` (the entry
`packages/hub/src/session-memory.ts agent === 'codex'`); `packages/hub/src/session-memory.ts` (`startSet`,
`startRules`, `delivered`), `rule-load.ts` (`loaders`, `lostIn`, `loadedAtStart`, `agentOf`), `rules.ts` (`readRuleFiles`,
`repoScope`'s `native`, `rulesOf`, `reaches`, `cachedLost`), `core.ts` (`buildReply`, `startReply`), `server.ts`
(`hook`, `holdFor`, `coreReply`), `hook-replies.ts` (`coreReplyLine`), `hub-shared.ts` (`rulePieces`, `RULES_HEAD`),
`session-state.ts` (`verify`), `codex-settings.ts` (`sessionHomes`); `packages/adapters/src/shipped.ts` (each
adapter's caps, Claude Code's `contextReply`); `adapters/{claude-code,codex}.facts.json` (`ruleLoad`, `contextOutput`,
`transcripts`); and `tests/acceptance/1689-hook-context/`, `1689-codexstop/` and `1689-loops/` for the house shape and
the fake-adapter mechanism.

## What the base does

`startSet` picks a session's own agent by name, `own = agent === 'codex' ? 'codex' : 'claude-code'`, and sends every
`all`-scoped rule that `reaches(rule, own, lost)`: a rule from a file whose `native` agent is not `own`, or one `own`'s
rule-load entry says it loses. A repo-root `CLAUDE.md` is `native: 'claude-code'` and `AGENTS.md` is
`native: 'codex'`. So with both files at a repo's root:

- Codex's start reply carries `CLAUDE.md`'s rule and not `AGENTS.md`'s (its facts' `ruleLoad` loads `AGENTS.md`).
- Claude Code's carries `AGENTS.md`'s rule (shadowed by `CLAUDE.md` in its facts' default mode) and not `CLAUDE.md`'s.
- Any other agent, a fake with Codex's facts among them, is treated as Claude Code: it gets `AGENTS.md`'s rule, which
  an agent with Codex's facts loads itself, and not `CLAUDE.md`'s.

The facts already say which files each agent loads: `ruleLoad` (`rule-load.ts` reads it per facts file, keyed by the
file's stem, `DEEP_HUB_TEST_FACTS` included), so the choice can be read from there.

## The world

A home under `/tmp/d1689r-*` (a Unix socket path must fit in 104 bytes). The hub's environment drops this process's
`DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_`, `CURSOR_`, `PASEO_`, `PI_` and billing variables and sets `HOME` and
`DEEP_HUB_TEST_FACTS`, whose folder holds copies of the shipped `claude-code`, `codex`, `pi` and `paseo` facts and two
fakes, each a shipped facts file with `agent` replaced and a `.parts.mjs` re-exporting that agent's shipped parts
(`fixtures/<fake>.parts.mjs`, from `packages/adapters/dist/unchecked.js`):

| Fake | Facts and parts |
|---|---|
| `corvanthe` | Codex's |
| `mellisard` | Claude Code's |

Each session works in its own git repo under the home whose root holds `CLAUDE.md` and `AGENTS.md`, one bullet rule
each with a fixed marker. A Codex-faced session's rollout is under `~/.codex/sessions/YYYY/MM/DD/` (a `session_meta`
line naming the newest Codex version), a Claude Code-faced one's transcript under `~/.claude/projects/<slug>/`. Each
session sends one SessionStart (`source: startup`); the test reads its acknowledgement and its reply.

## The tests

1. **Codex's facts and parts**: Codex (control) is acknowledged with no error and its SessionStart context carries
   `CLAUDE.md`'s rule, and no part of its reply carries `AGENTS.md`'s, as at the base. The fake `corvanthe` must be the
   same. Fails on the base at the fake's `assert.ok(toldAtStart(...).includes(CLAUDE_RULE))`: the base sends it
   `AGENTS.md`'s rule and not `CLAUDE.md`'s.
2. **Claude Code's facts and parts**: Claude Code (control) is told `AGENTS.md`'s rule and not `CLAUDE.md`'s, as at
   the base; the fake `mellisard` must be the same. Passes on the base (it guards a move that would treat every agent
   but Claude Code as Codex).

## Twins

Both plant a name test at the top of `startSet` (`packages/hub/src/session-memory.ts`), whatever the change reads
after it:

- `start-set-by-codex-name`: `agent = agent === 'codex' ? 'codex' : 'claude-code';` - the base's branch put back.
  Test 1 fails at `corvanthe`'s assertion that it is told `CLAUDE.md`'s rule.
- `start-set-codex-unless-claude-code`: `agent = agent === 'claude-code' ? 'claude-code' : 'codex';`. Test 2 fails at
  `mellisard`'s assertion that it is told `AGENTS.md`'s rule (on the base too).

Their `find` is `startSet`'s signature line at the base; if the change renames that method or its `agent` parameter,
the twins need the line it ends with.

## Not covered

- Not run here (no slot; this job runs no build and no test): only `node --check` on each file and the comment and
  wait ratchets.
- The prompt slice (`promptRules`) and path-scoped notices (`noticesFor`, which already reads `agentOf`) use the same
  choice of own agent but are not driven; nor are user-level files (`~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`),
  memory indexes, or the rule-load losses (over budget, untrusted) that make an agent's own file's rule go by
  DeepBuild's route.
- The recorded `session.rules_delivered` set is not read; the reply is the surface.
- "Each moved family keeps its tests green" is by hand: the hub's rule suites (`tests/acceptance/344/`, `1514/`) on the
  change beside the merge base.
