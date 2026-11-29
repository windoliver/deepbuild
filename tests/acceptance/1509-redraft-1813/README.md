# Blind redraft of #1509's suite for #1813

This folder stands in for every test file in `../1509/`: `npx.test.ts` (AC1), `lockfile.test.ts` (AC2),
`manifest.test.ts` (AC3), `registry.test.ts` (AC4), `hub-down.test.ts` (AC5) and `old-version.test.ts` (AC6 and its
wrong program). It keeps every criterion, its ID and every describe and test title as `../1509/` has them, so the six
criteria `#1509.a4073779`, `#1509.ae8eec29`, `#1509.a066c839`, `#1509.69494a39`, `#1509.6384e10e` and
`#1509.231f163d` are tagged here as there.

## Why a redraft

`../1509/` pins the line an agent reads when a call is held: its `held` requires that line to hold the bare handle
`ask:<id>`, and its `GATE_LATE` reads the hub's words when its gate couldn't decide a call within its hold as "needs
your authority". #1813 changes what that line must say: "you" is the agent and the person is "the person"; a line
that waits on an answer names the ask's address (#1460's `ask/<id>`, which a terminal can open); and the ask's question
leads with its ID last. Its Scope says a string a blind suite pins moves only through that suite's blind redraft. This
is that redraft.

## Inputs

- Issue #1509's body (updatedAt 2026-11-19T04:38:54Z) and issue #1813's body (updatedAt 2026-11-28T05:35:26Z), read
  with `gh issue view`: Scope, criteria, Proof. No comments, no linked PRs.
- The design: `node scripts/design-section.mjs --issue 1813` (An ask, and your answer getting back; What each agent
  gives us); `--issue 1509` printed no section. The address form is the design's `deepbuild://ask/<id>`, whose
  `ask/<id>` part the base's `packages/hub/src/rows.ts` writes as a row's `address`.
- `AGENTS.md`, `GLOSSARY.md`.
- `../1509/` as written: README, helpers.ts, scenarios.ts, the test files, twins.json and twins/.
- Base sources, read-only for surface shapes: `packages/hub/src/holds.ts` and `server.ts` (the held line and the
  gate's late words), `packages/hub/src/plant.ts` (the plant and where the twins edit), `scripts/proof-runs.mjs` and
  `scripts/twins-lint.mjs` (how `twins.json` and `lines.json` are read), `crates/deep-hook/src/matcher/deps.rs`.
- The shape of a redraft's README and `lane.json`: `../111/redraft-3178/README.md` and other redrafts' `lane.json`.

## What changed from `../1509/`

`scenarios.ts` here is `../1509/scenarios.ts` with four changes; every other helper comes from `../1509/helpers.ts`
unchanged.

1. **The held line names the ask's address.** `held` requires what the agent reads to hold `ask/<id>` of the ask that
   holds the call. `deepbuild://ask/<id>` holds it too. The bare handle `ask:<id>` is no longer required, and neither
   is it refused. Where in the line the address stands isn't read, so a line whose question leads and whose ID goes
   last holds.
2. **The gate's late words** (`GATE_LATE`, read as INCONCLUSIVE) match "couldn't check whether … needs … authority in
   time" and "checking whether … needs … authority failed", whatever word stands for whose authority: "your", "the
   person's", or none.
3. Its messages say "the person's answer" where `../1509/` said "your answer".
4. **Timers.** `../1509/` waits with `sleep(…)` six times; a new file starts the wait ratchet
   (`scripts/wait-ratchet.mjs`) at zero, and the ratchet takes no marker on a `sleep(…)` call. Each wait is now a
   timer in place (`new Promise<void>((r) => setTimeout(r, ms))`), marked `// deadline: <why>`, and `sleep` is no
   longer imported. What each bounds: in `held`, the 250 ms steps of the 30 s wait for an ask naming the call, and,
   when the call ran, a 1.5 s look (250 ms steps) for an ask naming it, read only for the failure's words; in
   `runsNoAsk`, when the call was held, the same 1.5 s look for the failure's words, and, when it ran, a 3 s watch
   (250 ms steps) for an ask it raised, which the first such ask ends; in AC5, the 500 ms steps of the 60 s wait for
   both calls' `tool.before`; in AC6, the 1 s steps of the 30 s wait for the change's sentence. The 1.5 s and 3 s
   reads were one read after a fixed sleep; each now reads until an ask shows or its time is up, then judges the same
   condition with the same message.

The test files are `../1509/`'s with their header comments dropped (AGENTS.md: no comments) and their helpers imported
from `../1509/helpers.ts`.

## Wrong programs

`twins.json` names, for AC6, the same two twins as `../1509/twins.json`, kept as their wrong lines in `lines.json`
(`scripts/twins-lint.mjs`), each edit's `find` lines matching the base's `packages/hub/src/plant.ts` at exactly one
place:

- `always-asks-every-registry-run`: `plantOf` returns `asks-every-registry-run` whatever `DEEP_HUB_PLANT` says, so
  AC6's own test fails at the three-year-old version's ask.
- `plants-ignored`: `plantOf` and `activePlant` return no plant, so AC6's wrong-program test fails at its `expect`.

Every other test that reads a held line fails on the base at its assertion (below). AC1's check-mode test and AC5
read no held line and pass on this base, where #1509 is in; their wrong program is #1509's own merge base, as
`../1509/BASE-FAILURE.txt` records.

## How to run

From a built clone (`npm ci`, `npm run build --workspaces`, `cargo build -p deep-hook`), on Node 24:

```sh
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/1509-redraft-1813 --no-file-parallelism --reporter=verbose
npx tsc --noEmit -p tests/acceptance/1509-redraft-1813
```

`lane.json` runs the folder alone, as `../1509/` runs: each file starts a real hub against a fixture registry on
loopback.

## On the base

`BASE-RESULTS.txt`: on `61b9ba0ba`, 8 tests, 5 failed and 3 passed, none INCONCLUSIVE, 1-minute load 12.7.

- Fail, each at `held`'s address assertion, since the base's line reads "It waits for your answer to ask:<id>; once
  you say yes, run the same call again." with no `ask/<id>`: AC1's hub test, AC2 (at its contrast, `npx
  vitest@4.0.0`), AC3 (at `npm install` after the Write), AC4 (at the first held call, before its question legs), AC6
  (at `npx -y some-pkg@2.0.0`, after the old version ran with no ask and the card named it).
- Pass: AC1's check-mode test, AC5, and AC6's wrong-program test (the base lists the plant, which holds the old
  version).

## Known limits

- The order "question first, ID last" isn't asserted beyond requiring the address; #1813's own suite reads it.
- The twins were checked to apply (each `find` matches once) but weren't run by hand here.
