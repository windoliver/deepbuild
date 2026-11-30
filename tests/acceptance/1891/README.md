# Acceptance tests for #1891: agent names the ratchet can't see

Written first, blind, from issue #1891 (its body only: report, Scope, four acceptance criteria and Proof), the design
section it links (What each agent gives us, and the limits we design around) and base commit `84146ee88`, by a job that
never saw an implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no
comments (the comment ratchet's ceiling for a new file is 0) and no timers, so what they would say is here.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1891.dcb2ba58` | `ac1-planted.test.mjs` (3: a set, SQL, a registry literal) | each fails at its assertion |
| AC2 | `#1891.1b1f7f81` | `ac2-shrinks.test.mjs` (3: one per new form) | each fails at its assertion |
| AC3 | `#1891.ff2a39a0` | `ac3-count.test.mjs` | fails at its assertion (112 > 98) |
| AC4 | `#1891.6f3b1f79` | `ac4-typecheck.test.mjs`, `ac4-hook-suites.test.mjs` | pass; proven by two planted twins; part by hand (below) |

IDs are the first 8 hex of the SHA-256 of each criterion's text after `- [ ] `, trimmed, whitespace collapsed (as
`scripts/proof-change.mjs`'s `criterionId`). Each test's name starts with its ID and its AC number.

Run, from the repo's root, under Node 24, after `npm ci` and `npm run build --workspaces` (the hub suites start
`packages/cli/dist/main.js`, and build deep-hook with cargo when `target/` has none):

```
node --test --test-concurrency=1 'tests/acceptance/1891/*.test.mjs'
```

`lane.json` runs the folder alone: AC4's hub suites start real hubs held to deep-hook's deadlines, and its type-check
runs tsc over every package; both files are listed as slow.

## What was read

`AGENTS.md`; the issue's body; the design section above; `tests/agent-name-branches.test.mjs` and its list at the
base; `packages/hub/src/{core,hub-shared,adapter-facts,claude-settings,codex-settings,doctor,stop-judging,
answer-delivery,hook-replies}.ts` where the issue's sites are; `packages/hub/test/` file heads; `scripts/lanes.mjs`,
`scripts/lanes-lists.mjs` (lane files), `scripts/proof-runs.mjs` (`twinOverlay`, the merge base run with the change's
test paths laid over it), `scripts/twins-lint.mjs`, `scripts/proof-change.mjs` (`criterionId`, `underTestPaths`); and
suites `tests/acceptance/1688/`, `1813/` and `1892/` for the house shape.

## The surface: the ratchet run as a person runs it

Every AC1 and AC2 test runs `node --test tests/agent-name-branches.test.mjs` as a process, on a scratch copy of the
repo under the system temp folder: `packages/hub/src` and every `tests/agent-name-branches*` file (the test and its
list, and any list beside it the change adds) are copied; every other top-level entry, package, hub folder and
`tests/` entry is a link to the checkout, `.git` left out. The ratchet finds the hub through its own file's location,
so it reads the copy. The checkout is never written. The tests read only the ratchet's exit code and its output (the
spec reporter, with `NODE_TEST*` variables cleared so the child reports as a person's run does); no function of the
ratchet is imported, so the change may reshape it freely.

The issue names three new forms. What counts as one is the ratchet's to decide; the tests pin only these sites:

- **A set of agent names**: `new Set([...])` whose members are all quoted agent names, as `FOREIGN`, `HOLDS_NO_PROMPT`
  and `PROMPTED` are at the base. The planted file holds the set and a membership test on it, so a ratchet that counts
  the set's literal and one that counts its `.has(...)` uses both see it.
- **SQL that names an agent**: a line with an SQL keyword (`SELECT`, `WHERE`, `UPDATE`, `INSERT`, `DELETE`, `JOIN`) and
  `agent = '<name>'` (or `!=`, `<>`, a single `=`, never `===`), as `stop-judging.ts` has at the base. `const agent =
  'codex'` in `doctor.ts` is no SQL and is not picked.
