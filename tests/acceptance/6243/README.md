# Acceptance tests for #6243: geo passes its kit, its three grid codes have planted fixtures, and its ledger row is current

Written first, blind, from issue #6243 (its text, two acceptance criteria and Proof, as the brief quoted it), the
design it points to and base commit `658b8cd641` (main), by a job that never saw an implementation; none existed, and
no other branch, worktree or PR was read, nor the live issue. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

| AC | ID | File (tests) |
|---|---|---|
| AC1 | `#6243.59e1d53d` | `kit.test.ts` (4): the kit over geo alone at seed 138 reads PASS in every part and proves each of the three codes by a planted fixture that raises it; then, once per code, the catalog part over geo with that code's fixture taken out fails, naming the code |
| AC2 | `#6243.f38e4079` | `ledger.test.ts` (2): `node scripts/kit-ledger.mjs` exits 0 with its PASS line and no FAIL line; the committed `kit-ledger.json` row for geo is at the digest the kit reports for geo in this tree, PASS, and equals the record the kit writes for geo |

The IDs are the ones the brief gave. Each test's name starts with its ID.

## What was read

- The issue as the brief quoted it.
- AGENTS.md; `docs/technical-design.md`: Dogfooding; `docs/canvas-primitives.md`: the canvas module semantics on
  conformance kits (a release build refuses an implementation that hasn't passed its kit).
- At the base: `scripts/canvas-kit.mjs` (the build command and the `kit` call), `scripts/kit-ledger.mjs`,
  `crates/deep-show/kit-ledger.json` (geo's row: PASS at `f4ac0627…`), `crates/deep-show/src/kit/mod.rs` (`KitCall`
  and its fields, `twins`; the reply's shape; when the ledger is written), `catalog.rs` (`rows`, the catalog part,
  the `code:<code>` and `listed:<fixture>` cases, the `unproved` failure with `issue_code`), `manifest.rs` (fixture
  names) and `fixtures.rs` (`twinned`); the three codes' names in `crates/deep-canvas-geo/src/module.rs`;
  `tests/acceptance/2362/` and `tests/acceptance/2085/` (README, helpers, kit tests); `scripts/wait-ratchet.mjs`,
  `scripts/comment-ratchet.mjs` and `scripts/alone-lint.mjs` (markers and lane files).

## Run them

```sh
npm ci && npm run build --workspaces                  # once
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/6243 --no-file-parallelism --testTimeout=600000
rm -rf tests/acceptance/6243/node_modules/.vite
node node_modules/typescript/bin/tsc -p tests/acceptance/6243/tsconfig.json
```

- Each file builds `deep-show` once as `scripts/canvas-kit.mjs` does (`cargo build --locked --bin deep-show`, in the
  checkout, honoring `CARGO_TARGET_DIR`) and copies the binary to a temporary folder; a test that needs it fails with
  cargo's error if it didn't build. `ledger.test.ts`'s first test runs `node scripts/kit-ledger.mjs` itself, which
  builds the same binary; the cargo environment is the test process's, so set the `CARGO_*` variables for the whole
  run, as above, or the script rebuilds.
- Nothing in the checkout is written but cargo's `target/`: every kit run gets a temporary evidence folder, and the
  runs that write a ledger write it into a temporary copy of `kit-ledger.json`; the committed file is only read.
- `lane.json` keeps the folder alone (`binary:`), as `scripts/lanes-lists.mjs` keeps #2085's and #2362's kit suites.

## Readings where the issue leaves a choice

- **"The kit reads PASS for `geo`"**: the `kit` call over `modules: ["geo"]` at seed 138 (the issue's evidence run;
  138 is also the call's default), every part, the default backends, writing a ledger copy as the script's call does:
  geo's verdict is PASS and each of the eleven parts the issue's evidence line lists is there and PASS, and so is any
  other part the kit runs.
- **"With a planted fixture that raises each"**: the catalog part's case `code:<code>` for each of the three codes
  names a fixture, passes (the kit's own exact-codes rule), and its `raised_codes` hold the code.
- **"With one of those fixtures taken out"**: without editing sources, through the call's `twins` field, which judges
  only the fixtures it names. A first run of the catalog part over geo gives the fixture the code's case names and
  every geo fixture the part reads (its cases' `fixture`s); a second run names every one of those but that fixture,
  each with an empty twin (`{}`, no path, so its document is unchanged). The fixture must be gone from the second run,
  the catalog part and geo must be FAIL, a failure of the part or module must name the code (`issue_code` or the case
  `code:<code>`), the code's case must be FAIL, and the other two codes, where another fixture proves them, still
  PASS. A code a second fixture would also prove is not taken out by taking out one, so that case fails this test:
  the reading is that one fixture is what proves each code.
- **"`node scripts/kit-ledger.mjs` passes with `geo`'s row at the tree's digest"**: the script exits 0 with its PASS
  line and no FAIL or BLOCKED line (the whole script, so a stale row of another module fails it too); and the
  committed row for geo has the digest the kit reports for geo in the same build, verdict PASS, and equals, field for
  field, the record the kit's run over geo writes, so a row edited to the new digest that the kit doesn't find fails.

## Expected at the base

Not run here (the brief keeps cargo and the kit off this machine); expected from the issue's evidence:

- AC1 `kit.test.ts`: the first test fails (geo FAIL, catalog FAIL, the three codes `unproved` with no fixture). Each
  taken-out test fails before it takes anything out: the code's case names no fixture and is FAIL.
- AC2 `ledger.test.ts`: the script's test fails (`FAIL kit ledger: geo: the ledger holds digest f4ac0627…, the tree's is
  62b1fe5d…`, exit 1); the row test fails on the digest (`f4ac0627…` against the kit's `62b1fe5d…`) and the record
  (the kit writes FAIL).

## Not tested, because no criterion reaches it here

`scripts/canvas-kit.mjs`'s run over every module and the other modules' kit verdicts; the release build's seal; what
the three planted fixtures look like or where they are registered.
