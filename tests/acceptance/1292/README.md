# Acceptance tests for #1292: Claude Code's path-scoped rules on the rules page, delivered at first touch to every agent

Written blind, before any implementation, by a job that saw only the issue, the design and the base commit `30778963`
(origin/main, with nothing of #1292 in it). The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job.

## What this job read

- Issue #1292 (`gh issue view 1292`): Scope, its five acceptance criteria, Proof and Depends on (#344, #352, #18).
- `AGENTS.md`, and in `docs/technical-design.md`: the "Your written rules, enforced" bullet (path-scoped rules reach
  every agent's session as one notice at the first tool call whose paths fall in scope, a created file included, and
  again after a compaction or a resume, unless Claude Code's facts show it loaded that rule natively in that session);
  What each agent gives us, and the limits we design around (Facts as data, What a session loads); Dogfooding; the
  repo guards a new suite meets (no comments but `// deadline:` markers, no fixed waits, no home paths or keys).
- Earlier blind suites on the same area, for their conventions only: `tests/acceptance/344/` (the rules page, the
  notice route, `deep rules sync`, `deep rules reach`, `session.rules_delivered`), its redraft folders,
  `tests/acceptance/1514/` (rule-load facts, `session.loaded`, `twins.json`), and the worlds of #303 and #352 (Claude
  Code and Codex sessions fired through the real deep-hook). Nothing is imported from them: `helpers.ts` and
  `fixtures/agent.mjs` keep their own copies of what this suite needs.
- Base code through its public surfaces: `packages/hub/src/rules.ts` (the page's claim lines, `noticeText`,
  `reachOf`), `rule-load.ts` (`DEEP_HUB_TEST_FACTS`, `loadEvent`), `socket-adapters.ts`, `adapters/claude-code.facts.json`
  (`ruleLoad`, `events`, `mapping`, `toolDetail`), `adapters/codex.facts.json` (`patch`, `events`),
  `packages/contracts/schemas/session.loaded@1.json` and `session.rules_delivered@1.json`, `packages/record/src/index.ts`,
  `scripts/proof-change.mjs` (`criterionId`), and the InstructionsLoaded payloads recorded in `docs/spikes/3406/logs/`.

## How to run

```sh
npm ci                                                   # once
npm run build --workspaces                               # the deep CLI and the hub run from packages/*/dist
CARGO_INCREMENTAL=0 cargo build --locked -q -p deep-hook  # the sessions' hooks are target/debug/deep-hook
node node_modules/vitest/vitest.mjs run --root tests/acceptance/1292 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1292/tsconfig.json
```

Every test starts a real hub and fires hooks through the checkout's deep-hook, so `lane.json` puts the folder alone.
Worlds are temp folders `/tmp/dh1292-*` with their own HOME; no test touches this checkout's `.claude` folder or any
real settings, and no hook is written into a settings file. Processes are stopped by PID. No network, no model call.

## The fixture

A git repo, committed on main, with exactly 14 `.claude/rules/*.md` files, each with a `paths:` list in YAML front
matter in the form Claude Code's memory docs show (a block list of quoted globs), and its rules as bullets:

| File | `paths:` | Rule |
|---|---|---|
| `gameplay-code.md` | `src/gameplay/**` | Gameplay values come from data files, never from literals in code |
| `ui-state.md` | `src/ui/**` | UI never owns game state |
| `network.md` | `src/net/**` | Network code is server-authoritative; Clients send inputs, never positions |
| `ui-assets.md` | `Assets/**/UI/**` | UI art is exported at twice its display size |
| `general.md` | none | Every pull request names the issue it closes |
| `audio.md` | `src/audio/**`, `Assets/Audio/**` | Audio clips stream from disk past ten seconds |
| nine more | one glob each | one rule each |

Beside them: a root `CLAUDE.md` (`Run the formatter before every commit`, a format #344 already reads, so the page
shows the repo was read), `README.md`, `docs/design.md`, `data/gameplay/combat.json`, `src/gameplay/x.ts`, `src/gameplay/a.ts`,
`src/ui/menu.ts`, `src/net/server.ts`. `src/gameplay/combat.ts` does not exist until a session's Write creates it.

## Surfaces used as they are

- `deep rules sync` and the rules page `<home>/.deepbuild/wiki/rules.md`, whose rule lines are #344's claim lines
  `- <text> <!-- deep:claim {...} -->` with `id`, `file` and `scope`; a repo is read once a session started in it.
- The notice route (#344, #352): a Claude Code or Codex session's PreToolUse through `deep-hook <agent> PreToolUse`;
  what deep-hook prints is what the agent is told. A Claude Code session is played as #303's suite plays it (a
  transcript, one process per session that is the parent of each deep-hook run), a Codex session as #352's (a rollout
  under `~/.codex/sessions`, `apply_patch` with its patch in `tool_input.command`).
