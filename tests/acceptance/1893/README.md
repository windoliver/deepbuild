# #1893 acceptance: deep-hook's tables against the facts

Written first and blind, at base commit `2ff88ef0f` (origin/main), from issue #1893's text, the owner's decision comment on it, the design and the base, before any implementation. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #1893: its text, Scope, the four acceptance criteria and Proof.
- The owner's decision comment on #1893: which side is right where deep-hook and the facts differ today (Grep's path, pi's grep, find and ls paths, paseo's `shell` command, the agents `claude-code` and `codex`, the callers `grok` and `cursor`), the `tools` and `agents` members the hub writes into rules.json, and the new `adapters/hooks.facts.json`.
- `docs/technical-design.md` through `node scripts/design-section.mjs --issue 1893` (Hook protocol; What each agent gives us), and Dogfooding. `AGENTS.md`.
- At the base, to find the surfaces: `crates/deep-hook/src/main.rs` (`CALLERS`, `call`, `check`, `leased_alone`, the spool), `crates/deep-hook/src/matcher.rs` (the `read:`, `write:` and `run:` spellings), `adapters/*.facts.json`, `packages/adapters/src/facts.ts` (`readFacts`), `packages/hub/src/guards.ts`, `hookmap.ts` and `paths.ts` (how the hub writes rules.json, reads the facts and finds deep-hook), and the suites 316, 1503, 2695, 1097 and 3925 for their conventions only. Nothing here imports from them.

Nothing else was read: no other branch, pull request, worktree, session notes or `reports/`.

## Run

```
npm ci && npm run build --workspaces
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/1893
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/1893
```

From the checkout's root, Node 24 and cargo on PATH. Each file builds deep-hook with `cargo build --locked -q -p deep-hook` into `target/debug`, so it says how it runs in `lane.json` (alone, binary). Every folder is under `/tmp/dh1893-*`, every process gets a home folder of its own there (no real `~/.deepbuild`, `~/.claude` or `~/.codex` is read or written), no child inherits this process's `DEEP_*`, `GROK_*`, `CURSOR_*`, `CLAUDE*`, `CODEX*`, `GIT_*` or billing variables, and each process is stopped by its own PID. The checkout's `adapters/` files are never written; the second test checks they are left as they were.

A checkout under a folder whose `.cargo/config.toml` patches a crate fails `--locked` before anything builds; that is the machine, and the test then fails BLOCKED. BASE-FAILURE.txt was run on a copy of the base checkout under `/tmp` for that reason.

## Tests and criteria

