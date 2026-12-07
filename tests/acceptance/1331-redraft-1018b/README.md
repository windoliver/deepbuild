# Blind redraft of #1331's AC2: a landing carries what the move didn't change

Written blind at base `98508402b9efd9807db06ff188a9b35783d05af9`. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to another blind redraft.

## The criterion

AC2 `#1331.13b15250`: "After another change lands, a change touching other files re-runs only the checks whose keys
changed. A lander that re-runs everything fails, naming a carried check"

## What I read, and what I didn't

Read: issue #1331 (body only); `AGENTS.md` (Proof) and `GLOSSARY.md`; in `docs/technical-design.md`, How runs become one
of five verdicts (Pinned to a commit and Carried across sessions especially), the Work runs and Landing in turn bullets,
Sessions that know about each other and Dogfooding, and the opening of Attempt and lead's plan (the rest of it, and of
the Work runs bullet, only in part, since neither bears on carrying); `docs/parallel-proof.md` 12a and 12b; the
earlier suite's `tests/acceptance/1331/README.md`, `helpers.ts`, `forge.ts` and `tsconfig.json`; and
`tests/acceptance/1832/README.md`. In the base code, for surfaces only: `packages/hub/src/audits.ts` and
`root-config.ts` (where the audit rate is read), the `audit:` option in `core.ts`, `landing-judge.ts`'s entry, the plant
list in `plant.ts` and where `gate-runner.ts` reads `lander-reruns-all`, `scripts/lanes.mjs` and `lanes-lists.mjs` for
`lane.json`, and `tests/acceptance/29/h-d.ts`'s `Hub` and `stopHub` shapes.

Not read: any test file of `tests/acceptance/1331/` or its twin, any other suite's tests, git history, diffs, PRs, or
the issue's comments.

## The world and the test

`World` from `../1331/helpers.ts` (a real hub, a fixture forge, the repo `acme/shop` with one Vitest file per check).
Two issues, drafted before the world opens:

- `#100`, the first change: edits `src/c.ts`. Its requirement is the check `c`, which reads `src/c.ts`.
- `#101`, the second change: edits `src/x2.ts`, a file the first change doesn't touch. Its requirements are `cc`, which
  reads `src/c.ts` and is a different check definition from `c`, and `own2`, which reads `src/x2.ts`.

`deep land judge` judges both on their merge with the same head; then one `deep land` round lands `#100` first and
judges `#101` again on its merge with the moved head. The first landing changed `src/c.ts`, so `cc`'s key changed and
it must run again; nothing `own2` reads changed, so its key is equal and it must carry (design: Pinned to a commit,
Carried across sessions; issue Scope: "checks whose keys are unchanged carry (#1018) and the rest run again"). The test
counts the record's `run.started` events per check in the landing round: `cc` at least once, `own2` never, and no
check but `cc`. Both changes must land.

`cc` and not `c` is what the second change runs on `src/c.ts`, so the re-run can't be satisfied by carrying the first
change's own run of `c`, whose key holds the same `src/c.ts`.

## The audit rate

This criterion tests carrying, not auditing, so the world pins `audit.rate: 0`. At the base the hub reads it from
`config.json` in its root (`~/.deepbuild` under the world's HOME, `auditIn` in `root-config.ts`) once, when it starts.
`World.open` writes that file without `audit` (the default rate is 0.05) and starts the hub, so the test adds
`"audit": { "rate": 0, "seed": 0 }` to that file and restarts the hub before any change exists: it reads the hub's child
processes, stops the hub by its PID and waits for it to exit, then stops those children by PID (as `World.close` does),
so no worker of the first hub outlives it beside the second, and starts the hub again through the world's own start.

If `deep land judge` posts fewer than two success verdicts, the setup's failure prints the round's `held` list and the
command's output, so the reason a change didn't pass is in the failure itself.

## The planted wrong program

The env-plant the base offers, `DEEP_HUB_PLANT=lander-reruns-all` (`packages/hub/src/plant.ts`), passed as
`World.open({ plant })`: a landing's judgement carries nothing. The second test runs the same world and judgement under
it and requires the judgement to fail with a message naming `own2`, the carried check. No twin folder or `twins.json`.

## Run

```sh
npm run build --workspaces
cargo build --locked -p deep-hook
npx vitest run --root tests/acceptance/1331-redraft-1018b
```

Each test opens its own world under `/tmp/dh1331-*`, removed at the end. `--root` leaves `node_modules/.vite/` in this
folder; delete it before committing. `tsc` wasn't run here: this checkout has no `node_modules/typescript`.
