# Blind redraft for #4688: #2645's transcript claim, second draft

Two criteria of #2645, redrafted blind for #4688's idle-unread rule: a timing or memory reading is judged by the cores
the machine left idle over each run (`idle`, from `idleMark` and `idleSince` in `scripts/benchmark.mjs`), not by the
one-minute load, which is kept as a reading that decides nothing.

## What was read

- issue #2645's body and issue #4688's body;
- the design sections they link: "An agent says it's done" and "Numbers version 0 has to hold" of
  `docs/technical-design.md` (read by hand, since `scripts/design-section.mjs --issue 2645` refuses a closed issue),
  and the section `--issue 4688` prints;
- AGENTS.md, GLOSSARY.md;
- at the base `a636fdc718`: `packages/hub/src/open-items.ts` (`OpenItems.atClaim`, `newestList`, `listIn`),
  `packages/gate/src/open.ts` (`openTasks`), `adapters/claude-code.facts.json` (`taskList`), `scripts/benchmark.mjs`
  (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`), `scripts/wait-ratchet.mjs`, `scripts/loads-lint.mjs`, and
  for conventions `tests/acceptance/1832/README.md`, `1906/children.test.ts`, `1015-redraft-4609/`, `3300/`, `4609/`.

No file under any other `tests/acceptance/2645*` folder was opened.

## Criteria and tests

| ID | Test | Expected values |
|---|---|---|
| `#2645.b383ad27` | `reads.test.ts` | a claim on a 104,861,817-byte Claude Code transcript whose newest `TodoWrite` call starts 600 KB from its end reads at most 2 MiB of it, counted by the test, and opens the newest list's two unfinished items, none of the three older lists' |
| `#2645.027eeba7` | `memory.test.ts` | the same claim raises resident memory by under 16 MiB, judged by `judgeLimit` on five runs with `idle`; every claim also rises by less than the transcript's size, on any machine |

## Surface

A claim is `OpenItems.atClaim` from the hub's build (`packages/hub/dist/open-items.js`), as `tests/acceptance/1906`
reaches it, with the Claude Code adapter's own `taskList` facts and stand-ins for the record, asks and GitHub. Each
claim runs in a fresh Node process (`probe.mjs`) that wraps `node:fs` and `node:fs/promises` before the hub's module
loads, counting every byte read from the transcript through `open`/`FileHandle.read`, `readFile`, `readFileSync`,
`openSync`/`readSync` and the callback forms, and reads resident memory before the claim, after each counted read and
as the process's peak (`resourceUsage().maxRSS`) after it. The rise is the peak less the resident memory before.

This is the smallest real surface for the reader; it is not the running hub. A full hub and deep-hook stop would test
the same `atClaim` call with the hub's other memory around it.

## Wrong programs (`twins.json`, line form)

- `reads-whole-transcript` (both criteria): `newestList` reads the transcript whole as one string and splits it, as the
  merge base did. Locally it read 104,861,817 bytes and raised resident memory by about 350 MB.
- `one-block-transcript` (`b383ad27`): the reader's block is 256 MiB, so it reads the whole file from the end in one
  read. It returns the right list, so only the byte count fails it (read 104,861,817 bytes). Its memory rise was only
  just over the file's size (100.55 MB), too close to name it for `027eeba7`.
- `last-block-only` (`b383ad27`): the reader stops after the last 64 KiB block, so it reads little and finds no list;
  the test fails on the list.

## How to run

```sh
npm ci
npm run build --workspaces
node scripts/throttle.mjs test --wait 20 -- npx vitest run tests/acceptance/2645-redraft-4688-b/
```

Node 24. Off a reference Mac, or with a run that left under one core idle, `memory.test.ts` skips as INCONCLUSIVE after
its per-claim checks; `reads.test.ts` counts bytes and decides on any machine. The suite runs alone (`lane.json`).
