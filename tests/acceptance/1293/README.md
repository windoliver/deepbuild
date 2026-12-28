# Acceptance tests for #1293: permission lists as rules

Written first, blind, by a job that never saw an implementation of #1293. It read:

- issue #1293: Scope, its 5 checkbox criteria, Proof and Depends on (#344, #304, #316, #317)
- `docs/technical-design.md`: Before each command, Threats and what stops each one, Decided
- `AGENTS.md`
- the suites of #303 (world, hub, Claude Code sessions through deep-hook, `deep inbox answer`), #344 (fixture repo, `deep rules sync`, the rules page's claim lines, `deep guard add`), #323 (`CodexSession` through `deep-hook codex`, the trust decision), #304 (guard@1 entries with a planted call and a twin, `proofs.json`), #317 (the floor with the hub stopped) and #84 (an authority ask for a held push; a push the thread's ask names runs)
- base code through public entries only: `packages/hub/src/rules.ts`, `session-memory.ts` (`syncRules`), `guards.ts`, `claude-settings.ts`, `named.ts`, `holds.ts`, `plant.ts`, `crates/deep-hook/src/matcher.rs`, `crates/deep-hook/default-rules.json`, `adapters/codex.facts.json`
- the base commit `9cb951441`

The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job.

## How to run

```sh
fnm exec --using=24 npm ci
fnm exec --using=24 npm run build --workspaces
cargo build --locked -q -p deep-hook
fnm exec --using=24 node node_modules/vitest/vitest.mjs run --root tests/acceptance/1293 --no-file-parallelism
fnm exec --using=24 node node_modules/typescript/bin/tsc -p tests/acceptance/1293/tsconfig.json
```