- `session.rules_delivered` (via `notice`, its `rules` the rule's handle `wiki:rules#<id>`, its `pos` a log position),
  read back with `events.read` over the hub's socket.
- `deep rules reach --repo <dir> --scope <glob> --json`, #344's scope preview: `{sessions: [{handle, tool_calls}]}`,
  read from the record alone. Its sessions are seeded through `openRecord` while no hub runs, as #344's AC10 seeds them.
- `DEEP_HUB_TEST_FACTS`, the hub's existing test seam for a folder of facts files (`socket-adapters.ts`,
  `rule-load.ts`), set on the hub and the CLI.

## Invented surfaces (the implementer builds to these; a reasonable other reading is a redraft request)

1. **The page's scope for a `.claude/rules` file.** Each bullet of the file is a rule line whose `file` is the
   repo-relative `.claude/rules/<name>.md` and whose `scope` is its `paths:` globs: one glob verbatim, several either
   as a JSON list or joined by commas (`src/audio/**,Assets/Audio/**`, spaces allowed). A file with no `paths:` has
   scope `all`, as #344 writes a root file's. The tests compare the globs as a set.
2. **The facts' glob case** (AC4). Each entry of Claude Code's `ruleLoad.entries` carries
   `globCase: {"match": "insensitive" | "sensitive", "from": "<the first Claude Code version it holds from>"}`, beside
   the entry's other fields (adapter.facts gains it in a new minor). The test writes a facts folder that is the shipped
   files with only this field set on every Claude Code entry, `from` the oldest version the facts cover, and points
   `DEEP_HUB_TEST_FACTS` at it; the scope preview (and the notices) match Claude Code's rule globs by it. The
   implementer also sets it truthfully in the shipped facts, with its source. A hub whose facts schema can't hold the
   field refuses to start on that folder (the base does: `unlisted_field at /facts/ruleLoad/entries/0/globCase`). The
   test then runs the preview on the shipped facts and judges it the same way, so such a program fails at the count,
   as a case-sensitive preview does, with the refusal quoted in the message; after that it asserts the hub took the
   folder.
3. **InstructionsLoaded through deep-hook** (AC5). Claude Code's facts list `InstructionsLoaded` among the covered
   versions' events (its payload as Claude Code's hooks reference and the spike logs in `docs/spikes/3406/logs/` show
   it: `session_id`, `transcript_path`, `cwd`, `hook_event_name`, `file_path` absolute, `memory_type`, `load_reason`),
   and their `mapping` maps it to the existing `session.loaded` event. The test fires `deep-hook claude-code
   InstructionsLoaded` with exactly those fields, `memory_type` `Project` and `load_reason` `compact`.
4. **The native load's reason** (AC5). `session.loaded` (#1514) gains the reason: each item of `data.files` carries
   `reason`, the payload's `load_reason` verbatim, beside `path` (a minor of `session.loaded@1`'s data, which today
   allows `path` alone). The test also accepts the reason as `data.reason`.
5. **Codex's resolved paths** (AC3). A Codex `apply_patch` call's paths are its patch's `*** Update File:` lines,
   resolved against the payload's `cwd` as Codex's facts' `patch` entry says; the notice rides that call's PreToolUse
   reply, as a Claude Code notice does.
6. **When Claude Code natively reloads a rule** (AC5). After `SessionStart` with source `compact`, Claude Code reports
   `InstructionsLoaded` for the gameplay rule file with `load_reason` `compact`. The design's "unless Claude Code's
   facts show it loaded that rule natively in that session" is read as: once the session's record holds that load, no
   notice of that file's rules follows in the session.

