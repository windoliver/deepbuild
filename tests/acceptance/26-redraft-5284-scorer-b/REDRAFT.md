# #26.4c0cfacd (the agent eval's scorer) blind redraft, after #5284

## What is redrafted, and why

The whole of `tests/acceptance/26/scorer.test.ts`. Its criterion, from #26: "The manual evaluation scores real sessions
on closed claim manifests against evidence delivered in that session, and fails a run whose skill didn't load or doesn't
match the live tool list."

The owner's decisions for #5284 (issue comment of 2027-01-01) say the scorer no longer fails a run because its skill does
not name every live tool, a skill naming a tool the live list lacks still fails, and the core skill need not name every
tool. The design's "A lean start list" says the same: the core skill "need not name every tool; each tool it names is one
the table gives agents and the full list holds". "Doesn't match the live tool list" now reads: names a tool the list
lacks.

The first draft's case "a run whose skill names a tool the live list lacks" removed the last tool of the live list. That
tool is named by the skill only while the skill names every tool, so a correct scorer and a short skill pass that run,
and the test fails though the criterion holds. The redraft removes from the live list the last live tool the skill does
name, which holds for the long skill and a short one alike.

| First draft | Redraft |
|---|---|
| clean run PASS | kept; title says "names only live tools" in place of "matches the live tools" |
| (none) | new: a run whose skill leaves a live tool unnamed PASSes, the owner's decision 2 |
| skill names a tool the live list lacks: drop the list's last tool | drop from the list the last live tool the skill names |
| the other seven wrong runs | kept as they were, each with its reason code |

## Inputs read

Issue #5284 with its comment, issue #26; `AGENTS.md` (Proof); `docs/technical-design.md` "A lean start list", "Building
blocks" and the skill and schema hygiene line; in the base `5dcd681a9d`: `tests/acceptance/26/` (README.md's manual
evaluation section, helpers.ts, scorer.test.ts, fixtures/eval/run.json, BASE-FAILURE.txt, tsconfig.json),
`tests/acceptance/26-redraft-2073/REDRAFT.md` for form, `scripts/agent-eval.mjs` for how `score` is driven, and
`scripts/lanes-lists.mjs` for the alone list. Nothing of #5284's implementation, PR or other redrafts.

## What each test reads

Every test scores, with `node scripts/agent-eval.mjs score <run.json>`, the recorded run `../26/fixtures/eval/run.json`
with its skill set to the installed `skills/deepbuild/SKILL.md` and its tools to the `tools/list` a live `deep mcp` serves
to the helpers' client `acceptance-26` (not a shipped agent, so it gets every tool). The clean run and the unnamed-tool run
expect exit 0, `PASS`, `reasons: []`; each wrong run expects exit 1, `FAIL` and its reason code among `reasons`. A skill
that names no live tool makes the two cases that need one `BLOCKED`.

## Wrong programs

- A scorer that still fails a skill not naming every live tool: fails "leaves a live tool unnamed" with
  `skill_tools_mismatch`. The base's scorer is this program, so that test fails on the base, as it should.
- A scorer that never checks the skill's names against the list: fails both `skill_tools_mismatch` cases.
- The other seven rules' wrong programs are the first draft's, one planted run each.

## Run it

Not run by this job (it ran nothing). From the checkout's root, after `npm ci` and `npm run build --workspaces`:

```sh
node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run tests/acceptance/26-redraft-5284-scorer-b/scorer.test.ts --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/26-redraft-5284-scorer-b/tsconfig.json
```