- **A registry literal**: `registry().get('<name>')`, the issue's example, as `answer-delivery.ts` and `core.ts` have.

The names are the ratchet's own at the base: `claude-code`, `claude`, `codex`, `pi`, `paseo`, `cursor`, `opencode`,
`grok`.

## AC1: three planted files

One new file per form under `packages/hub/src`, none holding a `===` comparison: `zorvanthic-members.ts`
(`new Set(['codex', 'pi'])` and `.has(agent)`), `zorvanthic-query.ts` (a `SELECT ... AND agent = 'codex' ...` template
string) and `zorvanthic-facts.ts` (`registry().get('codex').facts`). The file names carry no form's word. For each, the
ratchet must exit non-zero, a line of its output must name the planted file (by its name), and one such line must also
name the form, read from the rest of the line: `set` (or `sets`), `SQL`, or `registry`, case ignored. A line that
quotes the planted expression names the form where the expression holds the word (`new Set(...)`, `registry()`), which
is fair: it shows the form as the issue writes it. SQL text needs the word itself.

The tests don't require the ratchet to pass on the unplanted hub: at the base it doesn't (below), and that's #1689's
list, not this issue's. A file a line names is what each test reads.

## AC2: each form's count recorded, and only shrinking

"Recorded and only shrinks, as the comparison count does": the base list fails both a branch past its count and an
entry above what the code has ("lower it"). For each form, in a fresh copy:

1. **Below the record.** The first site of that form, by file then line, that is alone on its line (no `===`
   comparison and no other form there), has each quoted agent name on that line replaced by `'zorvanthic'`, so the
   site no longer names an agent. The ratchet must then exit non-zero and say something new: more lines of its output
   name that site's file or the form's word than before the edit. A form whose count is recorded fails here; one the
   ratchet doesn't record, or whose record may sit above the code, doesn't.
2. **Above the record.** The AC1 plant for that form, in a fresh copy: the ratchet must exit non-zero and say
   something new, naming the planted file or the form.

If the change leaves no site of a form alone on its line in the hub (all moved out, say), step 1 is skipped for that
form with a diagnostic, and step 2 still holds it to its record, zero. If the change keeps a site of a form that its
ratchet doesn't count (a set of agent names it doesn't see, for one), step 1 fails: that's the dispute to raise, by
a blind redraft.

## AC3: the comparison count

The comparison count is what the issue says it is: `=== '<agent>'` comparisons in the hub as
`tests/agent-name-branches.test.mjs` counts them at the base. `helpers.mjs` holds the base's rule word for word (its
`BRANCH` pattern, its comment-line skip, its source files under `packages/hub/src` less tests), so a change that
widens the ratchet doesn't move this criterion's ruler. The count over the checkout must be at most 98. At the base
it is 112 (the list allows 108; the ratchet itself fails there, below).

## AC4: no visible change

- **Each package's type-check** (`ac4-typecheck.test.mjs`): for each `packages/<name>/tsconfig.json`, tsc runs on a
  temp `tsconfig.json` that extends it with `noEmit` and the checkout's `@types` folder, four at a time. Extending
  drops a package's project references, so `adapters` type-checks against its dependencies' sources as every other
  package does, without building `contracts` first, and nothing is written into the checkout. Every package must exit
  0. (`tsc --noEmit` at the root is not used: it covers test files too, and has failures on main at the base:
  `packages/hub/test/duration-fold.test.ts`, `gate-queue.test.ts`, `packages/jobs/import/index.ts`.)
