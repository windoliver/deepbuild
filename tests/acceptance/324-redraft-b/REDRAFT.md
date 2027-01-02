# #324 blind redraft b: criteria 1, 3, 4 and 5

A fresh draft of four criteria from issue #324's own words, as the design reads at `1965ab4fbd`. Criterion 2
(`../324/plan.test.ts`) is not redrafted here. Nothing here was run.

## What I read

- Issues #324 and #1833, title and body only.
- `AGENTS.md`, `GLOSSARY.md`, and `docs/technical-design.md`: An agent says it's done, Checks for work beyond code, How
  it installs, Dogfooding, and the lines elsewhere on watch-only, approval, and adding a dependency or a top-level folder.
- The frozen `tests/acceptance/324/` (README, helpers, fixture agent, the four test files), not its `BASE-FAILURE.txt`.
- How other suites drive a surface: `83/redraft-1833/` (REDRAFT, `approval.ts`, part of `line.test.ts`), `3466/`
  (helpers, twins, part of one test), `1832/README.md` for the line form, `docs/parallel-proof.md` on `lane.json`.
- Product source, for how a surface is called and for the lines the wrong programs change: in `packages/hub/src`,
  `approved-spec.ts`, `box.ts`, `ask-tasks.ts`, `scope.ts`, and parts of `server.ts`, `stop-reply.ts`, `stop-judging.ts`,
  `core.ts` and `standing.ts`; `packages/gate/src/size.ts`; the schema `claim.sized@1`; deep-hook's default rules. No
  expected value comes from them.

## The starting state, and why the design asks for it

Every scenario starts on a machine where you trusted the repo and approved its checks.

- **Why.** Three of the criteria need a stop that is sent back. How it installs says "The hooks start watch-only, so no
  verdict blocks and no stop is held until you approve something, such as a repo's drafted checks", and #1833's first
  criterion says "no stop is held and no verdict blocks until the user approves a repo's checks". In a repo nobody
  approved, a correct hub sends nothing back. Trusting a project approves none of its checks. Criterion 3 names no
  send-back; it starts from the same state so that the suite has one.
- **How it is reached** (`openApprovedRepo` in `approved.ts`). The repo holds a drafted `.deepbuild/done.yaml` whose done
  claim lists `lint` and `unit`. You trust the project. You say "stop checking lint in repo" to the box, and answer its
  card with `deep inbox answer <ask> apply`. The box writes the file, and you commit it, as its card asks. The session
  starts after that commit, so its base holds the approved checks and its change holds only the agent's work. The approval
  takes a check out because the box's one sentence about a repo's checks does that. Any step that doesn't happen is
  `BLOCKED`.

The rest of the world is the frozen suite's: 20 accepted features of 17 lines over 3 files, then 15 newer fixes of 400
lines; the handed definition, kind and plan; Claude Code played through the real deep-hook.

| Scenario | What its session starts from |
|---|---|
| Criterion 1 | You typed the auth change; its plan names all six files the agent touches, so only the size is over |
| Criterion 3 | The same change; its plan names `dayjs` and no new folder |
| Criterion 4 | The same change; its plan names `src/auth.js` alone. The checks load `src/auth.js`, which loads `src/clock.js`; nothing loads `src/billing.js` |
| Criterion 5 | The repo holds the figure as `figures/revenue.json`. You first asked how it looks, which opens no task, and the session drew it with its own `deep show`. You then asked to relabel the y axis. The definition's check reads the axis's words from the file, fails at the base and passes once relabeled. So the checks pass and only the extra changes are left |

## Criteria

