# Blind redraft of `tests/acceptance/2697/source.test.ts` after #5284

Written blind from issue #2697 (body and closing comment), issue #5284 (body and its "Decisions of 2027-01-01"
comment), issue #26 (body), `docs/technical-design.md` ("Building blocks", "#### A lean start list", the craft
mentions), `AGENTS.md`, `GLOSSARY.md` and, for surfaces and form, `tests/acceptance/2697/` (README, helpers,
source.test.ts, twins.json), `tests/acceptance/26/` (README, helpers, the drift test) and the sibling redraft folders,
at base `f397cd29a8` (main plus the design text). No pull request, branch, other worktree or implementation was read.
This folder runs in place of `tests/acceptance/2697/source.test.ts`, which then runs by hand only.

## The criterion

`#2697.09d255e9`: "The guide and the skill's line are generated from one source, `crates/deep-canvas/src/craft.json`:
a check added there shows in the guide with no edit to the skill, and `tests/acceptance/26/` finds no drift"

## What changed since the first draft

- #5284's decision 4: "The core skill keeps its one craft line (#2697, #3519)"; the design: the core skill "names the
  guides, which hold the canvas working order, and keeps its one craft line". So the skill may now name several guides.
  The first draft took the first served name on a line saying "craft"; this draft takes, of those names, the first
  guide that states the checks (each with description, threshold and fix, AC2's reading, `guideFailures`), so a
  canvas or film guide named on the same line is not mistaken for the craft guide.
- #5284's decision 3 and the design: "It carries no cell of the Building blocks table and need not name every tool;
  each tool it names is one the table gives agents and the full list holds." #26's drift test (`drift()` in
  `tests/acceptance/26/helpers.ts`) still requires the skill to hold every row's block and Never cell and to name every
  live tool, so it reads #26's criterion as the design no longer does; this draft does not run it. It tests "finds no
  drift" as #26's criterion ("The skill and every tool description are generated from the Building blocks table, a
  test fails when either drifts from it, and the skill names no tool parameter") reads with the design now.
- The full list: "Every other client, and a version whose entry says false or null, gets every tool in full, as
  before." #26's agent stand-in names itself `acceptance-26` at `initialize`, no shipped agent, so its `deep mcp`
  gives the full list.

## Tests (`source.test.ts`)

1. `AC3 #2697.09d255e9 a check added to craft.json shows in the guide the skill's craft line names, with its
   description, threshold and fix, and the regenerated skill is byte for byte the checkout's`
   - Surface: a copy of the checkout (`checkoutCopy`), `reveal_hold` appended to its craft.json, `node
     scripts/skill.mjs` run there; `skills/deepbuild/SKILL.md` of both; `deep_kinds {op: read, guide}` on `deep-show
     run`, from the copy's gallery folder, else from deep-show built in the copy.
   - Expected: the copy's skill equals the checkout's byte for byte ("with no edit to the skill"); the guide the copy's
     craft line names states reveal_hold and the merge base's sixteen, each with its description, threshold and fix
     ("a check added there shows in the guide"), and is the same guide the checkout's craft line names.
   - Wrong programs: a skill that lists each check (twin `skill-lists-each-check`: the generator writes `- <name>`
     per check after the craft line, so the copy's skill gains `- reveal_hold` and the byte comparison fails); a
     guide written by hand or from another source (reveal_hold never shows); the merge base of #2697 (no guide).
2. `AC3 #2697.09d255e9 the skill is its generator's byte for byte, and the skill and the full tool list show no drift
   from the Building blocks table, a craft line naming a parameter or a tool the list lacks reported`
   - Surface: `generate()` of `scripts/skill.mjs` in a fresh process; the checked-in skill; `tools/list` of the agent
     stand-in's `deep mcp` (#26's `agentWorld`, `listTools`); the Building blocks table (#26's `buildingBlocks`).
   - Expected: the generator's skill equals the checked-in skill ("generated from one source"); no drift: every listed
     tool is named by a row and its description holds each naming row's Never cell (#26, "as before" for the full
     list); every `deep_*` the skill names is one a row gives agents and the full list holds; the skill names no
     tool's parameter (in a code span, before `:` or `=`, in double quotes, or bare when it holds `_`, a digit or a
     capital; frontmatter keys aside, #26's reading).
   - Wrong programs, planted in the test: the skill's craft line naming `` `guide` `` (deep_kinds's parameter) is
     reported; a skill naming `deep_frobnicate` is reported; a table whose Never cells changed is reported against
     each listed tool a row names. Checked-in skill not regenerated: the byte comparison fails.

## Twins

`twins.json` maps `#2697.09d255e9` to `skill-lists-each-check`, a line-form twin of `scripts/skill.mjs`: the line
`    CRAFT_LINE,` (once in the file at the base) followed by `    ...CRAFT.checks.map((c) => `- ${c.name}`),`. If the
change's file no longer holds that line exactly once, the twin is stale and must be redrafted by this job.

## Not run

Nothing was built or run (this job's brief). Neither test's passing side nor the twin's failure is verified.
Not tested, as the criterion does not ask: that the core skill carries no cell of the table (#5284's own criterion),
the lean start list itself, and the token ceilings.

## BLOCKED

None.

## Run

From the checkout's root, with `npm run build --workspaces` done (the drift test starts `packages/cli/dist`) and
`cargo` on the `PATH`: `node node_modules/vitest/vitest.mjs run tests/acceptance/2697-redraft-5284 --reporter=verbose`.