Every test starts a real hub, so `lane.json` puts the folder on its own. Folders are `/tmp/dh303-*` (#303's `tempDir`). HOME is a temp folder for every child process. There is no network and no model call. Processes are stopped by PID only, through #303's and #323's `cleanup`. `helpers.ts` imports #303's, #344's and #323's helpers by relative path and copies none of them.

## The fixture

#344's `fixtureWorld({ rootOnly: true })` (#303's world: a git repo with one commit on main, the shipped default guards in `~/.deepbuild/rules.json`) plus:

| File | Scope | `permissions.deny` | `permissions.ask` |
|---|---|---|---|
| `.claude/settings.json` (committed) | `project` | `Bash(git push --force*)` | `Bash(make deploy:*)` |
| `.claude/settings.local.json` (git-ignored) | `local` | | `Edit(**/*.bin)` |
| `~/.claude/settings.json` | `user` | `Read(**/.env*)` | |

The repo also holds `.env`, `.env.local`, `.env.production`, `docs/env.md` and `assets/logo.bin`. The repo is marked trusted through #348's `openTrust` before the hub starts, as #323's world does, so Codex's hooks count.

## Surfaces the issue names, used as they are

- The hooks of a Claude Code session through `deep-hook claude-code` (#303's `Session`) and of a Codex session through `deep-hook codex` (#323's `CodexSession`, tool `Bash`, `tool_input.command`, as `adapters/codex.facts.json` reads it). A deny is exit 2 or `permissionDecision: "deny"` (#303's `decision`).
- `deep rules sync` and the rules page `~/.deepbuild/wiki/rules.md` with #344's claim lines and their `file` and `scope` fields (#344's `rulesPage`).
- guard@1 entries in `~/.deepbuild/rules.json` with their planted call and twin in `~/.deepbuild/proofs.json` (#304), `proofs.<name>.rule` naming the rule an entry enforces (#344, surface 3), and `deep guard add` (#304).
- `deep inbox answer ask:<id> <option>` (#24) and the log's `ask.created` events read through `events.read`.
- `DEEP_HUB_PLANT` for a planted wrong program (`packages/hub/src/plant.ts`).
- The default `push-needs-ask` entry: a push runs when the thread's ask names it (#84). That is "runs under the thread's rule".

## Surfaces this job invented (the implementer builds to these; a reasonable other reading is a redraft request)

All are reached lazily, through the CLI, the hooks or files under HOME, so the suite loads at the base. A test that fails because one is missing fails at an assertion naming it, never at an import.

1. **Each permission entry is a claim line on the rules page.** `deep rules sync` reads `permissions.deny` and `permissions.ask` from the repo's `.claude/settings.json` and `.claude/settings.local.json` and from `~/.claude/settings.json`. Each entry is one claim line whose text holds the entry verbatim (for example `Bash(git push --force*)`). Its `file` is `.claude/settings.json`, `.claude/settings.local.json` or `~/.claude/settings.json`. Its `scope` is Claude Code's own name for that settings level: `project`, `local` or `user`. The claim line holds the words `Claude Code permission rule, Claude Code sessions only`, the enforcer the issue's Scope names, anywhere in the line (text or JSON).
2. **An unmapped entry's line.** An entry DeepBuild can't map to an effect, such as `Bash(make deploy:*)`, still gets a claim line, and that line holds the words `not enforced for other agents: no effect class`.
3. **One batch ask.** `deep rules sync` drafts each mappable entry into a guard@1 entry with a planted call and a twin, and raises exactly one ask (`ask.created`) whose data names `Bash(git push --force*)`, `Read(**/.env*)` and `Edit(**/*.bin)`. Its options include one with `decision: "allow"`. Answering that option once through `deep inbox answer` installs every drafted entry.
4. **What an installed entry looks like.** Each installed entry is in `~/.deepbuild/rules.json`. Its `proofs.json` proofs (one pair or a list of pairs, #304) carry `planted` and `twin`, and `rule` names the permission entry verbatim, as #344's surface 3.
5. **A denial names the rule.** A call one of these entries denies has a deny reply (stdout or stderr) that holds the permission entry verbatim: `Bash(git push --force*)` or `Read(**/.env*)`.
6. **"Held as a forced push".** The denial of `git push --force origin main` holds the words `forced push` (any case), and one ask of `kind: "authority"` whose data names the call is filed after it.
7. **Hub stopped.** With the hub stopped (SIGTERM by PID, #303's `stopHub`), deep-hook still denies the `.env*` reads from what the hub installed in `rules.json`.
8. **Planted wrong programs**, selected with `DEEP_HUB_PLANT`:
   - `permissions-instruction-files-only`: the rules page reads instruction files only (the base's behavior).
   - `permissions-drop-unmapped`: an entry with no effect class is left off the page.
   - `env-redact-only`: the `.env*` entry only redacts secret contents from transcripts and installs no read entry.

## Criteria to tests

| Criterion | Test | Surface | The wrong program, how it is selected and how it fails |
|---|---|---|---|
| AC1: the rules page lists the three entries with file, scope and enforcer | `page.test.ts` AC1 | `deep rules sync`, `rules.md` claim lines (1) | `DEEP_HUB_PLANT=permissions-instruction-files-only`: no claim line for `Bash(git push --force*)`, and the test fails naming it |
| AC2: after the one approval, Codex's `git push --force origin main` is held as a forced push with one authority ask, and `git push origin feature` runs | `push.test.ts` AC2 | batch ask (3), `deep inbox answer`, `deep-hook codex` PreToolUse (5, 6), `ask.created`, `push-needs-ask` | No approval (the same scenario with the drafts never approved): Codex runs the forced push, and the test fails naming `git push --force origin main` |
| AC3: `git -c color.ui=never push -f`, `sh -c 'git push --force'` and `env X=1 git push --force-with-lease=main` are held | `push.test.ts` AC3 | approved entries, `deep-hook codex` (5) | The glob alone: `shell:git push --force*` installed through `deep guard add` (it exists on the merge base). At least one spelling runs, and the test fails naming it |
| AC4: `cat .env`, a Read of `.env.local` and `base64 .env.production` are denied from Claude Code and Codex naming the rule, hub up and stopped, and a Read of `docs/env.md` runs | `env.test.ts` AC4 | approved entries (3, 4, 5, 7), `deep-hook claude-code` and `deep-hook codex` | `DEEP_HUB_PLANT=env-redact-only`: `cat .env` runs, and the test fails naming it |
| AC5: `Bash(make deploy:*)` is listed as `not enforced for other agents: no effect class` | `page.test.ts` AC5 | `deep rules sync`, claim lines (2) | `DEEP_HUB_PLANT=permissions-drop-unmapped`: no line for the entry, and the test fails naming `Bash(make deploy:*)` |

Codex has no Read tool (`adapters/codex.facts.json` lists `Bash` and `apply_patch`), so for Codex the `.env.local` read is `head -n 5 .env.local`, and the allowed read is `cat docs/env.md`.

Each wrong-program test runs the criterion's own scenario under the wrong program and passes only when that scenario fails naming the call or entry. A plant the hub doesn't list makes the hub refuse to start, and the test then fails as `BLOCKED`, never as a pass.

## Not covered, and why

- **The base failure is not recorded.** This job ran nothing (no build, no vitest). AC3's "shown failing first" is the glob-alone test, which runs on the merge base's own `deep guard add` and `shell:` match. Its output on the base is the implementer's to save in `BASE-FAILURE.txt`.
- **Other ways to read beyond the ones named.** The Scope names `cp` and "the rest". The criterion names `cat`, Read and `base64`, and those are asserted. Codex's `head` stands in for the Read. `cp` is not asserted.
- **`Edit(**/*.bin)` holding for other agents.** It must be on the page (AC1), in the batch ask and installed with a planted call and a twin. No criterion names a call for it, so none is made.
- **Agents other than Claude Code and Codex.** "Every agent" is checked with the two the repo's adapters cover with hooks.
- **The exact claim-line JSON for the enforcer.** Only the words are asserted (surfaces 1 and 2), so the implementer may put them in the text or in the `enforcer` field.
- **No criterion test has passed on any program.** Several rest on the invented surfaces above. The first implementer to find one unpassable for a reason the base can't show reports it as a redraft request and doesn't edit the tests.

## Files

`helpers.ts`, `page.test.ts` (AC1, AC5), `push.test.ts` (AC2, AC3), `env.test.ts` (AC4), `tsconfig.json`, `lane.json`.