| ID | Surface | Expected value | Wrong program |
|---|---|---|---|
| `#324.5829869b` (1) | The Stop hook's reply through deep-hook; `ask.created` and `verdict.made` in the record | 182 lines added (184 with those removed) against a usual 17: the first stop is sent back with both numbers and "cut it to what the issue needs, or say why each part is needed", with no taste call yet; the second isn't, and exactly one taste call names a module under `src/rules/`; no verdict is FAIL | `usual-of-every-kind`: the usual size is the median of the last 20 changes of any kind, 400 lines |
| `#324.c3d7daec` (3) | The claim's record after the stop | `left-pad` with `package.json` (or the Edit's ID), in a list without the planned `dayjs`; `vendor` with `vendor/pad.js` (or the Write's ID) | `folder-without-its-origin`: the folder is listed with its own name as its origin |
| `#324.a94619b4` (4) | The claim's record, the Stop hook's reply, `ask.created` | `src/billing.js` in a list without `src/auth.js` and `src/clock.js`; the first stop is sent back naming it and not `src/clock.js`, with no taste call yet; the second isn't, and exactly one taste call names it and holds the line it gained | `reached-file-listed`: a file a check loads is listed too |
| `#324.96d43bd6` (5) | The same, after the session's own `deep show` of the changed figure | `series-revenue`, `series-cost` and `legend` in one list without `axis-y`; the first stop is sent back naming the three and not `axis-y`, with no taste call yet; the second isn't sent back for them, and exactly one taste call names the three and not `axis-y`; no verdict is FAIL | `planned-item-listed`: an item the plan names is listed unless the plan is marked large |

The frozen suite plants no wrong program, so all four are new, each one line in the line form.

## Readings

1. **Ten times the usual size** is at least ten times the usual lines: 182 against 17. No module has 17 lines, so a 17
   in the reply can only be the usual size. Either count of the change's lines is accepted.
2. **The second stop changes nothing.** The design's words are "cut it to what the issue needs, or say why each part is
   needed"; the agent says why, with no call in between, and stops again in the same turn with `stop_hook_active: true`,
   as Claude Code sends it after a send-back. The change is then "still over".
3. **Once, and one.** One stop is sent back and the next isn't; exactly one taste call is there after the second. There is
   no third stop: Claude Code makes one only after a new prompt, which opens another task or is only a question.
4. **Listed in the claim** is read from the record after the work began, in the events that name the task or its claim,
   other than prompts, tool calls and runs. The design names no event or field, so only structure is read. A list is an
   array; an object that names one file alone is not one.
5. **Where it came from** is the file that brought it, or the ID of the call that wrote that file.
6. **With the diff**: the taste call's own data holds the line the file gained.
7. **The relabeled axis is never listed**: `axis-y` is in neither the send-back nor the taste call, and the claim has a list
   of the three without it. The requirement's text doesn't hold the ID, so a reply that quotes it can't be mistaken for a
   listing; the plan is what names `axis-y`.
8. **Never FAIL for size alone** is read only on a claim whose own checks ran and passed. Otherwise the test is `BLOCKED`.

## The form of an unmet expectation

Changed after the draft: an expectation that is not met now ends its test with an `AssertionError`, raised by `expectThat` in
`approved.ts`. Before, it was the plain `Error` of the frozen `must`. Every `BLOCKED:` line stays on `must` and stays a plain
`Error`. No expectation changed: each condition and message is as it was. Nothing was run.

## Not run

Everything: the tests, the type check, the lints, the four wrong programs and the merge base. To run it, as the frozen suite
needs (workspaces, `deep-hook` and `deep-show` built):

```sh
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/324-redraft-b --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/324-redraft-b/tsconfig.json
```

## Open for whoever lands it

- `twinsOf` in `scripts/proof-runs.mjs` reads only the `twins.json` of a test's first folder, so this draft has its own,
  `tests/acceptance/324-redraft-b/`, where the proof's before lane finds its `twins.json` and `twins/`.
- While looking for how a stop's reply is built, I saw that `stop-reply.ts` measures size only when the stop's lane doesn't
  say its snapshot is unchanged. I didn't follow it further, and the tests keep the design's order. If the second stop
  brings no taste call, look there first.
