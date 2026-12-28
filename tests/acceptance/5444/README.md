# Acceptance tests for #5444: `deep help <topic>`

Written blind, by a job that read only the issue, the design sections it links and the base commit; it never saw the
implementing work. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job (design: Dogfooding).

Base: `b1666359ca139054008ad905c9dd4888bb34d039` (main, 2026-12-11). The issue has three checkbox criteria, AC1 to AC3 in
the body's order. Each test's name carries its criterion's ID (`#5444.` and the first 8 hex digits of SHA-256 of the
criterion's text, white space collapsed, as `scripts/proof-change.mjs` reads it; checked against the issue's body):

| AC | ID | File | Tests | At the base |
|---|---|---|---|---|
| AC1 | `#5444.f74ba2f7` | `help-topic.test.ts` | `deep help inbox` against `deep inbox --help`; the same for `status` | fails: `deep help <command>` prints the global help, not the command's usage |
| AC2 | `#5444.9ad83b80` | `help-typo.test.ts` | `deep help sttaus` | fails: exits 0 and prints the global help, which names `deep status` many times |
| AC3 | `#5444.728bd7bc` | `help-setup.test.ts` | `deep help setup` and `deep setup --help` create nothing and exit 0 | passes: existing behaviour kept; the planted twin below fails it |

## The plant

AC3's tests pass at the base, so `twins.json` names one planted wrong program for `#5444.728bd7bc`:
`twins/help-runs-setup/lines.json` rewrites the CLI's dispatch (`if (help) {` and the `printHelp();` after it in
`packages/cli/src/main.ts`) so that a help request whose arguments hold `setup` runs `deep setup` instead. On it both
`help-setup` tests fail at their assertions: setup writes under `~/.deepbuild` and calls the refusing installer stand-in,
so the home is not empty, a stand-in was called, and the exit is not 0.

AC3's other parts are already held and not repeated here: bare `deep help` and `deep -h` printing what `deep --help`
prints is `tests/acceptance/1359/help-words.test.ts` (`#1359.16cd308c`); help acting on nothing for every listed command
is `tests/acceptance/1359/help-acts-nothing.test.ts` (`#1359.f0bb482f`); `deep find help` searching for the word is
`tests/acceptance/1812/find-help.test.ts` (`#1812.f6999471`).

## Readings

- "The same command-specific usage": byte-identical stdout and stderr in two fresh homes, exit 0 for both, the
  `--help` output names `deep <command>` and carries none of the global help's group headings (`Start here:`,
  `Your work:`, `For developers:`) or its `Usage: deep [--help | --version]` line.
- "Suggests `deep status` once": the phrase `deep status` appears exactly once across stdout and stderr together.
- "Omits the global command list": no group heading and no global usage line in either stream.
- "Performs no setup": the home holds no path after the run and no stand-in (service managers, the login service,
  the installer, `curl`, `wget`, `cargo`, `claude`, `codex`) was called.

## Run them

```sh
npm ci
npm run build --workspaces
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5444
node node_modules/typescript/bin/tsc -p tests/acceptance/5444/tsconfig.json
```

The suite starts no hub and spawns only short CLI runs, so it needs no `lane.json`: a lane file puts a folder on the
alone list, which this one has no binary, timing or shared reason for. A missing build reads BLOCKED, never a pass.

## The world

Each run gets its own throwaway folder under `/tmp/dh5444-*`, removed at the end: `<tmp>/h` is HOME (empty, no hub),
`<tmp>/w` the working folder, `<tmp>/bin` first on PATH with refusing stand-ins that log each call to
`<tmp>/bin/calls.log` and exit 1. `DEEP_HUB_LAUNCHER` names the refusing launcher, `DEEP_HUB_TEST_INSTALLER` the refusing
installer and `DEEP_HUB_TEST_CONFIRM` a stub answering `cancelled`. No `DEEP_*`, `XDG_*`, `CLAUDE*`, `CODEX*`, `GIT_*`,
`MCP_*`, `NODE_OPTIONS` or billing variable reaches a child. Paths found in the home are recorded as `~/...`. A run past
its timeout is killed by its own process group.
