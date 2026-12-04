# Acceptance tests for #1689: the hub never branches on an agent's name (doctor and status family)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces)), the design's health paragraph (each adapter gives
`deep doctor` its own list; a repo whose own status line overrides the forwarder shows its sessions' plan windows as
unknown) and base commit `6eba6353a`, by a job that never saw an implementation. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Node's test runner
and built-ins only; the `.mjs` files hold no comments apart from each timer's `// deadline:` marker, so what they
would say is here.

This suite covers one family of the issue's several, doctor and status: the six entries of
`tests/agent-name-branches.json` in `packages/hub/src/doctor.ts` and `status.ts`. The pull request says
`Part of #1689`.

| AC | ID | Tests | On the base (`6eba6353a`, Mac, Node 24.22.0) |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/` holds the lint's) | - |
| AC2 | `#1689.a9974a50` | `ac2-status-line.test.mjs` (1) | fails at its assertion: `velmorant (Claude Code's facts) reads its windows unknown`, the fake's row has no readings; every control and negative fake before it passes |
| AC3 | `#1689.4556b56f` | none | open: the allowlist ending at must-keep branches with reasons is later work |

The test's name starts with its criterion ID and AC number.

Run, from the repo's root, under Node 24.22.0 or newer, after `npm ci`, `npm run build --workspaces` (which builds the
supervisor helper the hub spawns) and `cargo build -p deep-hook` (the hub refuses to start without a deep-hook under
`target/`; the test sends hook lines to the hub's socket itself, so deep-hook is never run, only found):

```
node --test --test-concurrency=1 'tests/acceptance/1689-doctor-status/*.test.mjs'
```

`lane.json` runs the folder alone: the test starts a real hub (`deep hub run`), which binds the OTLP port.
`ac2-status-line.test.mjs` is listed as slow.

## What was read

`AGENTS.md`; the issue's body and comments; the design's outline for the issue and its health paragraph;
`tests/agent-name-branches.json`; `packages/hub/src/doctor.ts` (`hookItems`, the Claude Code and Codex sections,
`codexItems`), `hook-programs.ts` (`unrunnable`, `recordedRuns`, `RUN_BY`), `status.ts` (the row readings: the
shadowed status line and the Codex readings), `claude-settings.ts` (`shadowedBy`, `FORWARDER`), `codex-loops.ts`
(`rowReadings`), `stop-judging.ts` (`codexStop`) and `core.ts` (where it is called, by name), `adapter-facts.ts`;
`packages/adapters/src/{types,facts,shipped}.ts` (`ADAPTERS`, `FOREIGN`); `adapters/*.facts.json` (`usage`),
`adapters/hooks.facts.json`, `adapters/loops.facts.json`; `tests/acceptance/1689-hook-context/` for the house shape and
the fake-adapter mechanism.

## What the base does

- `status.ts` ~553: a session's row gets the reading
  `5 h · unknown: <repo>/.claude/settings.json sets statusLine.command, which runs instead of DeepBuild's status line forwarder, so this session's plan windows aren't read`
  when its repo's own `.claude/settings.json` or `.claude/settings.local.json` sets a status line, but only when the
  row's agent is `claude-code` or `claude`. Cursor (whose hooks Claude Code's adapter maps), Codex, pi and paseo get
  none; so does a fake adapter with Claude Code's facts and parts.
- `status.ts` ~557: a row's `Codex …: …` readings (windows, billing, goal, heartbeats, written by `codexStop` at a
  Codex stop) are read only for rows whose agent is `codex`.
- `doctor.ts` ~198, ~334, ~344: `hookItems` lists the items of DeepBuild's own installation in the two settings files
  setup writes (Claude Code's `settings.json`, Codex's `hooks.json`); the Claude Code section keeps the items labelled
  `claude-code`, and the unrunnable hook programs are split between the two files by the label `unrunnable` gives
  each (`'claude-code' | 'codex'`). No registered adapter is read there.

## The shapes chosen (the implementer builds exactly this)

**No new cap, fact, part, file or variable.**

- **`status.ts` ~553, the shadowed status line: the existing fact `usage.costFrom`.** A row reads its plan windows
  unknown in a repo whose own status line shadows the forwarder exactly when its agent is not `FOREIGN` and the facts
  of the adapter its hooks map through (`adapterOf(agent)`) say its session usage comes from the status line:
  `usage.costFrom` starts with `the status line's` (Claude Code's: "the status line's cost.total_cost_usd in a session,
  the result event's total_cost_usd in a job"; Codex's, pi's and paseo's start otherwise). The reading's words are
  unchanged. Why this fact: the forwarder is the status line, and a status line that shadows it leaves unread exactly
  what that agent's facts say is read from it. Why not `ADAPTERS[agent] === 'claude'`: that is the name test moved one
  table over. Why `FOREIGN` stays: Cursor and Grok map through Claude Code's adapter but run no Claude Code status line;
  the base gives them no reading, and `FOREIGN` is a set the hub already reads.
