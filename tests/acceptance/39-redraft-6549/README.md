# Blind redraft of one #39 test

Redrafts `tests/acceptance/39-redraft/permission.test.ts` › "#39 a permission request a saved deny covers › the entry
`deep setup` writes into ~/.codex/hooks.json, run as Codex runs it, gets that same deny", because its world gave
`deep setup` no agent on PATH, so setup went on to fetch and run a real agent installer over the network and the
result hung on the machine and its load.

| ID | Criterion | File |
| --- | --- | --- |
| `#39.3c135e58` (AC13) | A permission request that a saved deny covers gets `behavior: deny` with its message and no other field, and Codex shows you no prompt for it; a reply carrying edited input or a rule for later is never sent | `setup-entry.test.ts` |

## Surface, expected value, wrong program

- **Surface.** The one PermissionRequest entry `deep setup` writes into `~/.codex/hooks.json`, run as Codex's hook
  engine runs a command: `sh -c <command>` with the request's payload on stdin, in a session of the repo whose deny you
  saved with `deep inbox answer`.
- **Expected value.** Exit 0 and stdout exactly
  `{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"deny","message":<some text>}}}`.
- **Wrong program.** `twins/entry-names-another-event`: setup's Codex entry for PermissionRequest runs deep-hook as
  `codex PreToolUse`. It keeps one entry naming deep-hook, so it should fail at the reply's shape. Its `find` line was
  matched against base `50841cc862`; the twin was not run, and nothing here was type-checked (this worktree has no
  installed TypeScript) or run (no GO asked for).

## How setup reaches the entry with no install and no network

The design (How it installs) has setup run its `install` row only when no shipped agent's program is on PATH or where
its installer puts it, and names `DEEP_HUB_TEST_INSTALLER` as the local script that stands in for the fetched one in
tests. `helpers.ts` puts a stand-in `codex` on the world's PATH, which prints a version the Codex facts cover and exits
0 for anything else, so the row never holds on any machine; and it points `DEEP_HUB_TEST_INSTALLER` at a script that
fails naming itself, so a setup that ran the row anyway fetches nothing. The rest of the world is
`tests/acceptance/39-redraft/helpers.ts`, imported and unchanged, and the saved deny is made as that suite makes it.

## What I read

Issue #39's body, the design's How it installs, `AGENTS.md`, `tests/acceptance/39-redraft/` and `39-redraft-1223/`,
and at base `50841cc862`: `contracts/setup-steps.json`, `adapters/install.json`, `packages/hub/src/setup.ts`,
`setup-steps.ts`, `codex-settings.ts` and `crates/deep-hook/src/main.rs`'s argument reading.
`node scripts/design-section.mjs --issue 39` printed BLOCKED (#39 isn't among the open issues it reads), so I read the
linked section from `docs/technical-design.md` directly.

## Waits before a prompt

A hook's events reach the record after its connection closes, so a PermissionRequest sent right after its SessionStart
can reach the hub before the session's start, and so before its repo, is known. Three of four kit runs stopped in
`beforeAll` this way. The world now waits for your saved decision in the record after your answer, and for each
session's start before it sends that session's PermissionRequest. This change was not run either.
