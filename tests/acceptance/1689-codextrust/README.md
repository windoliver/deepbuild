# Acceptance tests for #1689: Codex's trust read at a Codex session's start (judged must-keep)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces)) and base commit `a2a36574c`, by a job that never saw an
implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job (design: Dogfooding).

This folder covers one family of the issue's several: the `tests/agent-name-branches.json` entry
`packages/hub/src/core.ts meta.agent === 'codex'` at `core.ts` ~2218 (`startReply`), one of that key's three. It holds
no test: the branch is judged must-keep, for AC3's list, with the reason below. The pull request says `Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/` holds the lint's) | - |
| AC2 | `#1689.a9974a50` | none: the branch doesn't move, so no family's behavior moves to a fake | - |
| AC3 | `#1689.4556b56f` | none; this branch and its reason are below, for the allowlist | open |

## What was read

`AGENTS.md`; the issue's body; `tests/agent-name-branches.json`; the design sections `node scripts/design-section.mjs
--issue 1689` prints (in Five ways in: a flag counts only once "our hook is trusted wherever the agent asks for trust");
at the base, `core.ts` (`startReply`, `readCodexTrust`, the `SessionFlags` wiring that hands it on),
`session-flags.ts` (`reach`, `reachFiles`), `codex-settings.ts` (`saveTrust`, `hookList`, `readTrust`,
`trustProblems`, `recordedHome`, `installedCodex`, `codexTrusted`, `codexRelations`, `toolTimeoutS`), `doctor.ts`
(the `codex.hooks_trust` item), `hub-readings.ts` (`health`'s `codex` block), `stop-judging.ts` (its `codexTrusted`
read), `claude-settings.ts`; `packages/adapters/src/types.ts` (`AdapterCaps`, `AdapterParts`); the shipped facts
files (`adapters/*.facts.json`: Codex's `daemon` and `start` entries, Claude Code's `trust`, `ruleLoad`'s untrusted
stop); `tests/acceptance/1689-singles/README.md` for the house shape and its must-keep judgement of
`mcp-operations.ts`'s `askWait`.

## What the base does

On a verified SessionStart of a session whose agent is named `codex`, `startReply` calls, without awaiting it,
`readCodexTrust(meta.cwd)`. That looks for a program named `codex` on the hub's `PATH` and on the login `PATH` setup
recorded, and, if one is there, `saveTrust` spawns it as `codex app-server` in the session's folder with `CODEX_HOME`
set to the Codex home setup recorded (`recordedHome`), speaks Codex's app-server JSON-RPC (`initialize`,
`initialized`, `hooks/list` for that folder) and writes the entries whose command matches `deep-hook codex` into one
file, `<root>/codex-trust.json`. A list it can't get in 10 s changes nothing. That file is read only as Codex's:
`trustProblems` (each of setup's recorded Codex entries untrusted, disabled or missing from the list), which surfaces in
`deep doctor` as the `codex.hooks_trust` item (warn `hooks_untrusted`, or ok) and in the hub's health as the `codex`
block's `readings` ("Codex's hook list reports …") and `trust`. The same read also runs, keyed by installation and not
by any session, from `session-flags.ts`'s `reach` once setup has installed Codex's entries (`installedCodex`), with your
home as the folder.

Every other shipped agent (Claude Code, pi, paseo, Cursor, Grok) gets no trust read at its start: nothing is spawned,
nothing written, and no doctor item or health reading about hook trust exists for it.

## The shapes chosen (the implementer builds exactly this)

**None: the branch stays keyed by name, on the allowlist, with this reason.** No cap, fact or part moves, and the
`packages/hub/src/core.ts meta.agent === 'codex'` count stays 3 for this family (other families may still lower it).

## Branch judged must-keep (AC3), with its reason

- **`core.ts` `meta.agent === 'codex'`** (`startReply`: `readCodexTrust(meta.cwd)`): what it reads is Codex's own
  installation, not anything the session's adapter declares. It runs Codex's program by its name on the `PATH`, speaks
  a protocol only Codex's app-server speaks, under the Codex home `codex-settings.ts`'s setup record names, and keeps
  only the entries `codex-settings.ts` itself installs (`deep-hook codex …`), in the one file only Codex's doctor item
  and health block read. It is a part of the hub's per-agent settings module for Codex, as `mcp-operations.ts`'s
  `askWait` is (judged must-keep by `1689-singles/` for the same reason: it reads the agent's settings files the hub's
  per-agent settings modules write). A fake given Codex's facts and parts has no installed entries, no program and no
  setup record of its own; reading Codex's trust at its start would record Codex's state under a session that isn't
  Codex's, so "the same behavior through the real hub" for a fake is either that wrong reading or nothing, and neither
  is worth a test. No existing cap or fact says it either: `AdapterCaps` has none for hook trust; Codex's `daemon`
  fact names its app-server only for the Agents page's restart ask; Claude Code's `trust` fact is folder trust for
  driven starts, not hook trust; `ruleLoad`'s `untrusted` stop is about project files. A new fact (say, a hook-list
  command and its reply's shape) would still need Codex's JSON-RPC exchange, Codex's home and Codex's file of entries in
  the hub, so it would be the same name test under another key. It moves only if the settings-install family turns
  each per-agent settings module into a part its adapter exposes (a `trust(cwd)` reading beside the install), at which
  point the call is the part's, keyed by the adapter's parts, not its name; that is that family's change, not this one.

## The world

None: no test runs, so this folder has no helpers, fixtures or `lane.json`.

## Expected base result

Nothing to run. The base already has the behavior this judgement keeps.

## Gaps

- The judgement is untested by construction: AC3's list carries it, and the lint's allowlist (`tests/acceptance/1689/`)
  holds the entry. Codex's trust read itself stays proven by the suites that already cover `codex.hooks_trust` and
  `saveTrust` (`packages/hub/test/codex-hub.test.ts`, `codex-files.test.ts`, `tests/acceptance/2648/`), not run here.
- If a reviewer rules that the branch must move (for instance, to a part on `AdapterParts`), this folder needs a blind
  redraft with a fake carrying Codex's parts and a stub `codex` on the hub's `PATH` answering `hooks/list`, read back
  through `deep doctor`'s `codex.hooks_trust` item or the health `codex.trust`; that fake's base failure would be the
  absent read (its session's agent isn't `codex`).
