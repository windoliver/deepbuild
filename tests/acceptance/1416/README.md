# Acceptance tests for #1416: the hub keeps a whole document only for the current and the last good revision

Written first, blind, by a job that never saw an implementation of #1416; none existed. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

What was read:

- Issue #1416 as of 2026-11-30: its report, Scope, the three acceptance criteria, Proof, Not in scope.
- `docs/canvas-primitives.md#revision` (`node scripts/design-section.mjs --issue 1416`): a revision's fields and states
  (`current`, `last_good`, `superseded`, `refused`), a refusal keeping the last good revision and returning its issues,
  `unintended_removal` for a whole revision that leaves an ID out of `removes`, and "a whole document is kept only for the
  current and the last good revision; older ones, refused ones included, keep a reverse delta or a hash, enough for
  history and `deep_query`".
- At the base (`2ff88ef0f`): `crates/deep-show/src/hub.rs` (`Row`, the show path that pushes a row, `Call::Revisions`,
  `refused_reply`, `issue_reply`), `hub/revise.rs` (`push_row`), `query.rs` (`scene_query`, `query_doc`, `rows_reply`,
  `summary`), `canvas_side.rs` (`deep-show canvas`: its world and call lines, its clock, `READS`, what it keeps of a call),
  `main.rs` (the call grammar: `deep_show`, `revisions`, `deep_query` with `rev`, `items`, `paths`, `at`, `what`),
  `shared.rs` and `shared/calls/history.rs` (the shared path, out of scope), `deep-canvas/src/show.rs` (`whole_diff`),
  `deep-canvas/src/budget.rs` (no budget class, no budget check; a megabyte is 10^6 bytes) and
  `tests/acceptance/3262/` and `2694`'s world, for how a suite drives `deep-show canvas`.

## What the base does

Every `deep_show` of a whole document pushes a `Row` holding the stamped document (`Row.doc`), refused ones included,
and nothing removes a row. `deep-show canvas` also keeps each call that isn't a read as its JSON text, to play it again
for a fresh hub. So the canvas process grows by more than a document per show, and `growth.test.ts` fails at the base:
its peak passes 110% of the 10-show peak long before 1,000 shows. A `deep_query` with a `rev` reads that row's
document; one naming a refused revision answers `{"code":"no_revision"}`. `revisions` lists each row's `rev`,
`base_rev`, `writer`, `hash` and `state`; a refused row reads `refused`. The base exposes a refusal's reason only in the
refused show's own reply (`outcome: refused`, `issues` with the code and the IDs); no later read names it.

## The surface under test

- `deep-show canvas` from this checkout's `target/debug/deep-show`, one JSON line in and one answer line out: a
  `{"world": …}` line (one session, one document on a panel, a temporary evidence folder), then `{"call": …}` lines.
- `deep_show` with a whole `document` and `include: ["issues"]`.
- `revisions` of the document.
- `deep_query` with `rev`: `items` and `paths` (`items/<id>/params/box` of every item a show changed, at `0s`), and
  `what: "summary"`. A query's answer is compared as the JSON text of the side's `reply`.
- The process's peak memory: `VmHWM` in `/proc/<pid>/status` (Linux).

## Defined here, where the issue leaves a choice

- **The 1 MB document:** a board of 1,000 `rect@1` items, each named with 900 characters, at least 10^6 bytes of JSON.
  Show `k` widens item `k mod 1000`, so every show is a new revision. Every show `k` with `k mod 10 = 5` also leaves
  item `(k + 500) mod 1000` out without naming it in `removes`, so it is refused with `unintended_removal`: a tenth of
  the shows are refused ones.
- **AC1:** one process, 1,000 shows; the peak is read after every show. The criterion holds when the peak after 1,000
  shows is at most 1.1 times the peak after 10. Since a peak never falls, the run stops as soon as a reading passes
  1.1 times the 10-show one, and fails there with the readings so far: that is the base's growth curve. Readings at 10,
  20, 50, 100 and every 100 shows are printed (`#1416 growth:`) for the Proof's before and after. The file also checks
  that every good show is accepted, every planted one refused, and that `revisions` still lists all 1,000 rows, 100 of
  them refused, so a program that drops rows doesn't pass.
- **AC2, two readings of "returns what it did before":** `history.test.ts` asks the same queries of each of 40
  revisions right after its show, while it is current, and again after all 40 shows, and wants the same bytes, with no
  kept good revision reading `no_revision`. `merge-base.test.ts` plays the same 40 shows on the merge base's build and
  wants every query answer byte for byte the merge base's, refused revisions included (the base answers those
  `no_revision`). Neither compares against a recorded golden.
- **AC3:** the base exposes the reason only in the show reply, so the test reads it there (`unintended_removal`
  naming the item left out) and reads `refused` for that revision in `revisions` after all 40 shows, with exactly the
  newest good revision `current`. It asks for no new field.

## Run them

```sh
npm ci
cargo build --locked --bin deep-show
node node_modules/vitest/vitest.mjs run tests/acceptance/1416/history.test.ts
DEEP_1416_BASE=<a built checkout of the merge base> node node_modules/vitest/vitest.mjs run tests/acceptance/1416/merge-base.test.ts
node node_modules/vitest/vitest.mjs run tests/acceptance/1416/growth.test.ts --disable-console-intercept
node node_modules/typescript/bin/tsc -p tests/acceptance/1416/tsconfig.json
```

- One file at a time (`lane.json`: alone; `growth.test.ts` is slow).
- `DEEP_1416_BASE` names another checkout at this checkout's merge base with `origin/main`, with
  `target/debug/deep-show` built and no changed files under `crates/`; without it `merge-base.test.ts` is BLOCKED,
  never a pass. At the base itself it is BLOCKED unless a second checkout is named.
- Expected at the base: `growth.test.ts` fails (the peak grows with the show count); `history.test.ts` passes;
  `merge-base.test.ts` passes when given a second checkout of the base. AC2 and AC3 keep what the base already does,
  so their files fail only on a program that loses a revision's bytes or its refusal.
- `growth.test.ts` gives itself 50 minutes and each answer 5; past either it stops the process by PID and reports
  INCONCLUSIVE with the readings taken. Temporary folders are `$TMPDIR/dh1416-*`, removed after each run. No network and
  no model.
