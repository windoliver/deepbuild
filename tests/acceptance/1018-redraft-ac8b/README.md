# Blind redraft of #1018 `#1018.623ff4a3`: a key fault is caught and named

The criterion: "A key fault is caught and named. A planted key builder leaves out files a check reads through a
symlink. Session B changes `fixtures/rates.json`, which `journey:checkout` reads that way, and its read carries session
A's PASS. At `audit.rate: 1` the audit run fails, both claims read INCONCLUSIVE naming both runs and
`fixtures/rates.json`, and every other result carried on a key built without that path is withdrawn. A hub with audits
off passes B on A's run and fails this test, naming the file."

Written blind at base `88f72667d`. It never saw an implementation of #1018's audits.

## What it read

- The issue body of #1018 (Scope, the criteria, Proof) and the design sections it links: How runs become one of five
  verdicts, An agent says it's done, Sessions that know about each other.
- `AGENTS.md`.
- At the base:
  - `packages/hub/src/gate-runner.ts`: `keyed`, `carry`, `decided`, `runsOf`, `verdictOf`, `ownChanged`.
  - `packages/hub/src/shared-runs.ts`: `keyPaths`, `contents`, `stemOf`.
  - `packages/hub/src/plant.ts` and `packages/hub/src/stop-judging.ts` (how a requirement's check gets its `covers`).
  - `packages/gate/src/own.ts` (`ownRead`, `ownChanges`).
  - `packages/verdicts/src/engine.ts` (`requirementOutcome`, `highest`), `packages/verdicts/src/record.ts`,
    `packages/verdicts/src/types.ts`.
  - `packages/conformance/runtime/check-kind/tracer.mjs`: a read through a link records the link's path and the file it
    points to.
  - `packages/checks-command/src/index.ts` and `runtime/preload.mjs`.
  - `tests/acceptance/1018` (README, `helpers.ts`, `hub.test.ts`, `BASE-FAILURE.txt`), `tests/acceptance/29/h-d.ts`,
    `tests/acceptance/31/helpers.ts`, `tests/acceptance/875/helpers.ts`.
  - `scripts/wait-ratchet.mjs` and `scripts/comment-ratchet.mjs`.
- One fact given beyond these: the hub's `config.json` under its root takes `{"audit": {"rate": <n>, "seed": <n>}}`,
  rate 0.05 and seed 0 by default, and rate 0 turns audits off.

## Criterion table

| Tag | Test (`key-fault.test.ts`) |
| --- | --- |
| `#1018.623ff4a3` | `a key fault is caught and named: ...` |
| `#1018.623ff4a3` | `(wrong program: audits off, audit.rate 0) the hub passes B's ... on A's run and fails this test, naming fixtures/rates.json` |

## How to run

```sh
npm ci
npm run build --workspaces
cargo build -p deep-hook
npx vitest run --root tests/acceptance/1018-redraft-ac8b
node node_modules/typescript/bin/tsc -p tests/acceptance/1018-redraft-ac8b/tsconfig.json
```

The suite builds deep-hook once if it's missing. Vitest writes its cache to `node_modules/.vite/` in this folder; delete
it before committing. Worlds are under `/tmp/dh1018-*` and are removed after each test.

## The scenario

Each test runs `ratesPair`, through a real hub (`deep hub run`), deep-hook and #29's Claude Code stand-in, as
`tests/acceptance/1018` drives them:

- `linkedTrees` (`world.ts`) makes the world as `tests/acceptance/1018`'s `makeTrees` does, with two changes:
  - the base commit also holds the link `test/rates.json` → `../fixtures/rates.json`;
  - the hub's `config.json` holds `audit: { rate, seed: 0 }`.
- Repo files: #31's sample, `fixtures/rates.json` (`{ "tax": 0.1 }`), and two drafted checks.
  - `.deepbuild/checks/journey:checkout` runs `test/checkout.test.ts`. That test reads the rates through the link and
    expects `round(total * (1 + tax))` to be 99 for 100 with a discount of 10.
  - `.deepbuild/checks/receipt.sh` runs `test/receipt.test.ts`. That test reads the rates through the link and expects
    a tax rate between 0 and 1. Both of the tests import `src/cart.ts`.
  - R1 is covered by the journey and R2 by the receipt.
- The hub starts with `DEEP_HUB_PLANT=key-leaves-out-linked-reads`.
- Session A writes the fixed `src/cart.ts`, stops, and settles.
- Session B writes the same `src/cart.ts` and `fixtures/rates.json` = `{ "tax": 0.2 }`, stops, and settles. Under the
  planted key, B's key for each check equals A's, since the only file that differs is read through the link.

## What the judgement (`keyFaultCaught`) asserts

1. Session A's claim ran `journey:checkout` itself, and that run passed.
2. Session B's claim has a `journey:checkout` run of its own that failed. That is the audit run: at rate 1 B's read
   of A's run is audited, and on B's rates the journey gives 108, not 99.
3. Each claim's latest verdict is INCONCLUSIVE. Each claim's verdict text names A's run, the audit run and
   `fixtures/rates.json`. Verdict text means its `verdict.made` data plus its line from `changes.read`.
4. Withdrawal: `receipt.sh` also reads `fixtures/rates.json` through the link, so its key was built without that path
   too, and B carried A's passing receipt run on it. B's latest `verdict.made` must not count A's receipt run among the
   receipt requirement's `runs.counted`.

## Readings this draft chose

- **B's verdict under the base's rules.** `fixtures/rates.json` is under a `fixtures/` folder, so at the base it is
  the check's own file (`ownRead`). B changed it, so in B's claim `journey:checkout` and `receipt.sh` count as the
  agent's own. Each of B's requirements reads INCONCLUSIVE, "covered only by the agent's own checks: approve ...",
  however the run went. So the right program and the wrong one both leave B's claim INCONCLUSIVE.
  - "Passes B on A's run" is read at the check: with audits off, B runs no journey, its verdict reads A's run as
    carried, and R1 counts A's run.
  - The difference shows in A's verdict: PASS with audits off, INCONCLUSIVE once the audit fails. It also shows in
    the audit run, and in both verdicts naming both runs and the file.
- **"Every other result carried on a key built without that path".** This is read as the other checks' results that
  were carried on keys whose runs read that path while the key left it out. Here that is `receipt.sh`, whose own audit
  at rate 1 agrees. "Withdrawn" is read as no longer counted in the reading claim's verdict. The test doesn't say
  whether B then runs the receipt again.
- **The audit run.** The audit run is the failed `journey:checkout` run whose `run.started` names B's claim. The issue
  says an audit runs "the check again on the reader's own claim".
- **The planted key builder.** It drops the read-through-a-link files from the key. That has to cover the link's path
  as well as its target, because the tracer records both and the key hashes `test/rates.json` through the link.

## Wrong programs

| Wrong program | How it is selected | What it must make fail |
| --- | --- | --- |
| A key builder that leaves out the files a check's runs read through a symbolic link: both the link's path and the file it points to, each of which the read tracer records. The implementer adds `key-leaves-out-linked-reads` to `Plant` in `packages/hub/src/plant.ts`. | `DEEP_HUB_PLANT=key-leaves-out-linked-reads`, in both tests | It is the criterion's own setting for the key fault, so it fails nothing alone. It makes B's read carry A's results, which the audit must catch. |
| A hub with audits off | the same plant, with `config.json` `audit.rate: 0` | The second test first checks the wrong program shows: B runs no journey, reads A's run as carried and counts it, and A stays PASS. Then `keyFaultCaught` must fail on that reading with a message naming `fixtures/rates.json`. It fails at its second step (no audit run on B's claim), whose message names the file. |

No `twins.json`: both wrong programs are a hub plant and a config value.

## Expected failure at the base (`88f72667d`)

- Both tests are BLOCKED, never a pass. The base hub refuses the plant
  (`DEEP_HUB_PLANT=key-leaves-out-linked-reads names no planted program`), so `startHub` throws
  `BLOCKED: the hub with the plant ... did not start`.
- The base also has no audits. Even with the plant added, the first test would fail at its second step, since no
  audit run exists on B's claim. The second test is the base's behavior with the plant: it should pass once the plant
  exists.
