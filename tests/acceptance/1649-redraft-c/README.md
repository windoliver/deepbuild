# Blind redraft c of #1649's criterion 2

Written blind at base commit `47612f7266` (main), as redraft c of criterion 2 of issue #1649 (tag `#1649.d55f4ea7`):
"The row's button adds Codex's hook entries and MCP server, Claude Code's settings and `~/.claude.json` stay
byte-identical, and a second press changes nothing." The implementing agent does not edit these files (AGENTS.md,
Proof); a dispute goes to another blind redraft (design: Dogfooding).

## What was read

- **The issue**, #1649, its body only.
- **The design**, through `node scripts/design-section.mjs --issue 1649` (How it installs, States people see), and the
  "Wrong programs" paragraph of `docs/technical-design.md`. `AGENTS.md`.
- **The base**, for surfaces only: `packages/hub/src/{doctor-tasks,doctor,setup,setup-steps,codex-settings,
  claude-settings,service,paths}.ts`, `contracts/setup-steps.json`, `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`,
  the plantable rule), `scripts/proof-change.mjs` (`criterionId`, `testImports`); as models,
  `packages/hub/test/doctor-left.test.ts` and `packages/hub/test/agent-after-setup.test.ts`, and the shapes of
  `tests/acceptance/{100,1531,2380}`.

## What it runs

`press.test.ts`, one test. In a temp home, `deep setup` (the CLI's build, `packages/cli/dist/main.js`) runs with
Claude Code alone: a stand-in `claude` on PATH, no `codex`, no `~/.codex`. Then a stand-in `codex` lands on PATH and
`~/.codex` appears, and Claude Code's two files are rewritten in their own style (four-space settings with a key of
yours, a one-line `~/.claude.json`), as Claude Code and you write them. A `DoctorTasks` on a real record and asks
store raises the Needs-you row for `codex.hooks`; the test presses its button (`DoctorTasks.fix`, the trusted path)
and reads Codex's `hooks.json` and `config.toml` and the bytes of Claude Code's two files, then presses again and
compares all four files.

Nothing it starts is a real agent or service: PATH is the stand-ins' folder, a folder with a link to this Node,
`/usr/bin` and `/bin`; the login service is `DEEP_HUB_LAUNCHER`, a stand-in that refuses, so no hub starts;
`loginctl` is `DEEP_HUB_TEST_LOGINCTL`; the login shell is a stand-in that prints PATH; deep-hook is a stand-in under
`~/.deepbuild/versions/current/bin`, so setup builds nothing.

## Wrong programs

- The merge base, whose press runs all of setup again and writes Claude Code's files back as JSON it formats.
- `twins/press-rewrites-claude-files`: Codex's step also writes Claude Code's settings and `~/.claude.json` back
  through setup's own JSON writer, in `packages/hub/src/setup.ts`, which the test does not import.
