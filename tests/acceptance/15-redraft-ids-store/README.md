# #15 blind acceptance redraft: the store's criteria, with IDs in the titles

A blind redraft of eight of #15's criteria, written from the issue, the design and base commit `cc45e8cc9a`, without
reading any implementation of the evidence store or the first draft's test files. Each criterion's ID is written
literally in its `describe` and `it` titles. The tests import the first draft's `helpers.ts` and fixtures read-only.

## What was read

- The issue body (`gh issue view 15`), `AGENTS.md`, and `docs/technical-design.md` (Evidence, Privacy).
- `tests/acceptance/15/README.md` ("The surface under test" and "What each part means"), `tests/acceptance/15/helpers.ts`
  and `tests/acceptance/15/fixtures/` (`sample.jpg`, `sample.mp4`).
- `scripts/proof-change.mjs` (`TAG`, `criterionId`), `scripts/proof-runs.mjs` (assertions on caught errors),
  `scripts/comment-ratchet.mjs`, `scripts/wait-ratchet.mjs`, and `tests/acceptance/5416-redraft-ids/` for form.

The surface is the one the first draft's README defines (`packages/evidence/src/index.ts`, imported by its `.ts` path).
Each ID was recomputed from the issue's criterion lines: the first eight hex digits of SHA-256 of the text, trimmed,
white space collapsed.

## Criteria to tests

| Criterion (short) | ID | Test |
|---|---|---|
| Storing the same bytes twice keeps one file | `#15.65bba2a3` | `store.test.ts` |
| Retention removes expired, keeps cited and archived transcripts | `#15.409cc6eb` | `store.test.ts` |
| Evidence without a redaction label is refused | `#15.16394cf5` | `store.test.ts` |
| PNG without `IEND`, JPEG without EOI, MP4 without `moov` kept as truncated | `#15.241ceb85` | `intake.test.ts` |
| A JPEG to a PNG slot is refused naming both types, slot missing | `#15.630011e5` | `intake.test.ts` |
| A truncated screenshot is refused as a baseline, naming its hash | `#15.6cf7ff5c` | `intake.test.ts` |
| Origin from the connection, kept as agent through a job | `#15.78e1e153` | `origin.test.ts` |
| Changed bytes read corrupt; a put racing retention leaves its file | `#15.910aee85` | `store.test.ts` (two tests) |

`setup.ts` opens a store on a fresh temp root with an injected clock and, for `#15.910aee85`, the `afterExistsCheck` hook.
Failures are read from returned values and from the `code` and `message` of a caught `EvidenceError`, not bare `toThrow`.

## How to run

From the checkout root:

```sh
npx vitest run tests/acceptance/15-redraft-ids-store/
```

Not run by this job; only type-checked (`npx tsc --noEmit -p tests/acceptance/15-redraft-ids-store/tsconfig.json`).

## Planted wrong programs each test must fail on

- `#15.65bba2a3`: a store that writes a new file per put (named by time, a counter or the request) fails at "files
  under the root holding the bytes of <hash>", length 2; one that names the file by anything but the bytes' SHA-256 fails
  at the hash or "files at the layout for <hash>".
- `#15.409cc6eb`: **a retention pass that keeps only what a decision cites** fails at "the 31-day-old archived
  transcript <hash> was removed"; one that ignores `cited` fails naming the cited file's hash; one that removes nothing
  fails at "what the pass removed"; one that drops records but leaves bytes fails at "files left for the expired <hash>";
  one that expires at 10 days fails naming the 11-day-old file.
- `#15.16394cf5`: a store that defaults a missing label (to `unknown` or `complete`) and stores fails at "a put with no
  label: stored"; one that accepts any string as a label fails at `the label "none"`; one that refuses only puts, not
  text, fails at "a text with …".
- `#15.241ceb85`: **a store that checks only the hash and the size** fails at "the slot of the png without IEND (<hash>)",
  reading `captured`, and likewise names the JPEG without `EOI` and the MP4 without `moov`; one that refuses a cut file
  instead of keeping it fails at "is kept"; one that marks every declared file truncated fails at "the slot of the whole
  png"; one that names the wrong part (or nothing) fails at "what the slot of … names as missing". The name is
  checked by containment (`IEND`, `EOI`, `moov` in the slot's and the record's `missing`), since the criterion asks
  that the reading name what's missing, not that it be that word alone.
- `#15.630011e5`: a store that stores the JPEG as captured, or keeps it as truncated, fails at "a JPEG put to a PNG slot";
  one whose reason names one type only fails at "the refusal names PNG" or "names JPEG"; one whose slot reads anything
  but `missing` with that reason fails at "the slot of the refused JPEG".
- `#15.6cf7ff5c`: a decision path that admits any stored file fails at "the truncated <hash> as a baseline", showing
  "<hash> became the baseline"; one that refuses without naming the hash fails at "the refusal names the hash".
- `#15.78e1e153`: **a store that takes origin from the arguments** fails naming the agent's file ("origin of the agent's
  file <hash>, whose call said deepbuild") and the pasted image; **one that gives the job's output origin deepbuild**
  fails at "origin of the job's output <hash>, made from the agent's file <hash>"; one that marks every job output agent
  fails at "made from the journey screenshot only".
- `#15.910aee85`: **a store that trusts the file name** serves the changed bytes and fails at "the first read of <hash>",
  showing "<hash> was served"; one that reports corruption once and then heals by serving fails at the second read.
  **A store that skips the write because the file existed** fails at "files for <hash> after the racing put" (or "<hash>
  reads back"), naming the hash; one that holds a lock `retain` needs while it awaits the hook deadlocks and fails on
  vitest's test timeout.
