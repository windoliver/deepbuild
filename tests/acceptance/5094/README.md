# Acceptance tests for #5094: a session page draws its status line once

Written first and blind, at base commit `2d2c300ce` (Merge pull request #5095), from issue #5094 (no comments: its
problem, cause, two acceptance criteria) and the base, before any implementation. `design-section.mjs --issue 5094`
finds no design section the issue links. The implementing agent does not edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5094; #1461, #629, #4435 and #4439 only as the issue names them.
- At the base: `crates/deep-app/src/views.rs` (the session page: `reads("line-status", …)` and the return card
  `reads("return-card", …)`), `crates/deep-app/src/rows.rs` (`status`/`marked`: one label named `<mark> <words>`),
  `crates/deep-replica/src/replica.rs` (`surfaces`, which reads both nodes' labels).
- The suites `1462` (its helpers, fixture `fixtures/record.events.jsonl` and its `deep-drive` replica), `3234`,
  `1461`, `629`, `1738` (wired as `acceptance_1738` from `1738-redraft-4382/titles.rs`), `326/surfaces`, and the grep
  of `tests/acceptance` for `line-status` and `return-card`.

## How to run

With Node 24.22 and the arm64 cargo first on `PATH`, after `npm ci && npm run build --workspaces`, on macOS (the
replica draws on macOS only; elsewhere `page.test.ts` fails `BLOCKED:`):

```sh
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5094 --no-file-parallelism --testTimeout=900000
node node_modules/typescript/bin/tsc -p tests/acceptance/5094/tsconfig.json
```

`page.test.ts` builds the plain `deep-drive` through `../1462/helpers.ts` (`cargo build -p deep-replica --bin
deep-drive`); `pinned.test.ts` runs one `cargo test` target. Prebuilding them under `node scripts/throttle.mjs build
-- cargo build --locked -p deep-replica --bin deep-drive` and `… cargo test --locked --no-run -p deep-app --test
acceptance_1738` keeps the run inside its cap. No lane file: the
suite needs no alone run (other suites build the same plain `deep-drive`; `--no-file-parallelism` keeps its own two
files apart).

## The criteria

| Criterion | Test |
| --- | --- |
| `#5094.75b3bd48` a session page never draws two identical status lines; drawn once when the card adds nothing | `page.test.ts`: the replica on #1462's fixture opens `session/<id>` of "Cart totals" and reads its page node. The page's labelled nodes (text runs aside) that read `<title> · …` after their mark must include `Cart totals · needs you` and hold no name twice; the drawn text runs inside the page must hold `Cart totals · needs you` exactly once. The second test reads every one of the fixture's four sessions' pages the same way: no status words named or drawn twice. |
| `#5094.db7251b1` the tests that pin `line-status` and `return-card` still pass | `pinned.test.ts`: runs `cargo test -p deep-app --test acceptance_1738` (reads `line-status`'s label); it must exit 0. Partial: see below. |

## Readings where the issue leaves a choice

- **Which line goes.** Not prescribed. A status line is a page node whose accessible name reads `<title> · <state>`
  after its status mark, and the drawn run of those words. Either node may go, or the card may say more (`… · <what
  came back>`): each passes, as long as `Cart totals · needs you` is still read once.
- **"Identical."** Same accessible name, or same drawn text, within the page node (`session/<id>`); the list's row on
  the left is outside the page and not counted.
- **Criterion 2's reach.** The issue names "the suites for #1461 and #629", but neither names either node: no file
  under `tests/acceptance/1461` or `tests/acceptance/629` holds `line-status` or `return-card`. The tests that do read
  them by id are `acceptance_1738` (line-status), `326/surfaces` (both, through `Replica::surfaces`) and
  `3234/terminal.test.ts` (the card's words for an unseen answer). `pinned.test.ts` runs only the first.
  `326/surfaces` is one `harness = false` binary that can't run one check alone, and at the base it already fails on
  something else (`surfaces.rs:376`, "0 devices played a sound for ask:…", a notification sound), so a test running
  it could never pass and proves nothing about this issue. Not run here, and so not proven by this suite:
  `326/surfaces`'s line and return-card reading, `3234/terminal.test.ts` (a 40-minute world with real hubs, past this
  suite's 20-minute cap), #629's `screens.test.ts` (bound values drawn under the return card; a taste call), and the
  whole #1461 suite. Those stay with the PR's verifier (run them, or cite main's watch). If the change drops the
  `return-card` node, `326/surfaces` and 3234's test read it no longer and the change needs an approved proposal, as
  the criterion says. Criterion 2 is therefore only partly automated here.

## At the base

See `BASE-FAILURE.txt`: both `page.test.ts` tests fail at their assertions on the two identical lines; `pinned.test.ts`
passes.
