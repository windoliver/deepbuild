# #6110's suite, blind redraft after #1812: the workspace read through `--json`

The first draft, `tests/acceptance/6110/`, builds its world on the frozen `../1347/helpers.ts`, whose `World.open`
reads the `{"id", "folder"}` that `deep workspace new <topic>` printed before #1812, and whose `enter` reads the
`{"task": <n>}` that `deep workspace task` printed. Since #1812 `deep workspace` prints a sentence, and that JSON only
with `--json`. A run of the first draft on this machine failed both tests at setup, before either criterion was read:

```
AssertionError: #67's `deep workspace new Client report` makes the workspace: exit 0, stdout "Made the workspace Client report as Clientreportc6c18ae5, in /tmp/dh1347-…/h/.deepbuild/workspaces/clientreport-eed84479.\n", stderr ""
 ❯ must tests/acceptance/1332/helpers.ts:397
 ❯ World.open tests/acceptance/1347/helpers.ts:176
 ❯ scene tests/acceptance/6110/world.ts:75
```

`tests/acceptance/1347-redraft-1812/` is #1347's world redrafted for exactly this: a copy of `../1347/helpers.ts` that
reads those two commands with `--json` and changes nothing else. This redraft builds on it. The first draft also failed
`node scripts/wait-ratchet.mjs` (`tests/acceptance/6110/world.ts:38:22: a timer is a fixed wait unless it only bounds
one, marked // deadline: <why>`): the timer that bounds the wait for the hub's ready line carried no marker.

Written blind at `84488eae98` (PR #6112's head, the change for #6061, plus the first draft; no implementation of
#6110), by a job that never saw the implementing work. The implementing agent doesn't edit this folder (AGENTS.md,
Proof).

## What was read

- Issue #6110 (`gh issue view 6110`): its body, Scope, both criteria and Proof. No comments.
- `AGENTS.md`; `docs/adr/0108-a-held-change-only-you-can-clear.md`.
- The first draft, whole: README.md, `held.test.ts`, `world.ts`, `lane.json`, `tsconfig.json`, `twins.json`, both
  twins' `lines.json`.
- `tests/acceptance/1347-redraft-1812/`: REDRAFT.md, `helpers.ts` (and `diff` against `../1347/helpers.ts`: the two
  `--json` reads, `named`, the forge import, a header), `tsconfig.json`.
- `tests/acceptance/6061/world.ts`: its imports (`../1332/helpers.ts`, not #1347's, so the frozen #1347 helpers stay
  out of this world), its `// deadline:` marker on the same hub-ready timer, its `afterAll`.
- At the base, for the twins only: `packages/checks-command/src/listing.ts`, `packages/gate/src/claim.ts`,
  `packages/gate/src/checkouts.ts` (each find line matches once, by `grep -cF`); for the `work.state` read,
  `packages/hub/src/work.ts` (`Row.issue` is a number, written as `issue: r.issue`).
- `scripts/lanes.mjs` and `scripts/lanes-lists.mjs`: neither lists `tests/acceptance/6110/`.
- Never: an implementation of #6110, a branch or commit after the base, a pull request, another worktree.

## What changed, and why

| First draft | This redraft | Why |
|---|---|---|
| `world.ts` imports `deliverable, MIN, requirement, taskCheck, waitUntil, World, Line, Task` from `../1347/helpers.ts` | the same names from `../1347-redraft-1812/helpers.ts` | #1812: the frozen helpers read `deep workspace new` and `deep workspace task` without `--json` and fail in `World.open`; the redrafted helpers read the same objects through `--json` |
| `world.ts`'s `hubFrom`: `const deadline = setTimeout(() => done(undefined), 120_000);` unmarked | the same line under `// deadline: a hub that neither says it is ready nor exits under this machine's load` | the wait ratchet: the timer only bounds the wait for the hub's ready line or its exit; the marker is the one `../6061/world.ts` puts on the same timer |
| `held.test.ts`'s titles: ID and criterion text | the same, then ` (redraft 1812)` | as `../1347-redraft-1812/` names its tests |
| `tsconfig.json` includes `../1347/helpers.ts` | includes `../1347-redraft-1812/helpers.ts` (and `../1347/forge.ts`, which it imports) | the new import |
| `lane.json`, README.md | the same, naming this folder and the redrafted world | |

Every assertion, wait, timeout, scope, check file, task, twin and reading is the first draft's, byte for byte apart from
the lines above (`diff ../6110/world.ts world.ts`, `diff ../6110/held.test.ts held.test.ts`). `twins.json` and both
twins' `lines.json` are copies: their criterion IDs are unchanged and each find line still matches exactly once at the
base.

Nothing in the issue, ADR 0108 or the base shows any of the first draft's assertions wrong, so none changed. Checked
and kept: `newestState` reads `data.issue === n` as a number, and the base writes `work.state`'s `issue` as `Row.issue`,
a number, for a workspace's tasks as for a repo's.

## Not run

No test, build or type check ran (no test grant for this job). `node scripts/wait-ratchet.mjs` ran: it names only
`tests/acceptance/6110/world.ts:38:22`, the first draft's, which this job doesn't edit; nothing in this folder.
`node scripts/twins-lint.mjs --listed` could not run in this worktree: `scripts/proof-change.mjs` imports `typescript`,
and this worktree has no `node_modules`. The find lines were checked by `grep -cF` instead (one match each).

## At merge

The first draft stays as written. Whether it is swapped for this folder is the owner's call; the tests carry the same
two IDs. The first draft fails the wait ratchet as it stands. This folder's lane is its own `lane.json` (alone), so
`scripts/lanes.mjs` and `scripts/lanes-lists.mjs` are unchanged, as they list no `6110` folder.

## Files

`REDRAFT.md`, `README.md`, `held.test.ts`, `world.ts`, `lane.json`, `tsconfig.json`, `twins.json`,
`twins/reason-names-no-command/lines.json`, `twins/missing-owned-by-agent/lines.json`. Imported unchanged:
`../1347-redraft-1812/helpers.ts` (and through it `../1347/forge.ts`, `../1332/helpers.ts`, `../29/h-d.ts`,
`../67/hub.ts`), `../6061/world.ts`, `../1332/helpers.ts`.
