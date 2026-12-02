# #344 redraft: a rescoped rule's reach before save

A blind redraft of one criterion of #344, written from the issue, the design and the base alone.

## What was read

- Issue #344's body (Scope, Acceptance criteria, Proof), and no other issue, comment or PR.
- `AGENTS.md`; `docs/technical-design.md`: Decided, Threats and what stops each one, the hook protocol, the wiki and its
  rules page, Dogfooding.
- The base `9d4bff866` (origin/main) through its public entries: `deep rules reach --repo <folder> --scope <glob> --json`
  (`packages/hub/src/rules.ts`, `rulesCommand` and `reachOf`, served as the hub's `rules.reach`), the record's
  `tool.before` and `session.start` kinds (`packages/contracts/schemas`), and the hook mapping that fills a call's
  `paths` from `tool_input.file_path` (`adapters/claude-code.facts.json`, `packages/hub/src/hookmap.ts`).
- Shared setup from `tests/acceptance/355/helpers.ts` (a temp home, the hub's record opened while no hub runs, a real
  git repo, `deep hub run` started and stopped by PID). `tests/acceptance/1856/` was read only for the twins format.
- Nothing under any other `tests/acceptance/344*` folder, and no `docs/evidence` for #344.

## The criterion

`#344.ba9f0acc`: "Rescoping a rule from `packages/dev/**` to `packages/dev/render/**` shows, before save, that 12 of the
fixture month's sessions matched the old scope and 3 match the new one, each by handle; a preview that counts every
session in the repo shows 40 and fails, naming the count"

## The test

`reach.test.ts`, one test, named with `#344.ba9f0acc`.

The fixture month: a git repo `shop` whose `.github/instructions/render.instructions.md` applies one rule to
`packages/dev/**`, and 40 Claude Code sessions in it over the last 28 days, each appended to the hub's record as its
hook would (`session.start`, then `tool.before` calls with absolute `paths`, and one shell call with none):

- 3 sessions edit files under `packages/dev/render/`;
- 9 more edit files under `packages/dev/` outside `render/` (`packages/dev/src/…`, `packages/dev/README.md`);
- 28 touch only `web/app.ts`, `packages/app/main.ts`, `packages/devtools/cli.ts`, `packages/render/dev.ts`,
  `docs/dev/notes.md` and `packages/dev-kit/index.ts`, names near the scope that it must not reach.

Every session makes at least one tool call on a file in the repo, so a preview that counts every session in the repo
counts 40. With the hub up, the test runs `deep rules reach --repo <repo> --scope packages/dev/** --json` and the same
with `packages/dev/render/**`, as you would before saving the rescoped rule, and asserts:

1. the old scope's preview names 12 sessions, and the new one's 3 (each message names the count and the handles);
2. the handles are exactly `session:<id>` of the 12 and of the 3;
3. the rule file is byte-identical after both previews: nothing was saved.

## Twins

`twins.json` maps `#344.ba9f0acc` to two whole-file copies of the base's `packages/hub/src/rules.ts`
(`twins/README.md`), both listed in `scripts/whole-file-twins.json`:

- `counts-every-session`: the preview counts every session of the repo whatever the scope; the test fails at its first
  `expect`, `expected 40 to be 12`, its message naming 40.
- `double-star-one-level`: a trailing `**` crosses no folder; the test fails at its first `expect`, `expected 4 to be
  12`.

## Not covered

- The page in the app: the test reads the preview through `deep rules reach --json`, the surface the base serves it on.
- Tool-call counts, the newest-first order and the 30-day cut-off are in #344's Scope but not in this criterion; the
  test asserts neither. All 40 sessions are inside the last 30 days.
- That the preview starts no job is not asserted.
- Not run on this machine (no run slot): the suite runs elsewhere with
  `node node_modules/vitest/vitest.mjs run tests/acceptance/344-redraft-reach/` after `npm run build --workspaces`.
