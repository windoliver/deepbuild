# Second blind redraft of #6110's suite

Base `84488eae98`: PR #6112's head (the change for #6061) plus the first blind draft, `tests/acceptance/6110/`, and no
implementation of #6110. Written by a job that saw only the issue, the design and that base.

## The dispute

A run of the first draft failed both tests at setup, before any criterion was read:

```
AssertionError: #67's `deep workspace new Client report` makes the workspace: exit 0, stdout "Made the workspace Client report as Clientreportc6c18ae5, in ~/…/clientreport-eed84479.\n", stderr ""
 ❯ must tests/acceptance/1332/helpers.ts:397
 ❯ World.open tests/acceptance/1347/helpers.ts:176
```

and `node scripts/wait-ratchet.mjs` flagged `tests/acceptance/6110/world.ts:38:22` (a timer with no `// deadline:` mark).

## What was read

The issue; `AGENTS.md`; `GLOSSARY.md`; `docs/adr/0108-a-held-change-only-you-can-clear.md`; the first draft (all of
`tests/acceptance/6110/`); `tests/acceptance/6061/` (`world.ts`, `BASE-RUN.txt`, `lane.json`, `tsconfig.json`);
`tests/acceptance/1347/helpers.ts`; `tests/acceptance/1347-redraft-1812/` (`helpers.ts`, `REDRAFT.md`, `BASE-RESULTS.txt`,
`tsconfig.json`); `tests/acceptance/1332/helpers.ts` (`must`, `issueOf`, `rowsOf`); at the base
`packages/hub/src/workspace-command.ts` (usage and the `--json` switch), `packages/hub/src/work.ts` (`settleSpace`, the
`work.state` writes), `packages/hub/src/landing-judge.ts` (`judgeTask`), and the twins' target lines in
`packages/checks-command/src/listing.ts`, `packages/gate/src/claim.ts` and `packages/gate/src/checkouts.ts`.

## Why the first draft fails

1. **The world.** The first draft built on `../1347/helpers.ts`, whose `World.open` reads `deep workspace new <topic>`'s
   stdout as JSON. Since #1812 `deep workspace` prints a sentence and prints its result as one line of JSON only with
   `--json` last (`workspace-command.ts`: `const json = args.at(-1) === '--json'`). The base printed the sentence, so
   `space.json` was null and the world threw at its own `must`. #1347's own suite was redrafted for this as
   `tests/acceptance/1347-redraft-1812/`, whose `World` passes `--json` to `deep workspace new` and `deep workspace task`
   and is otherwise the same world. The failure is the world's, not a criterion's, and not the base's behaviour for #6110.
2. **The wait ratchet.** `hubFrom`'s 120 s timer only bounds the wait for the hub's ready line, but carried no
   `// deadline: <why>` mark, as `tests/acceptance/6061/world.ts`'s same timer does.

## What changed

- `world.ts` imports `World`, `deliverable`, `requirement`, `taskCheck`, `waitUntil`, `MIN` and the types from
  `../1347-redraft-1812/helpers.ts` in place of `../1347/helpers.ts`. Nothing in either helper file is edited.
- `hubFrom`'s timer carries `// deadline: a hub that neither says it is ready nor exits under this machine's load`.
- `newestState` reads a `work.state`'s task with #1332's `issueOf` (a number or `#n` string), as #6061's world does, in
  place of `data.issue === n`, so a row naming its task as a string still reads.
- The clock task's check is the same `node -e` line without a `#!/bin/sh` first line, as #6061's clock check is.
- The two requirements are built by one expression; the held task keeps #1347's own `node --test` check.
- `tsconfig.json` includes `../1347-redraft-1812/helpers.ts` and `../1347/forge.ts` (which that helper imports).
- The tests are the first draft's, unchanged but for " (redraft 2)" at the end of each title. Twins are the first
  draft's; each `find` was checked to match exactly once at the base.

## Not run

No build, vitest or hub test was run by this job (they need a coordinator GO). `node scripts/wait-ratchet.mjs` was run:
it flags only the first draft's `tests/acceptance/6110/world.ts:38:22`, nothing in this folder. `tsc` on this folder's
`tsconfig.json` was not run.
