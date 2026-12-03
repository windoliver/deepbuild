# Acceptance tests for #4470: an open multi-line secret and a large held value across archive passes and parts

Written first, blind, by a job that saw only issue #4470, the design and base commit `36b555535` (`origin/main`). No
implementation existed. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a
blind redraft of this job (design: Dogfooding).

## What was read

- Issue #4470 as of December 2, 2026 (open): its two findings, Scope, three acceptance criteria and Proof. Epic #4366
  and #4369 were not needed.
- The design: `node scripts/design-section.mjs --issue 4470` (Privacy). AGENTS.md and GLOSSARY.md.
- At the base, for surfaces and never for expected values: `packages/archive/src/index.ts` (`openArchive`, `pass`,
  how a copy's parts are recorded), `copy.ts` (`PART`), `copy-file.ts`, `copy-worker.ts`,
  `packages/evidence/src/scrub.ts` and `scrubbing.ts`, the gitleaks `private-key` rule, `scripts/proof-change.mjs`
  (`criterionId`), `scripts/repo-rules.mjs` (its secret kinds) and `scripts/twins-lint.mjs`. `tests/acceptance/20/helpers.ts`
  for driving the archive, `packages/archive/test/multiline-tail.test.ts` and `stable-scrub-tail.test.ts` for how a
  pass over a live transcript is written, and `tests/acceptance/4430/` for the format.

## Run them

```sh
npm ci
npm run build --workspaces
JAVA=<a java 11+> TLA2TOOLS=<path to tla2tools.jar> node node_modules/vitest/vitest.mjs run tests/acceptance/4470
node node_modules/typescript/bin/tsc -p tests/acceptance/4470/tsconfig.json
```

Run from the checkout's root with the repo's Node (24.22). The folder takes about 10 seconds, plus TLC's run. No hub,
no cargo build, no network and no model is needed. The only process started is TLC under `JAVA`. Without `JAVA` the
test runs `java` from `PATH`. If no Java runs, or `TLA2TOOLS` names no file, the model test fails with a message
starting `BLOCKED:`. It never passes in that case. The folder runs with the parallel suites and has no `lane.json`.

## The surfaces

- **`split-key.test.ts`** and **`held-boundary.test.ts`** drive the archive only through `openArchive`, by #20's
  `openWorld` and `openArchiveOn`: a real record and evidence store in a temp hub folder, a Claude Code transcript
  written where its facts put it, and `archive.pass()`. What was stored is read back from the store by the hashes each
  `transcript.archived` event names: every hash in its `evidence`, so every part and the joined copy, of every event,
  not only the newest. The expected copy is `redacted(source, held)`, the store's own ingestion scrub of the whole
  transcript.
- **`model.test.ts`** runs TLC on `formal/tla-trust/ArchiveScrubAndRotation.tla` with the `.cfg` of the same name beside
  it.

## Criteria to tests

Each tag is `#4470.` plus the first 8 hex of the SHA-256 of the criterion's text, trimmed and with white space
collapsed, as `criterionId` computes it from the issue's body.

| Tag | Criterion | File | Test |
|---|---|---|---|
| `#4470.1cc0cdd1` | Hardened model passes with 0 violations | `model.test.ts` | TLC checks formal/tla-trust/ArchiveScrubAndRotation.tla with its .cfg and finds 0 violations of ZeroCrossPassMultilineLeak, ZeroLargeSecretBoundaryLeak |
| `#4470.c1a7eff1` | Two-pass split key, 0 raw base64 key lines | `split-key.test.ts` | a key whose BEGIN line and first base64 lines arrive in pass 1, read again by passes over the unchanged bytes, and whose rest and END line arrive in pass 2, is redacted whole with 0 raw base64 key lines in any stored part of any pass |
| `#4470.ee2c7b2c` | Held secret > 25 KB across `PART` | `held-boundary.test.ts` | a held value of 30,000 bytes placed across the PART cut and the 64 KiB lookahead, raw in 6 positions and as base64 in 1, is redacted whole … |
| `#4470.ee2c7b2c` | | `held-boundary.test.ts` | a held value of 30,000 bytes across the PART cut and still being written at the transcript's end, read by repeated passes before the rest arrives, is never stored in part |

### Model (`#4470.1cc0cdd1`)

Asserted: the `.tla` and `.cfg` exist; the `.cfg` has an `INVARIANT(S)` section; each invariant is defined in the
`.tla` and named in the `.cfg`; TLC prints no `is violated`, `Error:` or `TLC threw`; TLC prints
`Model checking completed. No error has been found.` and exits 0. The test checks the invariants by name and does not
parse their bodies; what they state is the model's.

### Split key (`#4470.c1a7eff1`)

The transcript gets one plain message, then the issue's RSA BEGIN line and the key's first 10 base64 lines, the
first starting `MIIE`. Three passes run over those bytes unchanged. Then the other 10 lines, the END line and a plain
line are appended and two more passes run. Asserted:

1. The store's ingestion scrub of the whole transcript leaves none of the 20 base64 lines (a check on the fixture).
2. No stored part or copy of any `transcript.archived` event holds any of the 20 lines.
3. The newest copy reads back as the whole transcript, redacted.

On the base, the first pass withholds the open block, and the second, over the same bytes, stores lines 1 to 10 raw
(`transcript.archived #2`). The key is 20 lines of 64 characters of plain made-up text, not key material, and its
`PRIVATE` is split in the source so the repo's secret scan does not flag the file.

### Held value (`#4470.ee2c7b2c`)

The held value is 30,000 seeded letters and digits, over the issue's 25 KB and over its 21.8 KB bound, on one
transcript line. Each test asserts that no stored part or copy of any `transcript.archived` event holds any 64-byte
slice of the value or of its base64, and that the newest copy equals `redacted(source, [held])`.

- The whole-file test writes 7 transcripts, each over `PART` + 64 KiB past the value, and runs one pass. The value
  starts at: across `PART`, ending 100 bytes past `PART`, across `PART` − 64 KiB, across `PART` + 64 KiB, ending 100
  bytes past `PART` + 64 KiB, across 2 × `PART`, and its base64 across `PART`.
- The live test writes the transcript up to 2,000 bytes past the middle of the value, which straddles `PART`, runs
  three passes over it unchanged, appends the rest and runs one more.

On the base the whole-file test passes: with the whole transcript present, the base's `scrubPrefix` already takes its
lookahead from the value's length. It was not weakened. Two planted scrubs were tried against it and it still passed:
cuts allowed through a mask, and a lookahead of 64 KiB whatever the value's length. That part of the issue's finding 2
(the fixed 65,536 margin in the copy's read loop) could not be made to leak through `openArchive` here. The live test
fails on the base: the repeated pass stores the value's first half raw.

To check the tests can pass, `copy-file.ts`'s last flush was changed on disk to never pass `final = true`, the archive
was built, the two archive files were run, and the base file was copied back and rebuilt at once. All three tests
passed. That edit is not a proposed fix.

## Twins

`twins.json` names one twin, `final-flush-while-writing`, for `#4470.c1a7eff1` and `#4470.ee2c7b2c`. It plants the
issue's wrong program, a pass that ends a copy with `final = true` while the session is still writing, so it stores
an open block whole and the next pass starts at `before.size` with nothing carried. Its `lines.json` edits the base's
line `while (used > context && await flush(stable ? true : 'growing'))` in `packages/archive/src/copy-file.ts`. The
fix is likely to change that line. If it does, the implementer replaces the `find` text with the fixed line, keeping
`wrong` as it is. The base already does this on a pass over unchanged bytes, and both tests fail there
(BASE-FAILURE.txt); the twin does it on every pass.

## Readings where the issue and the design leave a choice

- **Pass 1** includes every pass the archive runs over the same unchanged bytes, as the hub runs one at start,
  hourly and at SessionEnd or on demand. The test runs three.
- **"0 raw base64 key lines stored in either pass"** is read over every evidence hash of every `transcript.archived`
  event, parts and joined copies alike.
- **"100% redacted"** for the held value is read as no 64-byte slice of the raw value or its base64 in anything stored,
  and the copy equal to the ingestion scrub of the whole transcript.
- **"Split across `PART` boundaries"** is read as the value crossing the 1 MiB cut, or the 64 KiB lookahead before or
  after it.

## Not asserted

- That all `packages/archive/test/` and `packages/evidence/test/` suites pass unchanged: the implementer's to show.
- The JSON `private_key` field trigger, the Rust streaming scrubber (#4369), and the persisted continuation boundary's
  shape. Those are the implementation's.
- What the final copy is at `SessionEnd` for a block that never closes.

## What this job did besides writing

The planted scrubs and the never-final flush were each made by editing one source file on disk, building its
package, running the one test, and copying the base's file back and rebuilding at once. `git status` showed only this
folder afterwards. `scripts/repo-rules.mjs` passes its secret scan with this folder in it; it reports
`FAIL physics-build`, `BLOCKED deps` and `BLOCKED licenses` because cargo is not installed in this checkout's
environment, and none names a file here.
