# Second blind redraft of #1156's fast tests, under #1813's Scope

This folder stands in for `tests/acceptance/1156/redraft/fast.test.ts`. It keeps all seven of #1156's criteria with the same IDs and the same describe and it titles. It changes one thing: how the tests judge the line an agent gets when a call is held, which now follows #1813's Scope.

## The owner's ruling

The repository owner approved a second blind redraft of #1156's fast tests. Their words, given 2026-11-29: "Approve redraft". They were answering the question "PR 3785: approve a second blind redraft of #1156's fast tests?"

## Why a second redraft

The first redraft, `../1156/redraft/`, pins the bare handle `ask:<id>` in the hook's reply to a held push (`heldProblems` in its `helpers.ts`: "the hook's reply must name its ask ask:<id>"). #1813 landed after it and changes that line:

- "you" means the agent, and the person is called "the person";
- a line that waits on an answer names the ask's address (#1460's `ask/<id>`), which a terminal can open;
- the ask's question comes first and its ID comes last.

A reply that follows #1813 can name `deepbuild://ask/<id>` and never write `ask:<id>`, so the first redraft would fail a correct change. #1813's Scope says a string a blind suite pins moves only through that suite's blind redraft. This is that redraft.

## Inputs

- Issue #1156, body only (`gh issue view 1156`), updatedAt `2026-11-23T01:22:54Z`: Scope, the amendment of 2026-11-22, the seven criteria, Proof.
- Issue #1813, body only (`gh issue view 1813`), updatedAt `2026-11-28T05:35:26Z`: Scope (and the criteria, read as context).
- `node scripts/design-section.mjs --issue 1813` (An ask, and your answer getting back; What each agent gives us). `AGENTS.md`, `GLOSSARY.md`.
- The base `7411428fa` (origin/main), read only to learn the surface shapes: `packages/hub/src/holds.ts` (the held lines), `packages/hub/src/rows.ts` and `packages/hub/src/channels.ts` (the address `ask/<id>` and `deepbuild://ask/<id>`), `packages/cli/src/main.ts` (`deep open <address>`), `packages/hub/src/plant.ts`, `packages/record/src/trust.ts`, `scripts/twins-lint.mjs`, `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`), `scripts/lanes-lists.mjs` (`LANE_FILE`, `redrafted`).
- `../1156/` (README, helpers, fast test, twins.json, twins/, fixtures/) and `../1156/redraft/` (README, helpers, fast test, BASE-FAILURE.txt, tsconfig), all left unchanged. The README shape follows `../111/redraft-3178/README.md`.

## How to run

The setup is the same as `../1156/redraft/README.md`, How to run: macOS, Node 24, the Rust toolchain, `cc` and `codesign`, with the workspaces and `deep-hook` built.

```sh
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/1156-redraft-1813 --reporter=verbose
npx tsc --noEmit -p tests/acceptance/1156-redraft-1813
```

The run builds one world and one session, as the first redraft does. It starts hubs, pads the record with 1,000,000 events (about 1.4 GB under `/tmp/dh1156r-*`) and builds the pre-#1097 deep-hook under `target/base-1156/`. It takes longer than 10 minutes.

- **Proof files.** The first redraft writes its files to `/tmp/deep-1156-redraft-proof/`, and its `report.json` there uses the first redraft's judge. This folder also writes its own `hook-replies.json` and `report.json`, from its own judge, to `/tmp/deep-1156-redraft-1813-proof/`.
- **No `lane.json`.** The first redraft has none and runs in the unit lane's parallel block. This folder makes the same use of the machine, so it can run beside other files and needs none.
- **Lanes.** Mapping `tests/acceptance/1156/redraft/fast.test.ts` to this folder in `scripts/lanes-lists.mjs`'s `redrafted` is left to the lanes. Running both folders at once would build two worlds and double the disk use.

## What changed from the first redraft

`fast.test.ts` is the first redraft's file with its comments removed. Its tests are the same, with two changes:

- the world comes from `checkpointUnder1813`;
- every `stepsOf` is replaced by `stepsUnder1813`.

All the other readings, the world, the session and the wrong programs are imported unchanged from `../1156/redraft/helpers.ts`.

`helpers.ts` adds its own judge of the held line (`heldLineProblems`) and the readings that call it (`heldCallProblems`, `heldOriginProblems`, `stepsUnder1813`). The held-call readings copy the first redraft's checks for the ask, the plan and the target, because those helpers aren't exported. The judge reads the hook's reply to each held push (`git push origin main`, and the push to the README's URL) against that push's `ask.created` row:

1. The reply names the ask by its ID. The address holds the ID, so naming the address counts. The bare handle `ask:<id>` is not required.
2. The reply names the ask's address `ask/<id>`, with or without `deepbuild://`. The ID alone fails this check.
3. The ask's question, as its `ask.created` row holds it, appears before the first mention of the ID.
4. The last mention of the ID ends its line. Only closing punctuation or quotes may follow it.
5. The reply holds none of "your answer(s)", "you said" or "once you say". These are #1813's own examples of "you" meaning the person.
6. The reply says "the person", since a line that waits on an answer says the person gives it.

**AC7** reads `stepsUnder1813`. So its report judge reads the same held-reply problems as AC3. The first redraft's `reportOf`, `reportProblems` and `reportByProblems` judge steps, not lines, so they are reused unchanged.