| Test | Criterion | What it runs and asserts |
|---|---|---|
| `difference.test.ts` | `#1893.079e5e51` | Lists what deep-hook knows, with a rules.json that lacks the `tools` and `agents` members: each tool name the facts or the recorded corpus name, with each candidate input, through `deep-hook check` (a `read:` and a `write:` entry on a path in the input, a `run:` entry on a command, a `write:` entry on a patch's added file); each hook agent through deep-hook's hook mode with a hub that takes the connection and never says hello (a late hub), on `cargo build`, read as rewritten into its `deep lease` form, denied with it, or neither; each candidate caller variable set on each agent's hook, read as the agent its spooled request names. Lists what the facts give, by the owner's mapping: `toolDetail.paths` (reading when the tool's kind is read or search), `toolDetail.command` for every tool of kind shell, `patch`, and `adapters/hooks.facts.json`'s agents and callers. Asserts both lists hold six inputs the comment says they agree on, then that the two lists are equal; the failure names every difference, on which side. |
| `facts-only.test.ts` | `#1893.ccda1246` | Copies what the hub runs from (`packages/`, `adapters/`, `packs/`, `contracts/`, the root `package.json`, deep-hook's `default-rules.json`) to `/tmp`, with `node_modules` linked so `@deepbuild/*` resolve into the copy and deep-hook at its `target/debug` linked to this checkout's build. In the copy only, `adapters/claude-code.facts.json` gains two tools: `Lookup1893` (kind read, path in `tool_input.target`) and `Stash1893` (kind write, path in `tool_input.dest`). Starts the real hub from the copy on a fresh home, installs a `read:` guard on one folder and a `write:` guard on another with `deep guard add`, checks a Read in the read-guarded folder is denied (else BLOCKED), then runs this checkout's deep-hook as Claude Code's PreToolUse hook on each new tool in and out of its guarded folder, with the hub up and again after it is stopped. Asserts the two calls into guarded folders are denied and the two outside allowed, both times, and that the checkout's own facts are unchanged. |

Each ID is the first eight hex digits of the SHA-256 of the criterion's text, trimmed with white space collapsed.

## Readings chosen

- **What deep-hook knows** is read with a rules.json that lacks the `tools` and `agents` members, so it is the tables compiled into deep-hook, the ones that drift. The Scope says deep-hook with such a file behaves as today; the comment says paseo's `shell` command is read, so the compiled table must hold it too, or this test names it. The test never reads Rust source: it asks the binary.
- **Which tools and inputs are probed.** deep-hook's tables can't be listed from outside, so the suite probes a universe: every tool name in any facts file's `toolKinds` or `patch`, and every `tool_name` in `adapters/corpus/`, leaving out `mcp__` tools (their paths are #1848's MCP facts); the inputs `file_path`, `path` and `notebook_path` and every path input the facts name; `command` and every command or patch input the facts name. A tool deep-hook knows that no facts file or recorded payload names is not seen.
- **Agents and callers.** The comment gives rules.json's `agents` shape and says the facts go in `adapters/hooks.facts.json`, not that file's own shape. The suite reads, anywhere in that file, an object member whose value has a string `late` as an agent (`{"late": "rewrite" | "deny"}`) and one with a string `runs` and an `env` list as a caller, each variable its own item: the shapes the comment gives the hub's member. With no such file every agent and caller deep-hook knows is a difference. The agents probed are `claude-code`, `codex`, `pi`, `paseo`, `cursor`, `grok`, `opencode`, each facts file's `agent`, and every name hooks.facts.json gives; the variables are `GROK_HOOK_EVENT`, `GROK_SESSION_ID`, `CURSOR_VERSION`, `CURSOR_PROJECT_DIR`, `CLAUDECODE` and every one hooks.facts.json gives.
- **A late hub** is a Unix socket at the home's `hub.sock` that accepts and never writes: the design's hub that doesn't acknowledge, which is where deep-hook rewrites or denies a heavy call on its own. It stands in for a hub only at that boundary.
- **A path's direction** is part of each tool item (reads or writes), by the comment's rule that a path tool reads when its kind is read or search.
- **"Added only to a facts file"** is a copy of the base with one facts file changed, the hub run from that copy and deep-hook built from this checkout unchanged, since packages read the facts from the checkout's own `adapters/` and the checkout's files must not be left changed. The guards are installed through `deep guard add`, with planted calls and twins on Claude Code's Read and Write, which deep-hook knows already; the hub is given `DEEP_HUB_TEST_CONFIRM` as #1097's suite gives it, so the install is confirmed without a Secure Enclave key. When the hub writes the members is left to the implementation: the test reads only that deep-hook denies after the hub has started and installed the guards.
- **A denial** is exit 2 or a `deny` decision on stdout, as #316's suite reads it; an allow is exit 0 with neither.

## Redraft

A first redraft, still blind, changed only `helpers.ts`, because the lint lane's wait ratchet (`node scripts/wait-ratchet.mjs`) named four of its fixed waits. A process this suite starts is now stopped by waiting for its exit event, not by polling. The hub's ready line and each child's close are waited on as events. The two timers left only bound those waits and carry a `// deadline:` reason. The tests' titles and assertions are unchanged, and the base was not run again: BASE-FAILURE.txt is the first draft's run.

## Files

- `helpers.ts`: temp folders and homes, processes by PID, the deep-hook build, `deep-hook check` probes, the late hub, hook payloads, the spool reader, the facts listing, the copy the hub runs from.
- `difference.test.ts`, `facts-only.test.ts`: the two criteria.
- `tsconfig.json`: the root options with `noEmit` and `allowImportingTsExtensions`.
- `lane.json`: the suite runs alone, since it builds and runs binaries and starts a hub.
- `BASE-FAILURE.txt`: the run at the base, failing at each test's assertion.
