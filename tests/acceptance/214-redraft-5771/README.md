# #214's Gray-Scott and picture tests at #5771's load units

**Not a blind redraft.** Written for #5771 by the session that changed the load units, which had read `214-redraft-5773` and the programs it uses. It adds cases beside the old ones and edits none of them.

Since #5771 (`docs/adr/0113-loads-in-the-fuel.md`) a scalar load charges 5 fuel units and `v128.load` 6, where each charged 1. Two of the old programs were sized for 1:

| Program | Old | Here |
| --- | --- | --- |
| Gray-Scott | `budget.fuel` 6,000,000 | the same program text at 10,000,000, the cap (`reaction.ts`) |
| Terrain | one cell at a time; `init` counts 11,553,354 units, over the cap of 10,000,000 | 16 cells at a time, at most 7,130,153 by count, at the same 10,000,000 (`terrain.ts`) |

The two counts are instructions in the programs' text times their units, not readings. The old picture test and the old Gray-Scott tests fail on the merge with #5771 (`RUNS.txt`) and are retired in `known-failures/acceptance-214.json`.

The banner is the old one, unchanged.

| File | Criterion | Against the old file |
| --- | --- | --- |
| `ac8-gray-scott.test.ts` | #214.6c64caae | imports only: the Gray-Scott comes from `reaction.ts` |
| `ac9-taste.test.ts` | #214.1078bb7e | imports only: the Gray-Scott from `reaction.ts`, the terrain from `terrain.ts`, `TASTE.json` from this folder |

Both keep the old titles, scenes, checks and expected values, and import the old helpers and scenes from `../214-redraft-5773/`. The twins are the old ones, copied.

`TASTE.json` holds the taste call made on this suite's own pictures from the reference Mac (run mac5771f, in `RUNS.txt`). On pictures with other hashes, another Mac's for one, `ac9-taste.test.ts` reads INCONCLUSIVE.

Run: `npx vitest run tests/acceptance/214-redraft-5771`, alone, on a Mac with a GPU. `RUNS.txt` lists what has been read.
