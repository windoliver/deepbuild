# Blind redraft of the first half of #5876's criterion 6 (`#5876.13e84bf5`)

The first blind redraft of this criterion's first half, written from issue #5876's body, the design sections it links
and base commit `acee732048`, where `deep_query` has no `frame_cost` read. No other draft, branch, PR or run log was
read. The implementing agent doesn't edit these files (AGENTS.md, Proof; design: Dogfooding).

The criterion: "The first page of the read is under 2,000 tokens, and with no read made a frame's time is within the
perf lane's margin of the merge base". This folder drafts the first half only.

## The dispute it answers

The first draft's effects fixture was refused `ref_unresolved`: it set `fill.role: accent`, which its document doesn't
define. This fixture is a `board` with one `rect@1` filled with `role: ground`, as the base's own presented board is
(`crates/deep-show/tests/canvas_beside_panic.rs`), and 120 `logic@1` items running one program that writes its step
number. The test asserts it is presented before the read.

## Surfaces and where each comes from

- `deep-show run`, `deep_show`, the board and its helpers: `tests/acceptance/5876-redraft-3c548282/helpers.ts`.
- The request: `deep_query {what: "frame_cost", of: {t: "0s"}, at: "step", window: 120}`, the issue's Fields line,
  with its default `cap` (200); the next page's request adds `cursor` (Fields) set to the reply's `next`, the field
  every paged `deep_query` reply names its next page by at the base (`crates/deep-show/src/query.rs`).
- A page's tokens: its reply's JSON, as `JSON.stringify` writes it, counted by `gpt-tokenizer` 4.0.0's `o200k_base`,
  the tokenizer the repo pins (root `package.json`) and the hub fits replies by (`packages/hub/src/reply-fit.ts`).
- The reference Mac: as in the criterion 2 redraft. Off it the read is INCONCLUSIVE with no number (the issue's Runs
  on line and criterion 5), so a page there holds no rows to judge; the test ends INCONCLUSIVE once the board is
  presented and the read answers.

## The contrast

The criterion names no planted twin. Every logic item has a row (Scope), so the board's 120 rows can't all fit one
page under 2,000 tokens: the test follows `next` page by page, one run each, until the rows it has seen pass 2,000
tokens, and fails if they never do. A read that put every row up to its cap on the first page fails the first
assertion.

## Run it

```sh
npm ci
CARGO_TARGET_DIR=$PWD/target scripts/lease cargo build --locked --release -p deep-show --bin deep-show
CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 90 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/5876-redraft-13e84bf5
npx tsc -p tests/acceptance/5876-redraft-13e84bf5/tsconfig.json
```
