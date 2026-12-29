# Blind redraft b of #19's `deep off` tests (#6483)

Drafted blind from issue #6483's body, the design sections it links (`node scripts/design-section.mjs --issue 6483`),
AGENTS.md, GLOSSARY.md and the product source at base `4cd2056e92`. The helpers are written here, after the shape of
`tests/acceptance/1018-redraft-ac1b/` (a suite about other criteria); nothing is imported from another suite.

| ID | Test | What it reads | Twin (line form) |
|---|---|---|---|
| `#6483.a897085d` | `off-watch-only.test.ts` | A Claude Code session's `git push origin main` through the real deep-hook: before `deep off` it must not be allowed (else BLOCKED); then the real `deep off` (the OS's confirmation stood in by `DEEP_HUB_TEST_CONFIRM`), and the next same call must be allowed, its reply ending within 1000 ms of `deep off`'s exit | `off-leaves-running-hub-on`: `packages/hub/src/server.ts` drops `this.off = stays;`, so `deep off` writes `gates.json` and says it is off while the running hub keeps gating |
| `#6483.44419f7e` | `off-floor-holds.test.ts` | After a confirmed `deep off`: a Claude Code `pkill -f vite`, a Claude Code Edit of `.deepbuild/done.yaml`, and a Codex Bash call appending `hooks = false` to `~/.codex/config.toml` must each be denied with `guard no-kill-by-name`, `guard no-deepbuild-spec-write` and `guard no-agent-config-write` in the reply; then the Claude Code stop must not be held (exit 0, no block, answered within 30 s) | `off-turns-floor-watch-only`: the hub's floor becomes `fail_closed === true && !this.off`, so `deep off` lets all three through; each failure message names the call |

Every test starts its own hub (`node packages/cli/dist/main.js hub run`) with `HOME` in a temporary folder holding the
shipped `crates/deep-hook/default-rules.json` as `~/.deepbuild/rules.json`. Hook calls go through a stand-in agent
process (`agent-process.mjs`) that runs `target/debug/deep-hook`, so `deep off`, run from the test itself, is outside
the agent's process tree.

Needs built: the workspace packages (`npm run build --workspaces`, for `packages/cli/dist/main.js`) and
`cargo build -p deep-hook`. Run alone, as `lane.json` says:

```sh
node scripts/throttle.mjs test --wait 30 -- npx vitest run tests/acceptance/19-redraft-6483b
```

Not proven here: a fresh hub holds no stop for a session with no approved checks whether or not `deep off` ran, so the
"next stop isn't held" half of `#6483.44419f7e` passes on both sides and its twin proves only the guard half.
