# Acceptance tests for #4482: native Rust hardware serializable SHA-256 for evidence

Written first and blind, by a job that never saw an implementation, a diff of one, or any other worktree, branch or pull
request. Its inputs were:

- issue #4482 as saved on 2026-12-02, after the owner's change of scope that day: SHA-256 only, with the scrubber moved
  to #4597 and the budget lowered to ≥ 5× p50;
- the design sections it links in `docs/technical-design.md`: Privacy, Numbers version 0 has to hold, Every task
  carries its own budgets, The reference Macs and Dogfooding, plus `AGENTS.md` (Proof);
- base commit `7bce7b84088b05e0c2a01e9bd3986f2b5bfa1b4e`, after `npm ci` and `npm run build --workspaces`;
- `tests/acceptance/4354/`, for the form only.

The implementer doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job (design:
Dogfooding).

## Criteria and files

Each ID is `#4482.` followed by the first 8 hex digits of the SHA-256 of the criterion's line, with `- [ ] ` removed,
then trimmed and with white space collapsed.

| File | Criterion | Tests |
|---|---|---|
| `ac1-sha256.test.ts` | AC1 `#4482.50d5ddaa`: Hardware serializable SHA-256 matches `packages/evidence/src/digest.ts` bit-for-bit across arbitrary chunk splits and continuation roundtrips at ≥ 5× p50 throughput | equality; planted `resume-drops-tail`; throughput |
| `ac2-regressions.test.ts` | AC2 `#4482.3808c26d`: Zero regressions across the `packages/evidence` suites | 1 |
| `helpers.ts` | the IDs; the real, reference and planted modules; the seeded case generator; the equality judge `equalityProblems`; the driver runner and the INCONCLUSIVE rule | |
| `fixtures/reference/` | the base's `digest.ts`, `continuation.ts` and `digest-worker.ts`, with their comments taken out and no other change | |
| `fixtures/planted/resume-drops-tail/` | the same three files. Its `Digest` constructor drops the tail bytes when it resumes from a `DigestState`, and its `hex()` copies its fields directly, so it doesn't go through the constructor | |
| `fixtures/driver.ts` | one side's throughput, in its own Node process | |
| `fixtures/base-report.json` | the base's passed and failed `packages/evidence` tests, read once | |

## The surfaces under test

- `Digest` and `type DigestState` from `packages/evidence/src/digest.ts`, and `continueDigest` from
  `packages/evidence/src/continuation.ts`, imported from those files. The base's `index.ts` doesn't re-export them: it
  only imports `DigestState` as a type, and it loads `digest.js` and `continuation.js` lazily. The issue says all three
  keep their signatures, so the tests use them as the base declares them:
  - `new Digest(state?)`, with `.update(bytes)`, `.state()` and `.hex()`;
  - `continueDigest(state | undefined, AsyncIterable<Uint8Array>)`, which resolves to `{ state, sha256 }`.
- The `packages/evidence` suites, run through the repo's vitest from the repo root.
- No wire protocol of the Rust helper is assumed. The throughput test only looks at the process tree: it checks which
  native processes descend from the driver, and how much CPU time they used.

## Readings where the issue leaves a choice

- **Bit for bit** means three things:
  - after each chunk where a case resumes, `state()` equals the base `Digest`'s state on the same bytes, field for field (`words`, `bytes`, `tail`);
  - `hex()` of the state resumed after a JSON round trip equals the base's;
  - the final `hex()` equals `node:crypto`'s.

  For `continueDigest`, both the `state` and the `sha256` of each call equal the base's, and each later call goes on
  from the previous state after a JSON round trip.
- **Arbitrary chunk splits.** fast-check runs with seed 4482:
  - `Digest` gets 400 cases and `continueDigest` gets 60;
  - inputs are 0–200 B, 0–5,000 B or 60–300 KB;
  - each case has up to 12 cuts, at random offsets or at multiples of 64, so empty chunks and block edges both occur;
  - each case resumes at random chunk boundaries.

  `continueDigest` also gets one 9 MiB + 37 B input, above the store's 8 MiB `RESUMABLE` threshold, resumed once
  mid-block.
- **The planted twin.** The issue names no twin for this criterion, so the job chose one: a `digest.ts` whose
  resumed state loses its pending tail. The test asserts two things:
  - the judge fails the twin on both `Digest` and `continueDigest`;
  - the same judge passes the real module.
- **≥ 5× p50 throughput**, measured as #4481's suite does:
  - `fixtures/driver.ts` runs once for each side, in its own Node process;
  - each run hashes the same seeded 64 MiB in 64 KiB chunks: 2 warm-up passes, then 9 timed passes;
  - the result is the ratio of the p50s (base ÷ real).

  The base side is `fixtures/reference/digest.ts`'s `Digest`, fed in process. The real side is the real
  `continueDigest`, the bridge the store uses for large joined copies.
- **"Through a long-lived Rust helper the TypeScript hub starts once."** This is read as a process-tree check: exactly
  one native process descends from the real driver and gained CPU time during the timed passes. A native process is
  any process whose command isn't `node`. That process must already be running after the warm-up, and every pass's
  `sha256` must equal `node:crypto`'s. These checks run before the timing verdict, on any machine. At the base, no
  native process exists, so this test fails on its first assertion.
- **INCONCLUSIVE.** The ratio is judged only on a reference Mac (`Mac15,7`, `Mac15,12`, `Mac17,10` or `Mac18,1`), and
  only when no 1-minute load read during either run exceeds the core count. Otherwise the test is skipped as
  `INCONCLUSIVE (reading only: …)`, with both p50s, the ratio and the loads. Power source, Low Power Mode and thermal
  state are not checked.
- **Zero regressions.** `ac2-regressions.test.ts` runs `vitest run packages/evidence --reporter=json` from the repo
  root. It then checks that every test listed as passed in `fixtures/base-report.json` (58 at the base, 0 failed) still
  passes, and that no test fails. Tests are keyed by file path and full name. Tests the implementer adds are
  covered by the no-failures check.

## Run them

```sh
NO_COLOR=1 npx vitest run tests/acceptance/4482 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4482/tsconfig.json
```

`lane.json` runs the folder alone, with `ac1-sha256.test.ts` marked as timed and `ac2-regressions.test.ts` marked as
slow. Running them needs no cargo build, hub, network, model or GPU.

## What the implementer provides outside this folder

- `continueDigest` hashes through one long-lived native helper process, started once and kept across calls. The
  helper must descend from the Node process that calls it. Any name is accepted, as long as it isn't `node`.
- `Digest`, `DigestState` and `continueDigest` keep their signatures and exports, and produce the same state and hex as
  the base on every split and resume.
