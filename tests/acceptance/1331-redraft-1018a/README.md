# Blind redraft of #1331's AC2: carrying across a landing

Criterion, verbatim, with its ID:

- `#1331.13b15250`: "After another change lands, a change touching other files re-runs only the checks whose keys changed. A lander that re-runs everything fails, naming a carried check"

## What I read, and what I didn't

Read: issue #1331 (its body only, no comments, linked PRs or other issues); `AGENTS.md`;
`docs/technical-design.md`'s "Pinned to a commit" and "Carried across sessions" (of "How runs become one of five
verdicts"), the "Work runs" and "Landing in turn" bullets and the opening of "Dogfooding". The other allowed sections
("Attempt and lead's plan", "Sessions that know about each other", `GLOSSARY.md`, `docs/parallel-proof.md` 12a and 12b)
were allowed but not needed for this criterion and not read in full. Also `tests/acceptance/1331/README.md`, `helpers.ts`,
`forge.ts` and `tsconfig.json`; `tests/acceptance/1832/README.md`. Of the base code `98508402b`, for its surfaces only:
`packages/hub/src/audits.ts` and `root-config.ts` (where `audit.rate` is read), `packages/hub/src/plant.ts`'s plant list,
the `lander-reruns-all` line of `packages/hub/src/gate-runner.ts`, the judgement's session naming in
`packages/hub/src/landing.ts`, `stopHub`, `Hub` and the draft shape in `tests/acceptance/29/h-d.ts`, and
`scripts/lanes.mjs`'s alone reasons and a few suites' `lane.json`.

Not read: any test file, `twins.json`, `twins/` or `BASE-FAILURE.txt` of `tests/acceptance/1331/`; any git history,
diff or PR.

## The test

`carry.test.ts` builds `tests/acceptance/1331/`'s world (`World.open`: the fixture forge, the real hub, Vitest checks
`own<i>` that each read `src/x<i>.ts`) with two issues:

- `#100`, PR #1, changes `src/x1.ts` and requires `own3`;
- `#101`, PR #2, changes `src/x2.ts`, other files, and requires `own1` and `own2`.

`deep land judge` judges both on their merge with the base, so `#101` has a verdict on a head before the move. One
`deep land` round lands PR #1, which moves main and changes `src/x1.ts`, and then PR #2, judged again on the moved head.
Read from the record's `run.started` events over that round: `own1`, whose key the move changed, runs again, and
`own2`, whose key it didn't, starts no run (it carries). The round must exit 0 and land PR #1 and then PR #2.

**Audit rate 0.** The hub reads `audit.rate` from `<home>/.deepbuild/config.json` once, when it starts
(`auditIn` in `root-config.ts`, default 0.05), and an audit would re-run a carried check. The world from
`../1331/helpers.ts` writes that file without it, so the test adds `"audit": { "rate": 0 }` to it and restarts the hub
(stopped by PID through `stopHub`) before any change exists.

## The planted wrong program

The base already offers the env-plant `DEEP_HUB_PLANT=lander-reruns-all` (`packages/hub/src/plant.ts`; in
`gate-runner.ts` it skips carrying for every landing session). The second test opens the same world with that plant and
requires the same judgement to fail with a message naming `own2`, the carried check. No twin is laid, so this folder
has no `twins.json`.

## Run

```sh
npm run build --workspaces
cargo build --locked -p deep-hook
npx vitest run --root tests/acceptance/1331-redraft-1018a
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/1331-redraft-1018a/tsconfig.json
```

It runs alone (`lane.json`): each test starts a real hub, which runs deep-hook from the checkout's `target/`, and runs
real Vitest checks. Each test is allowed 20 minutes.

Not run here: the tests (by the brief), and `tsc`: the working folder's `node_modules` holds only `typescript`, with no
`@types/node`, so the type check stops at `Cannot find type definition file for 'node'` for this folder and for
`tests/acceptance/1331/` alike.
