# #324, blind redraft a: criteria 1, 3, 4 and 5

A fresh draft of four of #324's criteria. Criterion 2 (`plan.test.ts`) is not part of it. It imports the frozen folder's
`helpers.ts` and, through it, `fixtures/agent.mjs`; no existing file is changed. The folder sits beside `324/`, since the
proof tool reads `twins.json` only at a top-level acceptance folder.

## What was read

- Issues #324 and #1833, title and body only.
- AGENTS.md, GLOSSARY.md, and in docs/technical-design.md the sections the two issues link, with Dogfooding.
- The frozen `tests/acceptance/324/`, and for how a surface is driven: 19-redraft-2073, 83 with its redraft folders, 1723,
  1724 and its redraft, 1832's README, 1998, 3466, 5368, and the layout of 1064's and 1015's redraft folders.
- Product source, for how a surface is called and where a wrong program goes: in packages/hub/src the files `scope.ts`,
  `server.ts`, `stop-reply.ts`, `stop-judging.ts`, `gate-runner.ts`, `approved-spec.ts`, `box.ts`, `hub-control.ts`,
  `doc-checks.ts` and `ask-tasks.ts`; `packages/gate/src/size.ts`; `packages/evidence/src/helper.ts`; the default rules;
  and in scripts/ how lanes, twins and test binaries are found.
- docs/canvas-primitives.md on check input, docs/parallel-proof.md on lanes and twins.

Seen by accident: a search for the frozen folder's name also printed lines of docs/evidence/22 and docs/evidence/1861 that
list the frozen size, unreached and figure tests as failing in old runs. They gave no reasons, and nothing here rests on
them.

## Where each scenario starts

All of them start from a repo whose checks you approved, reached this way (`world.ts`):

1. The frozen helper's repo: 20 accepted features of 17 lines over 3 files, then 15 accepted fixes of 400 lines.
2. Its drafted `.deepbuild/done.yaml` is committed with two checks on done, unit and lint, and the project is trusted.
3. The hub starts. You say "stop checking lint in repo" in the box, and answer its ask `apply` with `deep inbox answer`.
4. The hub writes the approved file, which you commit. That commit is the task's base.

The design asks for it: hooks start watch-only, and no stop is held until you approve something, such as a repo's drafted
checks (#1833, "How it installs"). A send-back needs a held stop. Trust alone is not that approval. The approved file is
committed because the design has `deep` write it for you to commit, and an uncommitted one would be a changed file of the
task's own.

| Test | Beyond that start |
|---|---|
| size, outside, unreached | Expired tokens are accepted, and the unit check and R1's drafted check both fail |
| figure | The code is already right. The session drew the revenue figure with `deep show` before the task was typed |

## The criteria

| Criterion | Surface | Expected | Wrong program |
|---|---|---|---|
| AC1 `#324.5829869b`, two tests | The Stop hook's reply, `ask.created` and `verdict.made` in the record | 192 lines added against a usual 17: the first stop is sent back with both numbers and the design's sentence; the next stop is not, and one taste call shows the biggest additions; a third stop adds neither; no verdict is FAIL | `size-sent-back-every-stop` |
| AC3 `#324.c3d7daec` | The claim's events in the record | left-pad is listed with package.json or the Edit's ID, `vendor` with vendor/pad.js or the Write's ID; dayjs, which the plan names, is not listed | `brought-with-no-origin` |
| AC4 `#324.a94619b4` | The claim's events, the Stop hook's reply, `ask.created` | src/billing.js is listed without src/auth.js (planned) or src/clock.js (loaded by the checks), sent back once, then is one taste call holding the line it gained | `reached-files-listed` |
| AC5 `#324.96d43bd6` | `deep show`, the claim's events, the Stop hook's reply, `ask.created`, `verdict.made` | series-revenue, series-cost and legend are listed by ID without axis-y, sent back once, then are one taste call without axis-y; no verdict is FAIL | `planned-item-listed` |

The two AC1 tests are the two answers the send-back's sentence offers: say why each part is needed, with nothing changed,
and cut some of it while staying over.

## Readings of unclear words

- **The numbers.** The change's lines, as added or as added plus removed, and the repo's usual lines. Both forms pass.
- **Once.** A later stop may be sent back for something else, but not with the size sentence, or not for the same file or
  items.
- **Still over.** It holds at the next stop whether or not the agent changed anything, since "say why each part is needed"
  is one of the two answers asked for.
- **Listed in the claim.** In any event of the record that names the claim or its task, apart from the session's own calls
  and the check runs. The event's kind and field names are left open.
- **Where it came from.** The file that brought it in, or the ID of the tool call that did.
- **Reaches.** A file a requirement's or the repo's check loads while it runs. AC4 first requires those runs to have ended
  before the first stop's reply, and is BLOCKED otherwise.
- **With the diff.** The taste call's own data holds the added line. A bare reference to a stored diff does not pass.
- **A figure claim.** R1 is checked by `document.validate` on the figure, which passes before and after, so only the extra
  changes are over. R1's words name axis-y and none of the extra items.

## Form of an unmet expectation

An expectation that is not met now ends its test with an `AssertionError`, raised by `expectThat` in `world.ts`, where it was
a plain `Error` from the frozen `must`. Every `BLOCKED:` precondition stays on `must`. No expectation changed: conditions and
messages are as they were. Nothing was run after this change.

## Not run

Everything. No test, build, type check, lint or ratchet was run, on the base or with a wrong program planted. By reading
alone, each planted `find` line matches exactly once in its file at 1965ab4fbd.

One thing to look at when the first AC1 test runs: `stop-reply.ts` seems to take no size reading at a stop whose tree
equals the last claim's. If so, the agent that only says why gets no taste call, and that test fails where the issue and
the design ask for one. AC4 and AC5 also change nothing before their second stop, so they would fail the same way. The
expected values stay as the issue words them.
