# #1649 acceptance: an agent installed after setup

Written blind for criteria 1 and 3 of #1649, from the issue's body (`gh issue view 1649`, its comments unread), the
design's sections it links (How it installs; States people see) and the Wrong programs paragraph, `AGENTS.md`,
`GLOSSARY.md`, and the base `efa050ea8d` (main) for its surfaces only: `packages/hub/src/setup.ts`,
`setup-steps.ts`, `doctor.ts` (`hookItems`, `doctorCommand`), `codex-settings.ts`, `paths.ts` (`onPath`,
`builtProgram`), `service.ts` (`startHub`), and `scripts/proof-runs.mjs` and `scripts/proof-change.mjs` for tags and
twins. No pull request, issue comment, other suite of #1649 or `packages/hub/test/agent-after-setup.test.ts` was read.

## Run

Node 24, the checkout built (`npm run build --workspaces`); setup builds deep-hook with cargo when `target/` has none.

```sh
npx vitest run --root tests/acceptance/1649-after-setup
```

Each test makes a temp folder `dh1649-*` with `HOME` in it and a `bin` that is the whole `PATH` beside `/usr/bin` and
`/bin`: stand-ins for `launchctl`, `systemctl`, `loginctl` and `claude`, a login shell whose profile adds nothing, and
a link to this Node. `deep setup` runs from `packages/cli/dist/main.js` with no `codex` there; it stops when no hub
answers, after writing Claude Code's entries, which the tests require. Then a fixture `codex` that prints a covered
version is put in that `bin`, dated a minute back as the moment it appeared, and `deep doctor --json` is read. No hub
starts, nothing is stopped, and the folder is removed after the file.

## Criteria to tests

| Tag | Test | Passes when | Wrong programs |
|---|---|---|---|
| `#1649.fde316a2` | `not-set-up.test.ts` | exactly one `codex.hooks` item with code `not_set_up`, level `fail`, its evidence naming the fixture binary's path, and the doctor exits 1 | `doctor-checks-only-set-up-codex`: the doctor looks at Codex only when Codex's `hooks.json` exists, so a Codex setup never touched reads nothing |
| `#1649.bc21a6ee` | `unwatched.test.ts` | with one session file from before the binary and two after, under `~/.codex/sessions/<y>/<m>/<d>/`, that item reads `2 Codex sessions ran unwatched` and names both later files, never the earlier | `sessions-before-binary`: counts the sessions from before the binary appeared instead; `sessions-top-folder-only`: reads only the top of `sessions/`, so Codex's dated folders count none |

The twins edit `packages/hub/src/doctor.ts`, which no test imports: the tests reach it through the built CLI.
