# #15 blind acceptance redraft: the scrub criteria, with IDs

A blind redraft of the six scrub criteria of issue #15, written from the issue, the design and base commit
`cc45e8cc9a`, without reading any implementation of the evidence store or the first draft's test files. Each
criterion's ID (`#15.` + the first 8 hex of the SHA-256 of its text, trimmed, white space collapsed, as
`scripts/proof-change.mjs` computes it) is written literally in its `describe` and `it` titles.

## What was read

The issue body; `AGENTS.md`; `docs/technical-design.md` (Evidence, Privacy); `tests/acceptance/15/README.md`
section "The surface under test" and its criterion 13 note; `tests/acceptance/15/helpers.ts` and
`tests/acceptance/15/gitleaks.ts` (imported read-only, with the vendored `fixtures/gitleaks-v8.30.1`);
`scripts/proof-change.mjs` (TAG, `criterionId`), `scripts/proof-runs.mjs` (assertion rule),
`scripts/comment-ratchet.mjs`, `scripts/wait-ratchet.mjs`; `tests/acceptance/5416-redraft-ids/` for form.

The store is reached only through `packages/evidence/src/index.ts`: `openEvidenceStore`, `connect`, the text
sink (`text`, `write`, `close`) and `read`. A scrub-list value reaches the store as the hub would hand it:
`run.held` for a value the hub injected, `run.env` for the environment it passed. Output that can't be
scrubbed is, per that surface, bytes that aren't UTF-8.

## Criteria to tests

| Criterion | ID | Test |
|---|---|---|
| A planted fake API key in a log is redacted before storage | `#15.3ce12c4e` | `redaction.test.ts`: an AWS access key and a GitHub token, no run values |
| Patternless secret, plain, base64 and URL-encoded, split across two chunks; unscrubbable output is `incomplete` | `#15.a6e6d90c` | `redaction.test.ts`: three tests, each cutting the output in the middle of one form; one with non-UTF-8 bytes |
| Every gitleaks default rule at a pinned version redacted; rules with no fixture named | `#15.43657b24` | `gitleaks.test.ts`: v8.30.1, one log per rule, printed list of rules with no fixture |
| `CI=true`, `NODE_ENV=test`, `TZ=UTC`, `PORT=3000` kept; `k3yZ9` and a 24-character `BUILD_ID` scrubbed in every form | `#15.119605ac` | `redaction.test.ts` |
| Base64 after 0, 1 and 2 leading bytes (`al:`, `bob:`, `user:` + secret) in both alphabets | `#15.9ac8218e` | `redaction.test.ts` |
| Seeded property test, 1,000 cases, values of 16 to 4,096 bytes in every form, random chunk cuts; 2 KB value split in its middle | `#15.b09077ac` | `scrub-property.test.ts`: the fast-check property (seed `0xb090`) and one 2 KB test per form |

"Every form" is `everyForm` in the first draft's helpers: raw, URL-encoded in upper- and lower-case hex, and
base64 after 0, 1 and 2 leading bytes in the standard and URL-safe alphabets. A form is gone when its core, the
characters that depend on the value's bytes alone, appears nowhere in the stored bytes (and, where a test
says so, in no file under the store's root).

## Wrong programs each test must fail on

- `#15.3ce12c4e`: a store that writes text as given, or scrubs only values it was handed: fails with
  "the planted AWS access key survived in the stored output". A scrub that blanks the whole log fails on
  `deploy: step 3 of 5` missing.
- `#15.a6e6d90c`: a scrub that knows only patterns: fails naming "the secret's raw form". A scrub that matches
  each chunk on its own: fails in the test whose cut falls in that form, naming it. A scrub without a URL or
  base64 decoder: fails naming "URL-encoded, upper-case hex" or "base64 standard at offset 0". A store that
  keeps the request's `complete` on non-UTF-8 output: fails with "output that cannot be scrubbed kept the
  label complete".
- `#15.43657b24`: a redactor with a hand list of formats (for example AWS, GitHub, Slack and Stripe keys
  only): fails with "gitleaks rule <first rule in config order it misses>: its generated key survived".
- `#15.119605ac`: a scrub of every passed value: fails with "the stored output changed the line
  "NODE_ENV=test"" (or the `localhost:3000` or `12:00 UTC` line). A scrub that goes by names alone
  (`TOKEN`, `KEY`, `SECRET`, `PASSWORD`, `AUTH`): fails with "BUILD_ID <word> in its raw form survived".
  A scrub without decoders fails naming the first missed form of `k3yZ9`.
- `#15.9ac8218e`: a scrub that matches only the secret's own base64: fails with "the secret's base64
  standard at offset 1 (bob:<secret>) form survived" (its url-safe offset 0 first, if it also knows only the standard alphabet). One that knows only the standard alphabet: fails with
  "the secret's base64 url-safe at offset 0 (al:<secret>) form survived". Each form is printed on a plain `step <n> printed <form>` line, not after `Authorization: Basic` or `auth=`, so a pattern rule for those headers cannot scrub it and only the scrub by value is tested.
- `#15.b09077ac`: a scrub that carries a fixed 64-byte window between chunks: fails in the 2 KB test with
  "the 2 KB value split at byte <n> survived in its raw form" (and each other form), and in the property
  with the counterexample. A scrub that rewrites text it shouldn't (normalizes line ends, trims) fails with
  "the same text without the value was not stored byte for byte".

The twins are the implementer's to write against the source.

## How to run

From the checkout root: `npx vitest run tests/acceptance/15-redraft-ids-scrub/`. Not run by this job; only
type-checked and run through the comment and wait ratchets.
