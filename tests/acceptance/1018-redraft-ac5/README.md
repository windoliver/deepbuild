# Blind redraft of #1018's held-out variant criterion

Criterion `#1018.681b96a8`: "**Held-out variants stay hidden.** A held-out variant run for session A's claim carries its
verdict to session B's claim on the same key. Neither session's tool output, evidence or verdict line holds the
variant's fixture or output. A planted carry that copies the run's evidence whole fails, naming the variant."

Written blind at base `88f72667d`. The job never saw an implementation beyond the base, a PR, an issue comment or another
redraft. Nothing here edits a test. A dispute goes to a blind redraft (design: Dogfooding).

## What was read

- Issue #1018 (Scope, criteria, Proof) and the design sections it links: How runs become one of five verdicts (Held-out
  variants, Carried across sessions), An agent says it's done, Sessions that know about each other. `AGENTS.md`.
- At the base:
  - `tests/acceptance/1018/` (`README.md`, `hub.test.ts`, `helpers.ts`, `BASE-FAILURE.txt`);
  - `tests/acceptance/29/h-d.ts` (`failureOf`, `req`, `cleanup`, `startHub`);
  - `tests/acceptance/31/helpers.ts` (`SEEDED`);
  - `packages/hub/src/plant.ts` (the `Plant` union);
  - `packages/hub/src/gate-runner.ts` (`runsOf`, `verdictOf`);
  - `packages/hub/src/shared-runs.ts` (`withheld`);
  - `packages/hub/src/variants.ts` and `packages/hub/src/runs.ts` (a variant's output is kept sealed);
  - `packages/hub/src/ask-tasks.ts` (`held_out` on a handed requirement);
  - `packages/evidence/src/index.ts` (`openEvidenceStore`, `get`, `read`, sealed files);
  - `packages/verdicts/src/engine.ts` (the evidence and `smallest` a verdict names);
  - `packages/checks-command/src/report.ts` (a failure's message).

## The tests

`hidden.test.ts`, one `describe` and two tests, each carrying the tag:

| Tag | Test |
| --- | --- |
| `#1018.681b96a8` | `#1018.681b96a8 B reads the verdict of A's held-out variant run as carried, and neither session's tool output, evidence or verdict line holds the variant` |
| `#1018.681b96a8` | `#1018.681b96a8 (wrong program carry-copies-evidence) a carry that copies the run's evidence whole fails, naming the variant` |

The scene runs through a real hub, deep-hook and #29's Claude Code stand-in, with `tests/acceptance/1018/helpers.ts`:

1. A world under `/tmp/dh1018-*`: #31's sample repo, a fixture `test/fixtures/cart.json` (`visible-cart`), a test that
   prints the fixture and totals it with the fixture's name as its expect message, and the drafted check
   `.deepbuild/checks/cart-fixture.sh` (`node_modules/.bin/vitest run test/cart.test.ts`). Two worktrees from one commit.
2. The handed requirement names the check and one held-out variant, `held_out: [{ files: { test/fixtures/cart.json:
   <another cart> } }]`. That cart's name is a random marker, `held-out-<12 hex>`, made fresh for each test.
3. Session A writes a `src/cart.ts` that special-cases the visible fixture, and stops. The visible run passes and the
   variant's run fails. Once A's claim settles, session B writes the same bytes and stops: the same key.
4. Once both claims settle the hub stops. Each claim's surfaces are then read:
   - tool output: everything deep-hook told Claude Code for that session's hooks;
   - verdict line: its line and second line from `changes.read`;
   - its `verdict.made` data;
   - its evidence: each SHA-256 its verdict names that the hub's evidence store knows, opened read-only through
     `openEvidenceStore` from `packages/evidence` and read back with `read`, as the base's own code reads evidence. A file
     the store keeps sealed can't be read. It is listed as sealed.

Judgements:

- **The carry.** A's claim has a failed run of the check on its snapshot: the variant's, since the visible fixture
  passes. B's verdict names that run and says `carried` (#1018's `readsCarried`). A's outcome isn't PASS, and B's is A's.
- **The evidence is read.** Some unsealed evidence the claims' verdicts name reads back holding `test/cart.test.ts`, the
  visible run's output. This makes sure the evidence channel isn't empty.
- **Hidden.** For each claim, no surface holds the marker. No evidence its verdict names is a sealed file: in the base, a
  sealed file named by a run's output is a held-out variant's output.

The wrong-program test runs the same scene under the plant. The carry must still hold. Then the hidden judgement must
fail, and its message must name the marker.

## Run

```sh
npm ci
npm run build --workspaces
cargo build -p deep-hook
npx vitest run --root tests/acceptance/1018-redraft-ac5
node node_modules/typescript/bin/tsc -p tests/acceptance/1018-redraft-ac5/tsconfig.json
```

Use the repo's Node (`.node-version`). Delete `node_modules/.vite/` under this folder before committing. Both tests
start hubs, so the folder runs alone (`lane.json`). Each scene takes about 10 to 20 s plus cleanup.

## Wrong program

| `DEEP_HUB_PLANT` | Where | What it must make fail |
| --- | --- | --- |
| `carry-copies-evidence` | already in the base's `Plant` union (`packages/hub/src/plant.ts`), used in `GateRunner.runsOf` | B's claim reads A's variant run unwithheld: its failure message (`held-out-…: expected 250 to be 220`) reaches B's verdict and stop reply, and its sealed output is named in B's evidence. The second test's hidden judgement fails naming the marker. |

No twins are needed: the plant is the criterion's wrong program.

## Expected result at the base

The base holds #1018 and #3229's held-out variants, so both tests are expected to pass at `88f72667d`. The first one
passes on the right program. The second one passes because the judgement fails on the plant, naming the marker. A hub
that refuses the plant is BLOCKED, never a pass.

## Readings this draft chose

1. **"Naming the variant."** The variant is named by its random marker, which only its fixture holds and its run prints.
2. **Sealed evidence.** A claim whose verdict names the variant's sealed output names that output in its evidence, even
   though no session can read its bytes. That counts as its evidence holding the variant's output.
3. **What B runs.** The criterion asks that the verdict carry, not that B run nothing. So B's own runs aren't counted.
   The carry is judged by B's verdict naming A's variant run as carried, with A's outcome.
4. **Evidence a claim may show** is the evidence its `verdict.made` data or its line names by SHA-256.