- **The hub's hook suites for each agent, and those over the touched files** (`ac4-hook-suites.test.mjs`): vitest
  runs, from the checkout, `packages/hub/test/` files `hook-replies`, `hook-parent`, `verdict-chat`, `verdict-stop`
  and `onboarding` (Claude Code's hooks, replies, its settings and setup), `codex-hub`, `codex-files` and
  `codex-loop-verdict` (Codex's hooks, `codex-settings.ts`, the codex registry and SQL sites), `pi-takeover` (pi),
  `callers` (a hook from a tool that isn't Claude Code, the `FOREIGN` set's ground), and `start-version`,
  `version-reading`, `footprint-doctor` and `late-fast-lane` (`doctor.ts`'s items, the facts' versions, Claude Code's
  `continuation` fact read through the registry). Vitest must exit 0 with no file or test failed.

By hand, not by a test here:

- **"pass unchanged against the merge base"**: the suites above and every suite the affected run reaches must be
  byte-identical to the merge base's (`git diff $(git merge-base HEAD origin/main) -- packages/*/test tests/` shows no
  edit beyond this folder and the ratchet's own files, which the issue widens with the owner's approval). That is a
  property of the diff, and the before lane already runs the change's tests on the merge base.
- **The suites that cover the touched files**: which they are depends on the files the change touches. A person's
  recorded run of `node scripts/affected.mjs` on the change, beside the same run on the merge base, showing no new
  failure, covers what the list above may miss. Without it this part stays open and the pull request says
  `Part of #1891`.

## Twins

`twins.json` names two for `#1891.6f3b1f79`, each kept as its wrong lines in `lines.json` (no whole files), editing one
line of `packages/hub/src/hook-replies.ts`, a file holding none of the issue's sites, the one that joins the core's
message onto the hook reply's `systemMessage`:

- `reply-message-replaced`: the core's message replaces the reply's `systemMessage` instead of being joined to it, a
  visible change in what Claude Code shows. It type-checks; `hook-replies.test.ts` fails, so
  `ac4-hook-suites.test.mjs` fails on it. Checked by hand at the base: 1 of 3 tests fails, tsc passes.
- `reply-message-mistyped`: the same line with `satisfies number` after it, which changes nothing at run time and is a
  type error. `ac4-typecheck.test.mjs` fails on it (`hook-replies.ts(96,104): error TS1360`); the suites pass.

AC1–AC3 fail at the base at their assertions, so they need none. In the before lane the merge base runs with the
change's test paths laid over it, the widened ratchet and its list included (`tests/**`); those tests then fail on the
base's hub, whose count is above 98 and whose sites the new list doesn't hold, still at their assertions.

## At the base

`BASE-FAILURE.txt` holds the base run (home folders as `~`, the clone's path as `<checkout>`), on a Mac at a load near
100, with `npm ci` and the workspaces built but no deep-hook built (this job runs no cargo build):

- The three AC1 tests fail for the expected reason: the ratchet's failure names none of the planted files. (It exits 1
  anyway: the base's own list is stale, below.)
- The three AC2 tests fail for the expected reason: making a set (`core.ts:89`, `PROMPTED`), an SQL text
  (`stop-judging.ts:1485`) or a registry literal (`answer-delivery.ts:560`) stop naming an agent changes nothing the
  ratchet says.
- AC3 fails for the expected reason: 112 comparisons, above 98.
- `ac4-typecheck.test.mjs` passes.
- `ac4-hook-suites.test.mjs` fails here (9 of 14 files), for want of deep-hook as far as this run shows: the files that start a hub stop with
  `no deep-hook is built` or `BLOCKED: cargo build ... spawnSync cargo ENOENT`. With deep-hook built, as the lane builds
  it, they are expected to pass at the base (an earlier run here at a lower load had 8 files failing, all of them
  hub-starting ones); this run doesn't show it, so the twin above, not this run, is its wrong
  program.

The ratchet at the base fails on the base itself: its list allows 108 comparisons and the code has 112 (new ones in
`core.ts`, `entries-watch.ts`, `hookmap.ts`, `server.ts`; two `core.ts` entries above the code). That is main's,
unrelated to these tests' planted files, and AC3's ceiling of 98 covers it.
