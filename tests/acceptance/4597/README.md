# Acceptance tests for #4597: native Rust streaming secret scrubber for evidence

Written first and blind, by a job that never saw an implementation, a diff of one, or any other worktree, branch or pull
request. Its inputs were:

- issue #4597 as saved on 2026-12-03, split from #4482 on Dec 2;
- the design sections it links in `docs/technical-design.md`, Privacy and Numbers version 0 has to hold, plus `AGENTS.md` (Proof);
- base commit `36ba7ca3b486f1298ab4c9bef63c20b755dc73fd`, after `npm ci` and `npm run build --workspaces`;
- `tests/acceptance/4482/`, for the form only.

The implementer doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job (design:
Dogfooding).

## Criteria and files

Each ID is `#4597.` followed by the first 8 hex digits of the SHA-256 of the criterion's line, with `- [ ] ` removed,
then trimmed and with white space collapsed.

| File | Criterion | Tests |
|---|---|---|
| `ac1-scrubber.test.ts` | AC1 `#4597.6607cf3f`: Rust scrubber passes the full 1,000-case seeded chunk-boundary property test (raw, URL-encoded, 3-offset standard & URL-safe base64, 16–4,096 B secrets) and canary sweep at ≥ 15× throughput (≥ 500 MB/s on M3/M5 Max) with zero false-negative leaks; a planted scrubber that drops one base64 offset fails | equality and leaks; planted `drops-base64-offset-2`; throughput |
| `ac2-regressions.test.ts` | AC2 `#4597.3808c26d`: Zero regressions across the `packages/evidence` suites | 1 |
| `helpers.ts` | the IDs; the real, reference and planted surfaces; the seeded cases; the canary sweep; the judge `scrubProblems`; the driver runner; the budget constants and the INCONCLUSIVE rule | |
| `fixtures/reference/` | the base's `scrub.ts`, `scrubbing.ts`, `fields.ts` and `patterns.ts` with their comments taken out (license notices kept), `patterns.json` as the base build wrote it, and gitleaks's `LICENSE`. The only other change: `patterns.ts` reads `./patterns.json` | |
| `fixtures/planted/drops-base64-offset-2/` | `scrub.ts` and `scrubbing.ts` copied from the reference, with `forms` looping over leads `[0, 1]` in place of `[0, 1, 2]`, so base64 at offset 2 in both alphabets is not scrubbed | |
| `fixtures/driver.ts` | one side's throughput, in its own Node process | |
| `fixtures/base-report.json` | the base's passed and failed `packages/evidence` tests, read once | |

## The surfaces under test

- `scrubText`, `scrubValues`, `scrubPrefix` and `patternMatches` from `packages/evidence/src/scrubbing.ts`, the module
  that `@deepbuild/evidence` re-exports them from and `@deepbuild/evidence/scrubbing` exports. The issue says they keep
  their signatures, so the tests call them as the base declares them:
  - `scrubText(text, { held })` and `scrubValues(text, { held })` return strings;
  - `scrubPrefix(bytes, values, target, final)` returns `{ end, bytes, continuable, stale?, matches }`;
  - `patternMatches(text)` returns `{ match, at, field }[]`.
- The `packages/evidence` suites, run through the repo's vitest from the repo root.
- No wire protocol, binary name or crate API of the Rust scrubber is assumed. The throughput test only looks at the
  process tree.

## Readings where the issue leaves a choice

- **Same output as the base scrub.ts.** The issue says the callers don't change, so each real surface must give what the
  reference copy gives. For `scrubPrefix` that means every field of every call's result: `end`, `bytes`, `continuable`,
  `stale` and `matches`.
- **The 1,000-case seeded chunk-boundary property test.** Case `i` is drawn from a xorshift generator seeded with
  `4597 * 7919 + i`, as the design's Privacy section describes:
  - the scrub-list value is 16–4,096 B. Case `i % 10 == 0` is 16 B, `i % 10 == 1` is 4,096 B, and the rest are uniform
    in between. It is printable ASCII with some 2-, 3- and 4-byte UTF-8 characters;
  - the form is `i % 9` of: raw; URL-encoded with lower-case hex; URL-encoded with upper-case hex; base64 at byte offsets
    0, 1 and 2; base64url at byte offsets 0, 1 and 2. Base64 is written over random bytes before and after the value,
    so the value starts at that offset within a 3-byte group;
  - the form is placed in random word text: up to 6 KB, and 66–146 KB in every fifth case, which is past the 64 KiB
    multi-line window;
  - the bytes are cut into chunks at up to 8 random offsets, plus one cut always strictly inside the encoded value.
