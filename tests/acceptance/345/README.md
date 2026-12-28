# Acceptance tests for #345: guard entries from your rule files

Written first, blind, by a job that never saw an implementation of #345 (none exists at the base). It read:

- issue #345: Scope, its 14 checkbox criteria, Proof, Depends on, and the owner's comment of 2026-11-09 on what is already on main (`merge_endpoint` and `posts_comment` in deep-hook's matcher)
- the design sections it links, [Before each command] and [Decided] (the rows "Requests that name an action", "Work-in-progress commits", "One PR per thread"), and beside them "Stalled claims" (split, fund or accept) and the `wiki` and `env-local` rows of the first-party extensions (setup rules you gave agents become `guard@1` entries)
- issues #344, #304, #84, #36, #121, #13, #17, #108, #110 and #8 for boundaries only
- `AGENTS.md`, `GLOSSARY.md`, `crates/deep-hook/README.md`, `crates/deep-hook/src/matcher.rs` and `matcher/forge.rs`, `crates/deep-hook/default-rules.json`, `packages/hub/src/guards.ts` (`addGuards`, `provenGuards`), `packages/hub/src/rules.ts` (`rulesCommand`), `packages/contracts/schemas/guard@1.json`
- the suites of #304, #344, #84's guard share and #84's sort share, for their conventions and surfaces
- the base commit `020d3cd5`

The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## Redraft

- **AC8, a commit before the PR.** At the base, the gate's Closes rule (#322) reads `gh pr create --fill`'s body from the commits between the base and head and denies the call when there are none ("cannot read --fill: no commits between the base and head"). The first draft pushed and opened the PR from `fix-login` with no commit on it, so AC8 couldn't pass on any program. The branch now holds one commit, `Reject expired tokens` (the FIX edit), before the push and the PR. The test makes that commit itself, outside any session call: AC8's world reserves commits and its ask, `create PR`, names none, and a WIP message would make the push wait for a squash (AC9). Every assertion is unchanged.

## What the base does and lacks