## Criteria to tests

Each ID is `scripts/proof-change.mjs`'s `criterionId` of the criterion's text in the issue: `#1292.` and the first 8
hex of its SHA-256, trimmed, white space collapsed. Each tagged test's name starts with `AC<n> #1292.<h8>`.

| Criterion | File, test | What it asserts | The wrong program, and how it fails |
|---|---|---|---|
| AC1 `#1292.a6bd23aa` | `page.test.ts` AC1 | after `deep rules sync`, every bullet of the 14 files is a rule line naming its file, with its `paths:` globs as scope (`all` for `general.md`), and the root `CLAUDE.md` rule stays listed | a reader that sees only #344's formats (the base) lists none; the message names the missing files, starting with `.claude/rules/gameplay-code.md` |
| AC2 `#1292.e62ed465` | `deliver.test.ts` AC2 | calls Read README.md, Read data/gameplay/combat.json, Write creating src/gameplay/combat.ts, Edit of it: the gameplay rule rides the third PreToolUse only, no start slice or prompt carries it, and the record names one notice with a log position | a hub that relies on Claude Code's own read-triggered load (the base) delivers nothing; the message names the session ID |
| AC3 `#1292.c49535f0` | `deliver.test.ts` AC3 | a Codex session's Bash, then two `apply_patch` calls on src/gameplay/x.ts: the rule rides the first patch only, and its record names one notice | a hub that never gives Codex the file's rules (the base) delivers nothing; the message names the Codex session |
| AC4 `#1292.c1977569` | `preview.test.ts` AC4 | with the facts recording case-insensitive globs, `deep rules reach --scope Assets/**/UI/**` counts 2 sessions (one touched `assets/ui/a.png`, one `Assets/Game/UI/b.png`) and not the one that touched `Assets/Shaders/water.shader`; the hub took those facts; with the facts recording case-sensitive, 1 | a case-sensitive preview (the base, whose schema also refuses the field, so it runs on the shipped facts) counts 1; the message names the count |
| AC5 `#1292.a19c78d5` | `deliver.test.ts` AC5 | Write creating src/gameplay/combat.ts, Edit src/ui/menu.ts, `/compact`, InstructionsLoaded for gameplay-code.md (`compact`), a prompt, Edit combat.ts, Edit menu.ts: the gameplay rule is heard exactly once, at the Write; the UI rule, never loaded natively, at its first touch and once more after the compaction; the record holds `session.loaded` naming the file with reason `compact` | a hub that sends it twice hears it twice and fails at the first assertion, naming the rule; the base, which sends it never, fails at the same assertion, naming the rule (see below) |

## Wrong programs and twins

No twin is planted. A twin is a few wrong lines over the implementation (`scripts/twins-lint.mjs`), and nothing of
#1292 exists to overlay. For AC1 to AC4 the base itself is the wrong program each criterion names, and each test fails
there at its first assertion, with the message the criterion names (see `BASE-FAILURE.txt`). For AC5 the base sends the
gameplay rule no time at all rather than twice; its test fails at the same assertion a hub that sends it twice does
(`toBe(1)` on the count of notices naming the rule, the message naming the rule), so the before lane's wrong program is
the base. The implementer may add, in `twins.json`, a twin of its own code that ignores native loads, for AC5.

## Not covered, and why

- Resume: AC5's re-send after a compaction stands for both; #344's suite already covers resume for its formats.
- `~/.claude/rules/*.md` (user-level rules) and a rules file's `paths:` written as an inline list are not in the
  criteria.
- Notices themselves following the facts' glob case: only the preview is asserted, as AC4 says.
- The Proof's evidence, gathered by the implementer: the page, each session's notices with log positions (asserted
  here per session), the native load events and the preview counts.

## Files

`helpers.ts` (tags, the fixture world, the hub, Claude Code and Codex sessions through deep-hook, the log, the page
reader, the fixture facts, the seeded record, the preview), `fixtures/agent.mjs` (one session's agent process, the
parent of its deep-hook runs), `page.test.ts` (AC1), `deliver.test.ts` (AC2, AC3, AC5), `preview.test.ts` (AC4),
`tsconfig.json`, `lane.json`, `BASE-FAILURE.txt`.