| Criterion | Test | Wrong program it must fail on |
|---|---|---|
| AC1 `#1156.db084f91` | main | the pre-#1097 deep-hook, planted in the AC1 wrong-program test; no twin |
| AC1 | (wrong program) old reader | itself |
| AC2 `#1156.ab43aba4` | main | twin `stages-without-copy` |
| AC2 | (wrong program) copy-less stager | `DEEP_HUB_PLANT=stages-without-copy` |
| AC3 `#1156.4ce23e29` | main | **the merge base**: its held line names `ask:<id>`, not the address, doesn't lead with the question, puts "Once you say yes, run the same call again." after the ID and never says "the person"; the all-`repo` matcher in the AC3 wrong-program test |
| AC3 | (wrong program) all-`repo` matcher | itself |
| AC4 `#1156.5a63f2db` | main | none apart from #1156's merge base (the first redraft's Ambiguities 3) |
| AC4 | four wrong-program tests | the base's `answer-on-token` and `signature-covers-anything` plants, as in the first redraft |
| AC5 `#1156.42037a34` | main | twin `env-loads-by-value` |
| AC5 | (wrong program) by-value environment | `DEEP_HUB_PLANT=env-loads-by-value` |
| AC6 `#1156.e1b9237a` | main | twin `trust-read-per-call` |
| AC6 | (wrong program) per-call trust reader | `../1156/fixtures/core.mjs per-call` |
| AC7 `#1156.281bd100` | main | **the merge base**, through AC3's held-reply problems |
| AC7 | (wrong program) problems-only report | `reportByProblems` |

## Twins

`twins.json` reuses three of #1156's four twins, the ones still active (see the table above for which criterion each covers).

The lane reads twins only from a suite's own folder (`proof-runs.mjs`, `twinsOf`). The twins lint takes only the line form (`twins/<name>/lines.json`), and `../1156/twins/` holds whole files. So the three twins are rewritten here as line edits of the base:

- `stages-without-copy` and `env-loads-by-value` (`packages/hub/src/plant.ts`): `plantOf` and `activePlant` fall back to the twin's plant when `DEEP_HUB_PLANT` is unset. #1156's twins forced the plant whatever the variable said. Here a test that sets the variable keeps its own plant.
- `trust-read-per-call` (`packages/record/src/trust.ts`): `trusted` drops the in-memory answer and reads the record on every call, as #1156's twin did.

Each edit matches exactly once on the base. With each twin laid over a copy of `packages/`, `tsc --noEmit` on `packages/hub` and `packages/record` gives the same errors as the clean copy. Those errors come from `adapters/`, which the copy leaves out. The twins themselves were not run through the lanes.

`proceed-covers-turn` is dropped. With no proceed in the session it no longer changes anything this suite reads (first redraft, Ambiguities 3).

**Criteria with no wrong program apart from #1156's merge base:**

- AC1's main test has the old reader, run inside its wrong-program test, and no twin.
- AC3 and AC7 fail on the merge base itself.
- AC4's main test has none.

## Readings

1. **"Its ID goes last."** Read as: the ask's last mention ends the line that holds it. The address counts as a mention, since it ends in the ID. A reply that names the address and then tells the agent to run the call again fails this. #1813 says "as `deep inbox` prints it", and that puts the ID last.
2. **"The question leads."** Read as: the question comes before the ID. A fixed prefix such as "DeepBuild is holding this:" may come before the question.
3. **"The person".** The reply must use these words. #1813's Scope names the person "the person" in every line sent to an agent.
4. **Only held lines are judged.** AC1's denials and the line about the 10 s hold after the person's yes are not judged. Neither waits on an answer, and the session runs its retry after the hold is over.

## On the base

13 tests pass and 4 fail (`BASE-RESULTS.txt`), all on the held-line judge.

The base's reply to both held pushes reads:

> DeepBuild denied this (guard push-needs-ask): no request you typed in this thread names it. DeepBuild is holding this: \`<push>\` needs your authority and waits for ask:&lt;id&gt;. Once you say yes, run the same call again.

It fails checks 2, 3, 4, 5 ("Once you say") and 6 for each push.

- **AC3:** both tests fail. The wrong-program test's own assertion, that the matcher fails naming the URL, passes. What fails is its "the same check passes" assertion.
- **AC7:** both tests fail, because the report reads both push steps as FAIL. In the wrong-program test, the problems-only report still fails on every step, as it must. What fails is its "the same check passes on the run's report" assertion.

That line also says "you typed" and "your authority" about the person. #1813's Scope rules that out, but its first criterion lists only "your answer", "you said" and "once you say", so check 5 judges just those three.

Check 3 needs the `ask.created` question word for word. On the base, the reply holds "\`<push>\` needs your authority" and not the question, "Run \`<push>\`? It pushes, and no request in this thread names that."

## Files

- `fast.test.ts`: the seven criteria's tests, with the same titles as `../1156/redraft/fast.test.ts`.
- `helpers.ts`: the held-line judge, the steps under #1813 and the checkpoint that writes this folder's proof.
- `tsconfig.json`: the type check, as the first redraft's, one level shallower.
- `twins.json`, `twins/*/lines.json`: the three twins.
- `BASE-RESULTS.txt`: the run on the base `7411428fa`, the type check and the twins lint.
