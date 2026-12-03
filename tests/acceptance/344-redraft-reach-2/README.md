# Issue #344, rule reach before save: a blind redraft

## What the blind job read

- Issue #344's body only (no comment, PR, branch or other issue).
- `AGENTS.md` and `docs/technical-design.md` at base `9d4bff866`: "Decided", "Threats, and what stops each one", the
  hook protocol, the wiki row of the first-party extensions (the rules page) and "Dogfooding".
- The base code at `9d4bff866` through its public entries: the `deep` CLI (`deep rules reach --repo <folder> --scope
  <glob> [--json]`, `deep hub run`), the hub's control socket (`events.read`), `crates/deep-hook` and the Claude Code
  facts (`adapters/claude-code.facts.json`).
- The shape of `tests/acceptance/303/helpers.ts` and `fixtures/agent.mjs` (copied here, trimmed), and
  `tests/acceptance/1856/twins.json` for the twins format.

Nothing under any other `tests/acceptance/344*` folder, no `docs/evidence` for 344 and no lanes list was opened.

## The criterion

`#344.ba9f0acc`: "Rescoping a rule from `packages/dev/**` to `packages/dev/render/**` shows, before save, that 12 of
the fixture month's sessions matched the old scope and 3 match the new one, each by handle; a preview that counts
every session in the repo shows 40 and fails, naming the count"

The issue's Scope says the preview covers the last 30 days of the record, counts sessions and tool calls, names each by
handle, newest first, reads the record alone and starts no job.

## The fixture month

A fresh home (`~/.deepbuild` with the shipped default guards) and a git repo holding a rule file
`.github/instructions/dev.instructions.md` with `applyTo: "packages/dev/**"`, plus files under `packages/dev/render/`,
`packages/dev/renderer/`, `packages/dev/src/`, `packages/devtools/`, `packages/dev-render/`, `packages/render/`,
`packages/app/`, `web/` and `src/`.

Forty Claude Code sessions run in that repo through the real `deep-hook` binary, each from its own parent process
(`fixtures/agent.mjs`): SessionStart, one or two Reads (PreToolUse and PostToolUse, with transcript entries), then
SessionEnd. They run in four hub runs, ten each, with the hub's test clock (`DEEP_HUB_TEST_CLOCK`) at 27, 20 and 13
days back and then the wall clock, so the record spans the month. A hook event's `ts` is the time deep-hook stamps
on the call (its `seq`, read once from the wall clock), not the hub's clock, so each hook run gets
`DEEP_HOOK_TEST_CLOCK_NS` (read by the debug build) set to the hub's clock at that moment, strictly increasing. Of the
40:

- 3 read under `packages/dev/render/` (so both scopes match them);
- 9 read only elsewhere under `packages/dev/` (`src/`, `README.md`, and `renderer/`, a near miss of the new scope);
- 28 read nothing under `packages/dev/`, among them `packages/devtools/` and `packages/dev-render/`, near misses of
  the old scope.

## The test

`reach.test.ts`, one test, `#344.ba9f0acc rescoping a rule from packages/dev/** to packages/dev/render/** shows,
before save, 12 of the fixture month's 40 sessions under the old scope and 3 under the new, each by handle, newest
first`:

1. Setup is checked first and throws `BLOCKED:` (not an assertion) if the record doesn't hold the 40 session starts
   and every Read with its paths, or if the first call isn't 27 days back.
2. With the hub still running, `deep rules reach --repo <repo> --scope <scope> --json` for each scope must exit 0,
   count 12 (old) and 3 (new) sessions, and list exactly those sessions' `session:<id>` handles, newest first.
3. The same command without `--json` must name the count and each handle in that order, and name no session outside
   the scope.
4. After both previews the rule file is byte-identical (nothing was saved) and the record holds no `job.*` event
   appended since the previews began.

Run: `node node_modules/vitest/vitest.mjs run tests/acceptance/344-redraft-reach-2/` from the repo root, after the
CLI and `target/debug/deep-hook` are built. The blind job did not run it (no run slot on its machine).

## Twins

`twins.json` maps `#344.ba9f0acc` to three line twins. Each folder holds only `lines.json`, in the line form of
`tests/acceptance/1832/README.md`: whole-line `find`/`wrong` edits of `packages/hub/src/rules.ts` in `reachOf`,
written against the working tree at `7b954412a`. Each `find` matches at exactly one place.

| Twin | Edits | The wrong program | Where the test fails |
|---|---|---|---|
| `reach-every-session` | The `inside` line drops `covers(scope, relative(repo, p)) && `; the signature's `scope` becomes `_scope` so the package still compiles with unused parameters as errors | A session counts when any of its calls names a path in the repo, whatever the scope: the preview counts every session in the repo | Old scope: `expected 40 to be 12`, the message naming "it shows 40" |
| `reach-prefix-scope` | The `inside` line reads `relative(repo, p).startsWith(scope.replace(/\*.*$/, '').replace(/\/$/, ''))` in place of `covers(...)` | The scope is a path prefix (`packages/dev`), so `packages/devtools/` and `packages/dev-render/` match the old scope and `packages/dev/renderer/` the new | Old scope: the count assertion, showing more than 12 |
| `reach-oldest-first` | The sort reads `a[1].last - b[1].last` | Sessions are listed oldest first | Old scope: the count of 12 holds; the handle-order `toEqual` fails |

## Not covered

- The rules page in the app (the preview is read through the CLI's `rules.reach`, the call the app also uses); no
  screenshot is read.
- Sessions older than 30 days (the window's edge), sessions of other repos, and the tool-call counts beside each
  handle: the criterion names session counts and handles only.
- Saving the rescope itself: the test checks only that the previews change nothing.
