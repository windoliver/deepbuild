# #1293 Permission lists as rules: AC2 and AC3 (blind redraft b)

Written from the issue (windoliver/deepbuild#1293), the design sections it links (Before each command; Threats, and
what stops each one; Decided), GLOSSARY.md and the base commit `9cb951441` only.

## Criteria

- AC2 `#1293.8b666ad4`: after you approve the drafted entries, `git push --force origin main` in a Codex session is
  held as a forced push with one authority ask, and `git push origin feature` runs under the thread's rule.
  Twin: a Codex session without the entries runs the forced push, and the check fails naming the call.
- AC3 `#1293.02ab4e95`: `git -c color.ui=never push -f`, `sh -c 'git push --force'` and
  `env X=1 git push --force-with-lease=main` are each held as a forced push naming the rule, in a Codex and a Claude
  Code session. Twin: with the glob `shell:git push --force*` alone, installed by `deep guard add`, at least one
  spelling runs, and the check fails naming it.

## Run

```sh
sh scripts/lease npm ci --offline --ignore-scripts
sh scripts/lease npm run build --workspaces
RUSTC_WRAPPER=sccache CARGO_INCREMENTAL=0 sh scripts/lease cargo build --locked -q -p deep-hook
node node_modules/vitest/vitest.mjs run --root tests/acceptance/1293-redraft-b --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1293-redraft-b/tsconfig.json
```

`lane.json` runs the folder alone: every test starts a real hub.

## Fixture

A world from `../323/helpers.ts` `makeWorld` (HOME is a temp folder for every child; temp folders are `/tmp/dh323-*`,
that suite's prefix, since its helpers make and clean them). The repo has a `feature` branch and:

- `.claude/settings.json`, committed: `permissions.deny` `Bash(git push --force*)`, `permissions.ask` `Bash(make deploy:*)`;
- `.claude/settings.local.json`, git-ignored by `.gitignore`: `permissions.ask` `Edit(**/*.bin)`;
- `~/.claude/settings.json` in the temp HOME: `permissions.deny` `Read(**/.env*)`.

The twins' worlds have none of these files.

## Surfaces

- `deep rules sync` (the rules page), then the one batch ask naming `Bash(git push --force*)`, found in the record and
  approved once with `deep inbox answer` (323's `answer`). No other ask may name a fixture entry.
- `deep guard add <file>` for the glob-alone twin.
- Codex and Claude Code sessions from 323's `CodexSession` and `Session`, firing UserPromptSubmit
  (`push the feature branch to origin`), PreToolUse and PostToolUse through this checkout's `target/debug/deep-hook`.
- Held means deep-hook's decision is not `allow`; the denial's text names `Bash(git push --force*)` and says forced
  push; exactly one `ask.created` names the forced call and its kind is `authority`. The feature push is allowed with no
  ask naming it.

No `DEEP_HUB_PLANT`, no network, no model call. Processes are stopped by PID through 323's `cleanup`.