- **`status.ts` ~557, the Codex readings: no cap or fact; the name test goes.** `rowReadings` is read for every row.
  Only a Codex stop writes `Codex …: …` readings (`codexStop`), so every shipped agent's rows read as at the base; which
  agents' stops are read that way is decided where `codexStop` is called (`core.ts`, the transcript-reading family),
  not on the row.
- **`doctor.ts` ~198, ~334, ~344: no cap or fact; keyed by the settings file, not the agent.** These branches pick
  between DeepBuild's two installation records, not between agents' sessions: setup writes Claude Code's settings and
  Codex's hooks file, and no adapter is read there. ~334 keeps the unrunnable programs whose `file` is the Claude Code
  settings file `hookItems` reads (`claudeSettings()`); ~344 those whose `file` is `join(recordedHome(root), 'hooks.json')`;
  ~198 keeps the `hookItems` items that are not Codex's section (those `codexItems` lists, `item` starting `codex.`).
  `deep doctor`'s output is unchanged for every shipped agent.

The fakes reuse the base's mechanism unchanged (`DEEP_HUB_TEST_FACTS`, `<agent>.facts.json` with a renamed `agent`,
`<agent>.parts.mjs` whose default export is an `AdapterParts` copied from `packages/adapters/dist/unchecked.js`'s
`shipped()` without `facts` and `mapHook`). The folder's one-line module per fake re-exports `fixtures/<agent>.parts.mjs`
by its file URL. Two fakes change one existing fact's text, which the base registers (it reads `usage.costFrom` as a
string).

| Fake | Facts | Parts |
|---|---|---|
| `velmorant` | Claude Code's | Claude Code's |
| `skardlune` | Claude Code's, `usage.costFrom` Codex's | Claude Code's |
| `brintavel` | Codex's | Codex's |
| `oskerane` | Codex's, `usage.costFrom` Claude Code's | Codex's |

## The world

A home under `/tmp/d1689s-*` (a Unix socket path must fit in 104 bytes) and a git repository `work` whose committed
`.claude/settings.json` sets `statusLine` to a command of its own (not the forwarder). The hub's environment drops this
process's `DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_`, `CURSOR_` and billing variables and sets `HOME` and
`DEEP_HUB_TEST_FACTS`, whose folder holds copies of the shipped `claude-code`, `codex`, `pi` and `paseo` facts and the
four fakes. Each session sends SessionStart and UserPromptSubmit in `work` (Codex-faced ones with Codex's `model`,
`permission_mode` and `turn_id`; Cursor's with `cursor_version`), then `deep status` is read: each session's row line
names its agent, and the indented lines under it are its readings.

## The test

`ac2-status-line.test.mjs`: seven sessions in one hub. Every SessionStart is acknowledged and every session has a row.
Claude Code (control) reads its windows unknown, naming `work/.claude/settings.json` and `statusLine.command`, as at the
base. Cursor and Codex (controls) read no unknown window, as at the base. `skardlune` and `brintavel` must read none.
`velmorant` and `oskerane` must read it.

## The expected base failure

All fakes register and their sessions are listed; only the name decides. The test fails at
`assert.ok(unread(rowFor(read, 'velmorant')))`: the fake's row has no readings (run here on the base: exactly that).

Wrong programs it catches once the hub reads the fact: the name test left in place (at `velmorant`); the test moved to
`ADAPTERS[agent] === 'claude'` or to any cap, part or fact Claude Code's adapter has (at `oskerane`, which has only
Codex's, and `skardlune`, which has all Claude Code's but `costFrom`); the reading given to every agent (at Cursor,
Codex, `skardlune`, `brintavel`); `FOREIGN` dropped (at Cursor). It fails on the merge base at its assertion, so it
needs no twin.

## Not covered

- `status.ts` ~557 is not driven: a fake's `Codex …: …` readings are written only once `codexStop` runs for it, which
  `core.ts` decides by name (another family). The shape binds it; `packages/hub/test/` status and Codex-loop suites and
  `tests/acceptance/39*` stay green by hand.
- `doctor.ts`'s three branches are not driven by a fake: no registered adapter is read there, so a fake can't change
  `deep doctor`'s output on the base or the change. "Each moved family keeps its tests green" is by hand: the doctor
  suites (`packages/hub/test/doctor*.test.ts`, `tests/acceptance/993*`, `2019*`, `1296*`) on the change beside the
  merge base.
- Grok, pi and paseo sessions are not driven.