- **Chunk boundary.** The chunks are fed one at a time. After each chunk the test calls `scrubPrefix(pending, [value],
  target, false)` until it returns `end` 0, then drains the rest with `final` set to `true`, `'stable'` or
  `'growing'` (one per case), falling back to `true`. The concatenated `bytes` must equal the reference `scrubText` of
  the whole text, and each call must equal the reference's call on the same pending bytes.
- **Zero false-negative leaks.** In `scrubText`, `scrubValues` and the concatenated `scrubPrefix` output, none of the
  value's nine printed forms may appear: raw, both URL-hex cases, and the core of each base64 form, meaning only the
  characters the value alone decides, as the base computes them. The same text without the value must also come back
  from `scrubText` byte for byte. `patternMatches` must equal the reference's on each case.
- **The canary sweep.** The design's sweep runs against a live hub's state folder, which this package can't reach. So
  it is read here as one transcript, three JSONL lines (a prompt, a command and its output) for each of the nine forms
  of a 48 B scrub-list value and for each of two pattern-shaped keys: a GitHub `ghp_` token and an AWS `AKIA` key. Both
  keys are generated at run time from a seed, never written in a file. The transcript is cut at 40 seeded offsets and
  streamed through `scrubPrefix`. `scrubText`, `scrubValues` and the stream must keep no value form, and `scrubText` and
  the stream must keep no key. Each must also equal the reference.
- **The planted twin.** The issue's twin drops one base64 offset. The suite plants offset 2. The test asserts three
  things:
  - every one of the 222 property cases written as base64 or base64url at offset 2 leaks;
  - the only forms named in the judge's problems are those two, plus the canary;
  - the same judge passes the real code.
- **≥ 15× throughput, ≥ 500 MB/s on M3/M5 Max**, judged on p50, as #4482's suite does:
  - `fixtures/driver.ts` runs once for each side, in its own Node process;
  - each run scrubs the same seeded 64 MiB transcript-shaped text through `scrubText`, with one held 40-byte value:
    2 warm-up passes, then 9 timed passes. One line in 50 holds that value in one of nine written forms, one in 50 an
    `API_TOKEN=` assignment, and one in 50 a JSON `password` field;
  - the result is the ratio of the p50s (base ÷ real), which must be at least `TIMES_THE_BASE` (15).

  On `Mac15,12` (M3) and `Mac17,10` (M5 Max), the real side's p50 must also be at least `MB_PER_SECOND` (500 MB/s).
  "M3/M5 Max" is read as those two reference Macs. The base side is the reference `scrubText`, in process. The driver
  loads `.ts` through TypeScript's `transpileModule`, because `fields.ts` uses parameter properties, which Node's type
  stripping refuses.
- **"Bridged through the long-lived helper."** This is read as a process-tree check, as in #4482: exactly one native
  process descends from the real driver and gained CPU time during the timed passes. A native process is any process
  whose command isn't `node`. That process must already be running after the warm-up. The real side's output must
  have the same SHA-256 as the base's, and neither side's output may hold a form of the held value. These checks run
  before the timing verdict, on any machine. At the base, no native process exists, so this test fails on its first
  assertion.
- **INCONCLUSIVE.** The ratio and the MB/s floor are judged only on a reference Mac (`Mac15,7`, `Mac15,12`, `Mac17,10`
  or `Mac18,1`), and only when no 1-minute load read during either run exceeds the core count. Otherwise the test is
  skipped as `INCONCLUSIVE (reading only: …)`, with both p50s, both MB/s figures, the ratio and the loads. Power
  source, Low Power Mode and thermal state are not checked.
- **Zero regressions.** `ac2-regressions.test.ts` runs `vitest run packages/evidence --reporter=json` from the repo
  root. It then checks that every test listed as passed in `fixtures/base-report.json` (58 at the base, 0 failed) still
  passes, and that no test fails. Tests are keyed by file path and full name. At the base, `parts-resume.test.ts`
  needs #4482's `deep-evidence` built under `target/`; the base report was read after `cargo build -p deep-evidence
  --release`.

## Run them

```sh
cargo build -p deep-evidence --release
NO_COLOR=1 npx vitest run tests/acceptance/4597 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4597/tsconfig.json
```

`lane.json` runs the folder alone, with `ac1-scrubber.test.ts` marked as timed and `ac2-regressions.test.ts` marked as
slow. Running them needs no hub, network, model or GPU.

## What the implementer provides outside this folder

- `scrubText`, `scrubValues`, `scrubPrefix` and `patternMatches` keep their signatures and exports, stay synchronous,
  and give the base's output on every case above.
- `scrubText` scrubs through one long-lived native helper process, started once and kept across calls. The helper must
  descend from the Node process that calls it. Any name is accepted, as long as it isn't `node`.