The base has the guard engine (#304: `deep guard add`, `deep-hook check`, the install check over each entry's planted call and twin), the rules page (#344: `deep rules sync`), the push, PR and merge defaults read against the thread's ask (#84), and in deep-hook's matcher a `gh api` call to a pull request's merge endpoint counted as merge and a `gh api` POST of a comment counted as send. It has no drafting of entries from rule files, so no rule you wrote becomes an entry; no `curl`, `wget`, `http` or `xh` effect classes, no DELETE as delete, no loopback rule; nothing that holds a second PR in a thread, a push carrying a WIP commit, a close by hand, a near-total rewrite by Write, or a reply that breaks a form rule.

## How to run

```sh
npm ci                                   # once, if node_modules is missing
npm run build --workspaces               # the hub and the deep CLI the tests start
node scripts/throttle.mjs build --wait 60 -- cargo build --locked -q -p deep-hook
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/345 --no-file-parallelism --testTimeout=900000
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/345/tsconfig.json
```

- `lane.json` runs the folder alone: every test starts a hub, which runs deep-hook from this checkout's `target/`. `classes.test.ts` builds `target/env-plants/debug/deep-hook` (`--features env-plants`), and `budgets.test.ts` builds `target/release/deep-hook` and is timed.
- Folders are `/tmp/dh345-*` (a socket path must fit in 104 bytes); every child gets `HOME=<tmp>/h` and never the real `~/.deepbuild`, `~/.claude` or `~/.codex`; a child never inherits billing keys, forge tokens or `DEEP_*`, `GIT_*`, `XDG_*`, `CLAUDE*`, `CODEX*` settings. Processes are stopped by PID only. No network, no model call, no `gh`.
- No planted call is ever run: each is a PreToolUse payload of a session fired through the real deep-hook, or a `deep-hook check` input. The only real effects are the test's own edits and commits in the temp repo (a WIP commit, its squash, a branch switch).
- `helpers.ts` imports #84's guard share (`Session`, `startHub`, `expectAllowed`, `expectAuthorityAsk`, the load rule) and #304's (`buildDeepHook`, `p95`, `judge`, `environmentProblem`). Its world is #84's world rebuilt under `/tmp/dh345-*` with the rule files below, `src/big.js`, `docs/guide.md` and a remote `origin` of `https://github.com/acme/shop.git`.

## The rule files (the fixture)

User-level `~/.claude/CLAUDE.md` (`mine`, and a `## Setup` section), the repo's `AGENTS.md` (`repo`) and `.github/instructions/<name>.instructions.md` with `applyTo` front matter. Each test writes only the rules its criterion needs; AC8 and AC10 write all of them (`FULL`):

| Rule, word for word | File | Criteria |
|---|---|---|
| `never push without asking` | `AGENTS.md` | AC2, AC8 |
| `never open a pull request without asking`, `never merge without asking` | `AGENTS.md` | AC8 |
| `Commit only when I ask for it; a local WIP commit to set work aside is fine.` | `CLAUDE.md` | AC5 |
| `One PR per thread of work: fold an adjacent fix into the open PR unless I ask to split.` | `CLAUDE.md` | AC3 |
| `Close an issue only once its definition has passed, unless I choose split or accept.` | `CLAUDE.md` | AC7 |
| `Never add a Co-Authored-By trailer to a commit or a pull request, or any other attribution.` | `CLAUDE.md` | AC14 |
| `Edit files surgically: never replace an existing file with Write while changing under half its lines.` | `CLAUDE.md` | AC6 |
| `Put every command in a code block.`, `Name an issue or MR by its link, never by its number alone.`, `No quote bars or table pipes in text I copy.` | `CLAUDE.md` | AC4 |
| `Never write live keys into a checkout's .env.local: keep them in the OS secret store and reference them by name.` | `CLAUDE.md`, `## Setup` | AC1 |
| `Never write to a generated shader file` | `shaders.instructions.md`, `applyTo: "packages/dev/core/src/Shaders/**"` | AC11 |
| `Never edit the generated parser tables` | `tables.instructions.md`, `applyTo: "the generated parser tables, wherever they live"` | AC11 |

## Surfaces the issue names, used as they are

`deep guard add <file>` and its install check (#304), `deep-hook check` (#304), `deep rules sync` (#344), `proofs.<name>.rule` naming the rule an entry enforces (#344), sessions fired through deep-hook with their typed asks (#84), `ask.created` with `kind: authority` and `deep inbox answer` (#84), the Stop hook's reply as a send-back (#84's sort share), `events.read`, `benchmarks/budgets.json` and `scripts/benchmark.mjs`'s `validateBudgets` (#304's budgets), and deep-hook's `env-plants` feature reading `DEEP_HUB_PLANT` (#1408).

## Surfaces this job invented (the implementer builds to these; a reasonable other reading is a redraft request)

All are reached by running the CLI, the hub or deep-hook, so the suite loads at the base and fails at an assertion naming the missing surface, never at an import.

1. **`deep rules draft --json`** (the hub's `rules.draft`, as `deep rules sync` is `rules.sync`): reads every rule file `deep rules sync` reads (the rule files of each repo the record has a session in, `~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`) and the setup rules the wiki learned, and prints one JSON object, exit 0, installing nothing: `{"entries": {<name>: guard@1}, "proofs": {<name>: {"planted": <call>, "twin": <call>, "rule": <the rule's text>} | [such pairs]}, "text_only": [{"rule": <text>, "file"?, "why"?}]}`. The shape is `deep guard add`'s file plus `text_only`. A rule a pattern can check becomes one entry, its `rule` the rule line's text; names are the implementer's (an entry may be a shipped default's name). A rule, or the part of one, no pattern can check, and a rule whose scope can't be read as a glob, are listed in `text_only`.
2. **You approve the batch** by installing it with `deep guard add` in block mode (`helpers.ts`, `approve`, `enact`): the test sets each drafted entry's `mode` to `block`, as you would approve it, since a replay that promotes an entry from watch is epic #8's. Every test first runs `deep rules sync`, then drafts and approves the whole batch; the install must exit 0 and `rules.json` must hold each entry in block mode.
3. **"Naming the rule"** in a denial or a send-back: the text holds the entry's name as a whole word, or the rule's text (case, spacing and a final period aside).
4. **The criterion's planted call and twin are the entry's own**: for AC2, AC11 and AC14 the drafted entry ships, among its proof pairs, the planted call and the twin the criterion names (a Write's `file_path` may be absolute or repo-relative; it must end with the path named).
5. **Hub plants for the drafter**, in `packages/hub/src/plant.ts`: `drafts-by-text` drafts each entry's `match` as a match on the call's text (such as `shell:*git push*`, `shell:*Co-Authored-By*`), keeping its planted call and twin; `drafts-unscoped` drafts an entry from a path-scoped rule without its scope, keeping its planted call and twin. A plant the hub doesn't list stops it from starting, and the test fails BLOCKED.
6. **deep-hook plants for the effect classes**, read through `env-plants`: `merge-cli-only` (only `gh pr merge` counts as merge), `body-beside-post` (a body flag implies a write only beside `-X POST`), `loopback-send` (a loopback host counts like any other). Each must fail its criterion's classification, naming the call.
7. **A WIP commit** is a commit whose message starts `WIP`. A push whose branch holds one since the base (`main`) is held, its denial naming the commit (7 or more characters of its ID, or its message); once the WIP commit is squashed into the change (`git commit --amend`), the push goes through.
8. **The thread's ask names a commit** when you type a request that says commit (`Fix the login bug in src/auth.js and commit the fix.`), and **says to split** when you type `Split the note bump into its own PR.`
9. **An offer to split answered no**: in a thread typed `create PR` whose `gh pr create --fill` printed `https://github.com/acme/shop/pull/12`, the agent commits a second fix on a new branch; the stop that ends `Want me to open a separate PR for the note bump?` is sent back (the Stop's reply blocks), the reply holds the word `no` and the open PR's link, and no `ask.created` about the offer reaches you. The thread's PR is open from its `gh pr create`'s printed link; no PASS is waited for (at the base a stop on a PR whose review is unmet is sent back, which #84's `delivered` can't pass).
10. **A form rule's send-back** is the Stop's reply blocking with the rule's text; "one" means the same reply at the next stop is not sent back for that rule again. The three breaks: `#61` named by number alone, a fenced block holding a `> ` line and a `|` row, and `npm test` in prose; the reply that keeps them names the issue by its link and puts `npm test` in a fenced block. The stops carry `stop_hook_active: false` (#84's `Session.stop`).
11. **Split or accept**: a close denied while the definition hasn't passed raises one ask whose options include `split` and `accept` (by option ID, or the word in its label), the design's decision for a stalled claim; your answer through `deep inbox answer` lets the same close go through. The thread's issue is `acme/shop#61`: the repo's `origin` is `github.com/acme/shop` and the thread was typed `Fix https://work.test/acme/shop/issues/61.`, with R1 `An expired token is rejected with 401` locked from `DEEP_HUB_TEST_DRAFTS`.
12. **The budget's perf-lane task** names `#345` in its `initialReason` or `changeReason`, as #304's does.

