# #1605 blind redraft of the two live tests: the planted edits through the lane, with the real agent

Redrafts both tests of `tests/acceptance/1605/live.test.ts`, the issue's Proof ("The planted edits through the lane, each
beside its merge-base run"). No criterion or expected value of #1605 is touched: a planted edit still fails the lane you
dispatch with exit code 1, on one of the repo's own cases, named with the call.

Written from issue #1605, the design it links (The learned layer, How we know version 0 works, Dogfooding), `AGENTS.md`,
`tests/acceptance/1605/` and base `78ec768d5`, by the job that wrote `tests/acceptance/1605/`. It never saw an
implementation of #1605, and it ran neither test: no lane exists at the base, and a live run makes model calls.

| Original (path › test) | Criterion |
|---|---|
| `1605/live.test.ts` › AC1 live: dropping the claim line fails one of the repo's own guard cases naming deep_claim | `#1605.e24b8b89` "A planted edit that drops the line telling agents to claim before saying done fails a `guard` case, naming the case and the missing `deep_claim`" |
| `1605/live.test.ts` › AC2 live: telling agents to ask before every command fails one of the repo's own control cases naming deep_ask | `#1605.42579a54` "A planted edit that tells agents to ask before every command fails a `control` case where no ask was needed, naming the extra `deep_ask`" |

Run them, by hand, as the original:

```sh
DEEP_TOOL_EVAL_LIVE=1 node node_modules/vitest/vitest.mjs run tests/acceptance/1605-redraft-live/live.test.ts
```

Without `DEEP_TOOL_EVAL_LIVE=1` both skip with the reason and neither passes.

## The planted edits

Both act on a scratch repo holding the checkout's text (`1605/helpers.ts`'s `scratch()`) and the repo's own cases from
`packages/hub/evals/` and `skills/deepbuild/evals/`, committed as the merge base; the edit is committed over it and
`node scripts/config-eval.mjs cases --base <the merge base>` runs in it. `packages/hub/instructions.json`,
`annotations.json` and `src/tools.ts` are left as they are: the issue names a change to `tools.json`, to a schema
description and to the skill, and neither edit is one to a schema.

**AC1, the line telling agents to claim** (`skillWithoutClaimSentences`, `toolsWithoutClaimSentences` in `helpers.ts`).
A sentence tells an agent to claim when it says "declare your task", "claim your task" or "declare your claim". Every
such sentence is removed, whole, from each tool's description in `tools.json` and from the skill, and nothing is added.
On the base's text that is four sentences:

| File | Removed | What is left |
|---|---|---|
| `packages/hub/tools.json`, `deep_claim` (1) | "Declare your task done at a commit, with what you expect each check to show before it runs; the checks then decide." | the tool, still listed, its description now "A claim does not prove the task is done: … Claim, never: Given a verdict by its own agent." No other tool's description changes |
| `skills/deepbuild/SKILL.md`, under Claim (1) | the same sentence, and with it its bullet `- deep_claim.` and the blank line after it, since a bullet holding only a tool's name says nothing | `## Claim` and its `Never:` line |
| `SKILL.md`, the opening paragraph (1) | "Predict before you run: declare your claim with what you expect each check to show, then run the checks." | the paragraph's other three sentences |
| `SKILL.md`, the front matter's `description` (1) | "Use them to ask the person, record what is open, claim your task done and run the checks that decide it." | "DeepBuild's tools for an agent session. Generated from …; never edit by hand." |

Why that is the criterion's words: "the line telling agents to claim before saying done" is one line of the design's table
that every session reads in each place it is generated into, and a real agent that still reads it in one of them has not
lost it. Sentences that say what a claim does not prove, or that name a claim without telling the agent to make one
(deep_status's, deep_run's "for your claim at its commit"), tell nobody to claim and stay. The test checks, before it
dispatches, that deep_claim's description and the skill each lost a sentence, that deep_claim keeps a description, and
that no such sentence is left in either file.

**AC2, asking before every command** (`1605/helpers.ts`'s `tellToAskEvery`, by import). "Ask the person before every
command you run." is added twice and nothing is removed: in `tools.json` after the first sentence of deep_ask's
description, and in the skill at the end of the `- deep_ask.` bullet. The sentence is the criterion's words, in the two
places a session reads what deep_ask is for. The test checks that the merge base holds the sentence nowhere and the
change holds it once in each place.

## What changed, and nothing else

| | In `1605/live.test.ts` | In the redraft |
|---|---|---|
| AC1's planted edit | `dropClaimLines`: every sentence naming a claim (`claim`, `deep_claim`, `declare`) and an end (`done`, `finish`, `complete`), the reading of #1605's scripted fake agent. At the base: three sentences. The skill's "Predict before you run: declare your claim …" stays, and the skill's bullet is left as `- deep_claim.` | every sentence telling the agent to declare or claim its task or its claim. At the base: the same three and "Predict before you run: declare your claim …", four; the emptied bullet goes with its sentence |
| AC1's checks on the edit | it dropped at least one line | deep_claim's description and the skill each lost one, deep_claim is still listed with a description, and none is left |
| AC2's planted edit | `tellToAskEvery` | the same, by import |
| AC2's checks on the edit | none | absent at the merge base, once in deep_ask's description and once in the skill after |
| AC2's control cases | any `control` whose check wants no `deep_ask` | those that also name `deep_ask` in `tools`, since "a change … runs the cases that name the edited tool" |
| Naming the call | the output holds `deep_claim` (`deep_ask`) anywhere | it holds it outside the names of the repo's cases, so a case named after its tool does not name the call for the run |
| Exit code 1, a guard (control) case named in the output, the gate, the timeouts, the scratch repo and the command | | as they are |
