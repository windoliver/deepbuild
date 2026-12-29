# Acceptance tests for #1649, criterion 2: the Codex row's button

Written first and blind, at base commit `47612f7266` (main), from issue #1649's body, the design sections
`node scripts/design-section.mjs --issue 1649` prints (How it installs, States people see) and the base, before any
implementation. Criteria 1 and 3 are proven elsewhere; this suite covers criterion 2 only. The implementing agent does
not edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- **The issue**, #1649, its body only.
- **The design**, as above, and `AGENTS.md`.
- **The base**, for surfaces only: `packages/hub/src/{doctor-tasks,doctor,setup,codex-settings,claude-settings,plant,
  paths,service}.ts`; `packages/hub/test/doctor-left.test.ts` (a `DoctorTasks` on a real record and asks store);
  `tests/acceptance/1531/` (README, lane.json, tsconfig.json); `scripts/proof-change.mjs` (`criterionId`);
  `scripts/lanes.mjs`, `scripts/lanes-lists.mjs` and `vitest.config.ts` (how the suite is picked up).

No branch, worktree, pull request or session working on #1649 was read.

## Criterion to tests

| Criterion | ID | Test | Wrong program, and what its failure names |
| --- | --- | --- | --- |
| The row's button adds Codex's hook entries and MCP server, Claude Code's settings and `~/.claude.json` stay byte-identical, and a second press changes nothing | `#1649.d55f4ea7` | `codex-fix.test.ts`, the first test | the base, whose press runs all of `deep setup` |
| the same, planted | `#1649.d55f4ea7` | `codex-fix.test.ts`, the planted twin | `codex-fix-rewrites-claude`: the file, `~/.claude/settings.json` |

## The world

A temp folder `/tmp/deep1649-*` with `h` as HOME and `bin` first on PATH, then this Node's folder, `/usr/bin` and
`/bin`. `~` is set up as by setup with Claude Code alone: `~/.deepbuild/claude-hooks.json` (setup's record), Claude
Code's `~/.claude/settings.json` (a model, permissions and a hook of your own beside DeepBuild's entries, tab-indented
with no final newline, so any rewrite shows) and `~/.claude.json` (an MCP server of your own beside DeepBuild's), and an
installed version's `~/.deepbuild/versions/current/bin/{deep-hook,deep}` stand-ins, so no step builds deep-hook. Then
Codex appears: a fixture `bin/codex` (`--version` prints `codex-cli 0.160.0`, a version its facts cover) and
`~/.codex/config.toml` with a setting of your own. `DEEP_HUB_LAUNCHER` is a stand-in that starts nothing,
`DEEP_HUB_TEST_LOGINCTL` one that fails, and `DEEP_HUB_TEST_CONFIRM` and `DEEP_HUB_TEST_KEYCHAIN` name absent files.
Nothing touches the real home.

## Surfaces

- `DoctorTasks` (`packages/hub/src/doctor-tasks.ts`) on a real record (`openRecord`) and asks store (`openAsks`), its
  port as `packages/hub/test/doctor-left.test.ts` builds it, with `plant` set and `fixed` collecting each fix's data.
- `tick()` after `stopInputsMayHaveChanged()` raises the row: the open unblock task whose `ask.created` has
  `proves: "doctor codex.hooks"`.
- The button is `fix(handle)`, the trusted path's `doctor.fix`. The second press is the same call on the same handle; a
  refusal counts as a press, and it must change nothing either way.
- Codex's hook entries: `~/.codex/hooks.json` holds, for `PreToolUse` and `Stop`, a command running deep-hook with
  `codex`. Its MCP server: one `[mcp_servers.<name>]` table in `~/.codex/config.toml` whose `command` names deep-hook.
- Byte-identical: SHA-256 of `~/.claude/settings.json` and `~/.claude.json` before and after the press. A second press
  changes no file under `~/.claude`, `~/.claude.json` or `~/.codex`, and any fix it records lists no changed file.
- **The plant**, `codex-fix-rewrites-claude`, selected both through the port's `plant` and `DEEP_HUB_PLANT`, so it
  reaches setup's process too: a press that rewrites Claude Code's settings file. The implementer lists it in
  `packages/hub/src/plant.ts`.

## How to run

The workspaces built (`npm ci --ignore-scripts && npm run build --workspaces`), then:

```sh
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/1649/
node node_modules/typescript/bin/tsc -p tests/acceptance/1649/tsconfig.json
```

Not run when written: the machine's rules leave runs to a run kit someone else drives.
