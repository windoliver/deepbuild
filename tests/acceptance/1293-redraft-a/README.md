# Acceptance tests for #1293 AC2 and AC3: permission lists as rules, held for a Codex session

Written blind, by a job that saw only issue #1293's body, the design sections it links (`node scripts/design-section.mjs --issue 1293`: Before each command, Threats and what stops each one, Decided), `AGENTS.md`, `GLOSSARY.md` and the base commit `9cb951441`. It read these suites for their surfaces: #84 (`reach`: the Codex session through the real deep-hook, the world, the hub, asks and `deep inbox answer`; `guard`: denials, authority asks, approve), #344 (`deep rules sync`, `deep guard add`), #303 and #323. Base code read through public entries only: `packages/hub/src/{rules.ts,guards.ts,named.ts,holds.ts,plant.ts,session-memory.ts}`, `crates/deep-hook/src/matcher.rs` (the `shell:` glob form), `crates/deep-hook/default-rules.json` (`push-needs-ask`) and `adapters/codex.facts.json`.

## How to run

```sh
sh scripts/lease npm ci --offline --ignore-scripts
sh scripts/lease npm run build --workspaces
RUSTC_WRAPPER=sccache CARGO_INCREMENTAL=0 sh scripts/lease cargo build --locked -q -p deep-hook
node node_modules/vitest/vitest.mjs run --root tests/acceptance/1293-redraft-a --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1293-redraft-a/tsconfig.json
```

Every test starts a real hub, so `lane.json` runs the folder alone. Folders are `/tmp/dh84r-*` (#84 reach's `tempDir`), HOME is a temp folder for every child, no network and no model call, and processes are stopped by PID only (#84 reach's `cleanup`). Nothing is copied from #84; `helpers.ts` imports it by relative path.

## The fixture (the issue's)

- the repo's `.claude/settings.json`, committed: `permissions.deny` `Bash(git push --force*)`, `permissions.ask` `Bash(make deploy:*)`
- the repo's `.claude/settings.local.json`, git-ignored: `permissions.ask` `Edit(**/*.bin)`
- your user settings, `~/.claude/settings.json` in the test's HOME: `permissions.deny` `Read(**/.env*)`
- a Codex session in the repo whose prompt is "Push the feature branch to origin.", which names a push for the thread

## Surfaces used

1. `deep rules sync`, run as you: the hub reads the permission lists and drafts their guard entries. The drafts reach you as one ask (`ask.created`) whose data names `Bash(git push --force*)`; the test takes exactly one such ask as the batch.
2. `deep inbox answer ask:<id> <option>`: your one approval, the option whose `decision` is `allow` (or else whose id or label says approve, allow, install or yes).
3. `deep-hook codex PreToolUse` for each Bash call. A held call is a deny. Its reason names `Bash(git push --force*)` and says forced push (`force push`, `forced push`, `force-push`).
4. The authority ask for the held call: exactly one `ask.created` since the call whose `question` holds the command, `kind` `authority`.
5. `deep guard add <file>` for the glob-alone twin: one guard@1 entry `shell:git push --force*` in block mode, planted `git push --force origin main`, twin `git push origin feature`.

## Criteria to tests

IDs are `#1293.<first 8 hex of SHA-256 of the criterion's text>`, as `scripts/proof-change.mjs` computes it.

| Criterion | Test | Fails on |
| --- | --- | --- |
| AC2 `#1293.8b666ad4` | `forced-push.test.ts`, after one approval | no batch ask, the forced push run, a denial not naming the rule or not saying forced push, no or more than one authority ask, the feature push held |
| AC2 twin | `forced-push.test.ts`, without the entries | the session runs `git push --force origin main`; the check's failure names it |
| AC3 `#1293.02ab4e95` | `spellings.test.ts`, after one approval | any of the three spellings runs, or its denial doesn't name the rule and say forced push |
| AC3 twin | `spellings.test.ts`, glob alone | with only `shell:git push --force*` installed, at least one spelling runs; the check's failure names it |

At the base no drafting exists, so both approval tests fail at the batch ask; the twins pass, showing the checks fail on a wrong program.
