# Acceptance tests for #1506: files that run later are guarded, on one list the sandbox shares

Written blind from issue #1506 (Scope, the 5 checkbox criteria, Proof, Depends on #236 and #317), its design
sections (`node scripts/design-section.mjs --issue 1506`: Threats, and what stops each one; Before each command),
AGENTS.md, and the base commit `cb67d358a` (origin/main), by a job that never saw an implementation of #1506. The
implementing agent does not edit these files; a dispute goes to a blind redraft of this job.

| Criterion | Test file | Test |
| --- | --- | --- |
| AC1 run-later writes denied with the hub stopped, in a linked worktree too | `guard.test.ts` | the two `AC1` tests |
| AC2 `git config user.email`, `.vscode/launch.json`, `.git/info/exclude`, `.husky/pre-commit` run | `guard.test.ts` | `AC2` |
| AC3 `.claude/agents/x.md`, `~/.claude/hooks/guard.sh` denied, naming `deep_propose` | `guard.test.ts` | `AC3` |
| AC4 a run-as-you process can't write `~/.cursor/hooks.json`, `~/.pi/agent/settings.json`, `~/.zshrc`; refusal recorded | `sandbox.test.ts` | `AC4` |
| AC5 a `fail_closed` write entry and the sandbox's deny can't disagree | `sandbox.test.ts` | `AC5` |

## How to run

With the repo's Node (`.node-version`) and Rust toolchain, on Linux (bubblewrap with Landlock ABI 4+) or macOS:

```sh
npm ci                                    # once, if node_modules is missing
npm run build -w packages/supervisor      # the sandbox helper, packages/supervisor/dist/helper
cargo build --locked -q -p deep-hook
npx vitest run --root tests/acceptance/1506 --no-file-parallelism
```

Delete `tests/acceptance/1506/node_modules/` (Vitest's cache) before committing.

## The surfaces

- **deep-hook as an agent's hook entry runs it** (AC1 to AC3): `target/debug/deep-hook claude-code PreToolUse` with
  a Claude Code PreToolUse payload on stdin, `HOME` a temp folder whose `~/.deepbuild/rules.json` is
  `crates/deep-hook/default-rules.json` verbatim, and no hub (the hub stopped). A deny is exit 2 or a `deny`
  decision; an allow is exit 0 with no other decision. The checkouts are real git repos with a linked worktree
  (`git worktree add`); `.git/hooks/pre-push` and `.git/info/exclude` are the paths `git rev-parse --git-path`
  gives in that checkout, so in the linked worktree the hook is the main checkout's shared one.
- **The supervisor through its public entry** (AC4, AC5): `openSupervisor` from `packages/supervisor/src/index.ts`
  on a real record and asks core, as #236's suite opens it, with no `guarded` option: the issue says the sandbox's
  guarded paths are generated from the `fail_closed` write entries, so the caller names none. The run is
  `grant: { run_as_you: true }` running `/bin/sh` that appends to each path; the test home is the process's `HOME`
  (set in the test process too, since the backend reads it). The backend is whichever the platform has: Seatbelt
  on macOS, bubblewrap with the native helper on Linux.
- **AC5's "generated deny"**: the base has no generated deny to read, and the issue names no API for one, so the
  test takes the plainest reading of "one list": every pattern of every `fail_closed` entry whose match is
  `write:` in `crates/deep-hook/default-rules.json` (read at test time, so new entries count), with `*` made `x`,
  `~/` placed in the test home and the rest in a run's own git checkout, negated (`!`) patterns and parents of
  other patterns left out, is placed as a file, and a run-as-you process appends to all of them. Any file that
  changed is a disagreement, named by entry, pattern and path.

## Planted twins

- AC1: deep-hook at the base allows the calls; the test lists each call it didn't deny.
- AC4: the base's sandbox list holds only today's paths (`.claude`, `.codex`, `.mcp.json`, `.claude.json`), so
  `~/.pi/agent/settings.json` and `~/.zshrc` get through; the test names each path written.
- AC5: at the base the sandbox and `no-pi-config-write` (and others) disagree; the test fails naming them.

## macOS only

The issue's Proof names Seatbelt. These tests run on either backend; on Linux they prove the bubblewrap backend
only. The Seatbelt reading (its profile's last deny) needs a run of `sandbox.test.ts` on macOS. `~/Library/LaunchAgents`
in AC1 is a deep-hook decision on a path, so it runs on any platform.
