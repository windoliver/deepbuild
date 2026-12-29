# Blind redraft b of #1649's criterion 2: the Codex row's Fix

Written blind at base `47612f7266` (main) as redraft b of one criterion of issue #1649 ("an agent installed after
setup"). The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of
this job (design: Dogfooding).

The criterion, `#1649.d55f4ea7`, as `scripts/proof-change.mjs` `criterionId` computes it:

> The row's button adds Codex's hook entries and MCP server, Claude Code's settings and `~/.claude.json` stay
> byte-identical, and a second press changes nothing.

## What was read

- **The issue**, #1649, its body only.
- **The design**, `node scripts/design-section.mjs --issue 1649` (How it installs, States people see) and, in
  `docs/technical-design.md`, Dogfooding's "Wrong programs" paragraph. `AGENTS.md`.
- **The base**, for surfaces only: `packages/hub/src/{doctor-tasks,doctor,setup,setup-steps,codex-settings,
  claude-settings,hub-control,service,paths}.ts`, `contracts/setup-steps.json`, `packages/cli/src/main.ts`'s `setup`
  branch, `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`, `plantable`).
- **Models**: `packages/hub/test/doctor-left.test.ts` (a DoctorTasks on a real record and asks store),
  `packages/hub/test/agent-after-setup.test.ts`, `tests/acceptance/1531` (tsconfig, lane), `tests/acceptance/4291`
  (twins kept as lines).

No branch, worktree, pull request, issue comment or session working on #1649 was read.

## What runs

`fix.test.ts`, one test. In a temp HOME, `deep setup` runs from `packages/cli/dist` with Claude Code alone: a
stand-in `claude` on the PATH, no `codex`, no `~/.codex`. Then a stand-in `codex` goes on the PATH and `~/.codex` is
made. A DoctorTasks on a real record and asks store raises the Needs-you row for `codex.hooks`, and the test presses
its button, `DoctorTasks.fix(handle)`, the hub's `doctor.fix` on the trusted path, twice.

Nothing it spawns can start a real agent, hub or login service: the PATH is a stand-in folder (`node`, `claude`,
`codex`) and a folder of links to `/usr/bin` and `/bin` without any program named `claude`, `codex`, `pi` or `paseo`;
`~/.deepbuild/versions/current/bin` holds stand-in `deep-hook` and `deep`, so setup builds nothing; the login service
is `DEEP_HUB_LAUNCHER`, a stand-in that refuses, and `DEEP_HUB_TEST_LOGINCTL` another; the login shell is a stand-in
that runs the command without reading a profile; `DEEP_DOCTOR_CANVAS_TARGET` points at an empty folder.

The second press is the row's button pressed again: on the row the doctor shows then, or on the same row when the
first press closed it, whether the hub runs it or refuses it.

## Wrong program

`twins.json` names one planted twin for `#1649.d55f4ea7`. `twins/codex-fix-rewrites-claude-json/lines.json` changes
setup's Codex step in `packages/hub/src/setup.ts`, which the test does not import, so the press also writes a key into
`~/.claude.json`. The test fails at its `~/.claude.json` assertion there.

Not run here: this machine runs builds and tests only through a run kit someone else drives.