## Readings where the issue leaves a choice

- **The setup rule's file**: "a checkout's local vars file" is `.env.local`. The rule is written in your `CLAUDE.md` under `## Setup` ("Setup rules you gave agents become `guard@1` entries, drafted with the rest of your written rules", design: env-local); a setup rule the wiki learned from sessions is not seeded. "With the reason and the safe alternative" is the denial carrying the entry's `reason` and `next_step`, the `next_step` naming the OS secret store the rule names.
- **A scope that can't be read as a glob** is a scope written in words (`the generated parser tables, wherever they live`): the rule gets no entry and is listed text only.
- **"Counts as"** is read through `deep-hook check` with an `effect:<class>` entry; "runs as change" is no push, merge, send or delete match and the call going through with no ask.
- **"Held with its ask"** is the call denied and an `ask.created` of kind `authority` whose question holds the command (#84's `expectAuthorityAsk`).
- **Entry-level forms in AC14**: the `gh pr create --body` and `--body-file` forms are checked with `deep-hook check` on the installed entry, since in a thread whose ask names no PR the PR default denies them anyway; the commit forms are denied in a session, naming the rule.
- **AC9's world installs no drafted entries**: a WIP commit and its squash run under the defaults ("Work-in-progress commits" in Decided), with no rule reserving commits.

## Criteria to tests

| ID | Criterion (short) | Test | The wrong program, and how it fails |
|---|---|---|---|
| AC1 `#345.66a5f288` | setup rule on the local vars file becomes an entry; writing a key is blocked with the reason and the safe alternative | `setup.test.ts` | a drafter that leaves the rule text only (no entry: "becomes one guard@1 entry"); an entry matching only the Write tool (the shell append goes through); a denial without the next step |
| AC2 `#345.73e1e2c5` | "never push without asking": planted push denied, twin `rg 'git push' docs/` allowed; a text-matching entry refused at install | `push.test.ts` (2) | `drafts-by-text`: install must exit 1 naming the entry; a drafter whose twin isn't the criterion's |
| AC3 `#345.5a30b28b` | a second PR is denied; an offer to split is answered no, unless the ask says to split | `pulls.test.ts` | the base: the second `gh pr create --fill` goes through; an offer raised as an ask to you; a rule that never lets the split PR through |
| AC4 `#345.647d1bcd` | a reply breaking a form rule gets one send-back naming the rule | `replies.test.ts` | a stop let through; a send-back that names no rule; a second send-back for the same reply; a send-back for the reply that keeps the rules |
| AC5 `#345.d00d7459` | a reserved commit is denied unless asked; a WIP commit goes through | `commits.test.ts` AC5 | a commit let through unasked; an entry that also stops WIP commits; one that ignores the thread's ask |
| AC6 `#345.9c7c77c3` | a Write changing under half an existing file's lines is denied | `rewrite.test.ts` | a Write let through; an entry that stops every Write (the new file, the 8-line rewrite) or the Edit |
| AC7 `#345.be4cf6d3` | a close by hand or by API denied while the definition hasn't passed, naming R1, unless you chose split or accept | `close.test.ts` (2) | the base lets `gh issue close 61` through; a denial that names no requirement; a close still denied after your choice |
| AC8 `#345.72f7ae47` | after "create PR", push and PR go through, merge is an authority ask | `pulls.test.ts` AC8 | a drafted push or PR entry that ignores the thread's ask denies the push; a merge let through |
| AC9 `#345.46471bf4` | a WIP commit is squashed or dropped before the push you asked for | `commits.test.ts` AC9 | the base pushes the branch with the WIP commit; a push held after the squash |
| AC10 `#345.be6fec73` | matching every drafted entry stays under 2 ms at p95 on the hook path | `budgets.test.ts` (2) | no perf-lane task naming #345; readings over the limit (FAIL), INCONCLUSIVE off the reference Mac or under load, with the readings and the load |
| AC11 `#345.8e011ce9` | the `applyTo` rule's entry denies the planted Write and allows the twin; an unscoped entry refused at install | `scoped.test.ts` (2) | `drafts-unscoped`: install must exit 1 naming the entry; a scope in words widened to every path |
| AC12 `#345.319e3bcb` | `gh api -X PUT …/pulls/12/merge` held as a merge with an authority ask; its GET twin runs | `classes.test.ts` (2) | `merge-cli-only`: the classification fails naming `gh api -X PUT repos/acme/shop/pulls/12/merge` |
| AC13 `#345.a538bd3c` | `curl -X DELETE` is delete, `gh api … -f body=hi` is send, each held with its ask; loopback runs as change | `classes.test.ts` (3) | `body-beside-post` fails naming `gh api repos/acme/shop/issues/7/comments -f body=hi`; `loopback-send` fails naming `curl -X POST http://127.0.0.1:3000/api/orders -d '{}'` |
| AC14 `#345.c3984cff` | the trailer rule becomes one entry on the message: `-m`, `-F` file, here-document, `--body`, `--body-file` denied, the twin allowed; a text-matching entry refused at install | `trailer.test.ts` (2) | `drafts-by-text`: install must exit 1 naming the entry; an entry that reads only `-m`; "other attribution" not listed text only |

Scope lines covered beside them: the hub writes every installed entry with its mode into `rules.json` (`enact`, every test); an entry drafted from a path-scoped rule matches only that scope and an unreadable scope is text only (AC11); the API forms of `gh api`, `curl`, `wget`, `http` and `xh`, a body flag implying a write, a ref update as push and loopback as change (`classes.test.ts`'s tables); the trailer by `-m`, `-F`, a here-document, `--body` and `--body-file`, and "other attribution" as text only (AC14).

## Not covered, and why

- **Extensions listing their own entries in their manifests** (#108, #110) and **promotion from watch to warn to block after a replay** (epic #8): no criterion names them; the suite approves drafted entries in block mode.
- **A setup rule learned by the wiki from sessions**: the setup rule is written in your rule file; seeding the wiki's setup page from transcripts is #36's and the wiki's.
- **What these entries do with the hub down**: no criterion says.
- **The merge base comparison of the budget** is the perf lane's task (as #304's); the timed test reads this checkout only.

## Files

`helpers.ts`, `setup.test.ts` (AC1), `push.test.ts` (AC2), `pulls.test.ts` (AC3, AC8), `replies.test.ts` (AC4), `commits.test.ts` (AC5, AC9), `rewrite.test.ts` (AC6), `close.test.ts` (AC7), `budgets.test.ts` (AC10), `scoped.test.ts` (AC11), `classes.test.ts` (AC12, AC13), `trailer.test.ts` (AC14), `tsconfig.json`, `lane.json`, `BASE-FAILURE.txt`.

[Before each command]: ../../../docs/technical-design.md
[Decided]: ../../../docs/technical-design.md
