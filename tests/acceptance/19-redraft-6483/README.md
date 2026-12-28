# Blind redraft of two of #19's `deep off` criteria (issue #6483)

Drafted blind from issue #6483, the design sections it links, `AGENTS.md`, `GLOSSARY.md` and the product source at
base `9790f17e535cea803461def8c986ea7a7558d89b` (main). No earlier test of these criteria was read.

| ID | Criterion | Test | Twin |
|---|---|---|---|
| `#6483.a897085d` | `deep off` makes the next hook reply watch-only within a second | `off.test.ts` | `off-not-in-hub`: the hub writes `gates.json` but its own `off` never changes, so replies keep blocking |
| `#6483.44419f7e` | after a confirmed `deep off` the stop isn't held, while the three fail-closed calls are still denied, naming the guard | `guards.test.ts` | `off-floor-watch-only`: `deep off` turns the fail-closed entries watch-only too |

## What each test drives and reads

Both start the real hub (`node packages/cli/dist/main.js hub run`) on a fresh HOME under `/tmp/dh6483-`, with the
shipped `crates/deep-hook/default-rules.json` as `rules.json`, `setup-finished.json` so `deep off` runs no setup, and
`DEEP_HUB_TEST_CONFIRM` naming a file that says `confirmed`, standing for the OS confirming you. Hooks go through
`target/debug/deep-hook` with Claude Code's and Codex's hook JSON on stdin. Each session opens with its SessionStart
hook, as a real session does, before any call is read. A guard counts as named in either form deep-hook and the hub
write: `(guard <name>)` from the hub, or `(guard <name>, which holds while the hub ...)` when the hub doesn't answer in time.

- `off.test.ts`: `deep guard add` installs a non-fail-closed block entry for `wrangler deploy`; a PreToolUse must be
  denied naming it (else BLOCKED). Then `deep off` must exit 0, and the next PreToolUse must be allowed, name no
  guard, and end within 1000 ms of `deep off` ending.
- `guards.test.ts`: `deep off` must exit 0. A Claude Code Stop whose last message would be held with DeepBuild on
  must not be blocked and must end well under the 20 s test hold. Then Claude Code's `pkill -f vite` and its Edit
  of `.deepbuild/done.yaml`, and Codex's `apply_patch` adding `hooks = false` to `.codex/config.toml`, must each be
  denied naming `no-kill-by-name`, `no-deepbuild-spec-write` and `no-agent-config-write`; the failure lists every
  call that got through.

## Run

Needs `packages/cli/dist` built (`npm run build --workspaces --if-present`) and `cargo build -p deep-hook`.

```sh
npx vitest run tests/acceptance/19-redraft-6483
```

## Open

- The stop's "held with DeepBuild on" is not read here; the test reads only that after `deep off` it isn't.
- Codex's write is an `apply_patch` to the project's `.codex/config.toml`; whether the guard reads Codex's
  `apply_patch` paths was not run before this draft.
