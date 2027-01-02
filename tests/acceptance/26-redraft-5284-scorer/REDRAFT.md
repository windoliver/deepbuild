# #26.4c0cfacd blind redraft after #5284: the scorer's skill rule runs one way

Redrafts `tests/acceptance/26/scorer.test.ts`, the whole file. The owner's decision 2 on #5284 (issue comment of
2027-01-01) drops the scorer's rule that the skill names every live tool and keeps the rule that every tool the skill
names is live; the design's A lean start list says the core skill need not name every tool. The first draft planted
"a skill names a tool the live list lacks" by cutting the last tool from the recorded live list, which fails only a
scorer that still wants every live tool named. Here that wrong run cuts from the live list a tool the recorded skill
text itself names, found by reading the recording, so it holds for a short skill too. One case is added for the
decision itself: a run whose skill leaves a live tool unnamed passes. Every other case keeps the first draft's
scenario and expected value.

Inputs read: `AGENTS.md`; issue #26 (criterion text, Scope); issue #5284 and its decision comment;
`docs/technical-design.md` sections A lean start list, Building blocks (its first paragraph) and the Skill and schema
hygiene line; `tests/acceptance/26/` `scorer.test.ts`, `README.md` (The manual evaluation's scorer, the criteria
table), `helpers.ts` exports, `fixtures/eval/run.json`, `tsconfig.json`; `scripts/agent-eval.mjs` (the `score` rules
and its usage); `scripts/lanes-lists.mjs` (tests/acceptance/26/ runs alone). Nothing was run.

What each test reads: every test scores a recording built from `../26/fixtures/eval/run.json` with the installed
`skills/deepbuild/SKILL.md` as its skill text and the `tools/list` of a live `deep mcp` as its tools, by
`node scripts/agent-eval.mjs score <file>`, and reads the exit code and the last stdout line's `outcome` and `reasons`
codes. The clean run and the unnamed-tool run expect exit 0, PASS and no reasons; each wrong run expects exit 1, FAIL
and its reason code among the reasons.
