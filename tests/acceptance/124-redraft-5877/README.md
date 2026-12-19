# #124 blind redraft 5877: the replica lease

A blind redraft of the lease part of criterion `#124.b8efd107` (AC5): "with at most two per machine under a lease".
The budget timings in the same criterion are redrafted elsewhere and are not covered here.

## What was read

- Issue #124's body and criteria (`gh issue view 124`).
- `docs/canvas-primitives.md`, "Replica `deep_drive`" (its Cost line: "at most 2 per machine under a lease"; Fields: launch
  and close), and `docs/technical-design.md`'s Replica row it links. `node scripts/design-section.mjs --issue 124` printed
  BLOCKED (the issue is closed), so the sections were read directly.
- AGENTS.md, GLOSSARY.md, `tests/acceptance/1832/README.md` ("The line form").
- At the base: `packages/hub/tools.json` (deep_drive: "At most two run on a machine, under a lease"),
  `packages/hub/src/tools.ts` (deep_drive's input schema), `packages/hub/src/drive.ts`, `packages/hub/src/plant.ts`,
  `packages/leases/README.md`, and the harnesses of `tests/acceptance/1632` and `5666`. Not read: `tests/acceptance/124/`.

## Criterion to test

| Criterion | Test | What it asserts | Wrong program |
| --- | --- | --- | --- |
| AC5 #124.b8efd107, lease part | `lease.test.ts`, "a third replica on one machine is refused naming the replica lease, and a closed replica frees its place" | On one real hub (`deep hub run`), session A's `deep mcp` launches two replicas with `deep_drive` (each answers a handle); session B's launch is then refused: it answers no replica handle and its answer names the `replica` lease. Once A closes one with `deep_drive` close, B's launch answers a handle. | The existing plant `DEEP_HUB_PLANT=deep-drive-no-lease` (`packages/hub/src/plant.ts`), the hub that launches without the lease |
| the twin | `lease.test.ts`, "the planted hub that launches without the replica lease fails at the third launch" | The same scenario on the planted hub rejects at the third launch's assertion, by its message | |

## Readings where the issue leaves a choice

- **Per machine, not per session.** The third launch comes from a second session, so a cap held per session or per
  `deep mcp` connection fails the test. Two sessions on one hub stand for one machine: the hub is the machine's one.
- **"Under a lease" is observable as a refusal that names the lease.** The test reads that the refused answer launches
  nothing and names `replica` and `lease` together; it does not pin the error's code or wording.
- **A closed replica frees its place.** Not stated in the issue's criterion, but the design's launch/close fields and the
  tool's description ("close it to free it") say it; without it a lease that is never released would pass.
- **Where it runs.** The replica renders headless on macOS only, so off a Mac each test fails `INCONCLUSIVE` and a
  missing `target/debug/deep-drive` fails `BLOCKED`, never a pass.

## How to run

On the Mac, in a tree with the CLI built (`npm run build --workspaces`), deep-hook and deep-drive built
(`scripts/lease cargo build --locked -p deep-hook`, `scripts/lease cargo build --locked -p deep-replica --bin deep-drive`):

```sh
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/124-redraft-5877
```

The harness (the Claude Code stand-in whose hooks and `deep mcp` are its children, the worktree, the session binding)
is `tests/acceptance/1632/helpers.ts`, imported; only the hub start is this suite's own, so it can pass
`DEEP_HUB_PLANT`.
