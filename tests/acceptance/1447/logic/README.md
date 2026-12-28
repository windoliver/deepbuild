# #1447 acceptance tests, part L: deep-logic alone, and the budget

Blind acceptance tests for windoliver/deepbuild#1447 ("Ask for a picture while a game plays: logic names a locked
template and gets a request's number, the answer arrives recorded by hash, and replay calls nothing"), part L: AC6, AC7
and AC9. Part H (a real hub, AC1 to AC5 and AC8) is `../hub/`. Written at base `850a2d2bf1267211780180b489cc7612e5368b2b`
by a job that saw only the issue, the design and the base commit; no implementation of #1447 existed. The implementer
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- The issue, `gh issue view 1447 --repo windoliver/deepbuild`, and its nine criteria.
- `node scripts/design-section.mjs --issue 1447`: Pictures a game asks a model for while it plays; Logic: between-step
  services; Logic: readings; Input track entries; Generation job. AGENTS.md.
- The owner's surface brief for #1447's blind parts (the facts of the base and the output contract this suite tests).
- For surfaces and harness only: `../../533/` (README, `helpers.ts`: `start`, `replies`, `assemble` and its WAT
  assembler, imported read only), `../../210/` and `../../213/` (pieces, sources, the services region and
  `services_at`), `../../125-redraft-ac17a/` (a timed test judged by `judgeLimit` with `loads` and `idle`),
  `../../550/helpers.ts` and `../../1662/helpers.ts` (a merge-base export with `git archive`),
  `../../1915/fixtures/planted/atlas.mjs` (`encodePng`, imported read only), `scripts/benchmark.mjs`
  (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`), `scripts/lanes-lists.mjs` (what `lane.json` holds),
  `scripts/proof-change.mjs` (`criterionId`). At the base: `crates/deep-logic` (`lib.rs`'s calls, the step record in
  `world.rs`, `services.rs`, `piece/checks.rs`'s `players`), `crates/deep-canvas-sandbox/src/check.rs` (the import rule).

## Criteria

IDs are `#1447.` and the first 8 hex digits of SHA-256 of each checkbox's text, trimmed, whitespace collapsed
(`scripts/proof-change.mjs`'s `criterionId`), recomputed from the live issue.

| AC | ID | Criterion | File |
|---|---|---|---|
| 6 | `#1447.f4c2b0fa` | A piece with `live` in a match is refused at check, naming the item | `ac6-match.test.ts` |
| 7 | `#1447.a23d774d` | Logic's import list stays empty: the sandbox subset check still refuses a planted program that imports a network call | `ac7-imports.test.ts` |
| 9 | `#1447.ed4c980c` | Budgets, on the reference Mac in the local preflight, compared with the merge base: a piece with no `live` block changes no frame hash and adds no step time | `ac9-budgets.test.ts` |

## Tests

| Test | What it asserts |
|---|---|
| `AC6 #1447.f4c2b0fa a two-player piece whose item declares live is refused at check and at open …` | `players: 2` and an item `painter` with `live: {sky}`, `services: {"gen.ask@1"}`, source `sky` of shape `asset`: `check` and `open` each answer `{ok: false, code: "logic_refused", item: "painter", refusals: [{rule: "live", template: "sky", what}]}`, `what` naming `painter` and a match. The same piece with no `players` is admitted at `check`. |
| `AC6 #1447.f4c2b0fa planted live_in_match_admitted …` | `deep-logic --planted live_in_match_admitted` admits the match's piece at `check`, and the same judge fails, naming `painter`. |
| `AC7 #1447.a23d774d an item asking gen.ask@1 with live templates and no import is admitted …` | The asking program (one `gen.ask@1` request at step 0, imports nothing) is admitted at `check`; the same program importing `net.fetch (i32, i32) → i32` and calling it is refused: `{ok: false, code: "subset_refused", item: "painter"}` with a refusal `{rule: "import", import: {module: "net", name: "fetch"}}`, and no refusal of another rule. |
| `AC7 #1447.a23d774d the same program asking through an imported gen.ask@1 query function is refused …` | The asking program importing `gen.ask@1.query (i32, i32)` (the in-step service shape) is refused the same way, naming `gen.ask@1.query`. |
| `AC9 #1447.ed4c980c a piece with no live block plays 600 steps to the merge base's step hashes …` | The change opens a piece with `live` and `images` and its step records carry `frame` and `images` (so the run compares the change, not the base twice). Then a piece with no `live` block (one 60 Hz item reading an `each` scalar source, a wind value appended every 60 steps) plays 600 steps in a session in the change's and the merge base's release `deep-logic`: every step record's item hashes and arrays, every step reply's `deep_hash` and the recorded track are equal, and no step record carries `frame` or `images`. |
| `AC9 #1447.ed4c980c a piece with no live block adds no step time …` | The same gate, then a warm-up and five runs; a run plays the piece in both binaries (order alternating) and reads the change's step time over the merge base's (each the median, over the play's 10 `step` calls of 60 steps, of a call's wall time over 60). Judged by `scripts/benchmark.mjs`'s `judgeLimit` against 1.05 with `fingerprint()`, each run's `loads` and its `idleSince` reading: FAIL fails; INCONCLUSIVE (off the reference Macs, loaded, on battery) throws `INCONCLUSIVE:`, never a pass. |

Test count: 2 + 2 + 2 = 6. `twins.json` maps AC6 to its planted switch; AC7's planted programs are programs, not
switches, and AC9 has none (the base itself is its comparison).

## Programs and pieces

`programs.ts`, WebAssembly text assembled by #533's assembler: `asker` (memory of one page, `reads_at` 0, `writes_at`
4,096, `services_at` 8,192; at step 0 one `gen.ask@1` request, template 0 with `weather` 1, the list's `stormy`, and
`hour` 18; each step copies the request's number from a result into `shown`), the same with one import (`NET_FETCH`,
`GEN_ASK_QUERY`), and `plain` (no services; 2,000 xorshift rounds a step, its `wind` reading's count times its first
value folded into `level`). `helpers.ts`: the builds, `deep-logic` runs, the live piece (`sky`: "A {weather} sky over
the harbour at {hour} o'clock, painted in flat colours", `weather` a list of three, `hour` 0 to 23, 256 × 128, 6 a
minute, a 16 × 8 PNG fallback in the piece's assets). `played.ts`: AC9's piece with no `live` and its 600-step play.

## How to run

```sh
npm ci --ignore-scripts
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/1447/logic --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
npx tsc -p tests/acceptance/1447/logic/tsconfig.json
```

What a run builds, honoring `CARGO_TARGET_DIR` (else the checkout's `target/`), with `CARGO_INCREMENTAL=0` and
`CARGO_PROFILE_DEV_DEBUG=0` unless set and Homebrew's rustup on PATH when present, git's `GIT_DIR`-style variables
stripped from every git and cargo it runs:

- `cargo build --locked --release --bin deep-logic` in the checkout, copied to a temp folder (every file).
- #533's WAT assembler (`tests/acceptance/533/wat`, read only) into `<target>/acceptance-533-wat/`.
- AC9 only: the reference commit, `git merge-base HEAD origin/main` (or `HEAD^1` where HEAD is it, as #550's suite
  reads it), exported with `git archive` into `<target>/acceptance-1447-logic/base-<12 hex>/tree` and built there with
  `cargo build --locked --release --bin deep-logic` under its own `CARGO_TARGET_DIR`,
  `<target>/acceptance-1447-logic/base-<12 hex>/target`. The export is kept for the next run.

A build that fails is `BLOCKED:` with cargo's error. No process is stopped by name or port; each `deep-logic` this suite
starts ends when its input does.

## Surfaces beyond the brief (mine)

- A logic item in deep-logic's piece is `{kind: "logic@1", params: {...}}`, as #533's and #210's suites write it, and
  `live` sits in `params` beside `services`; `images` and `players` sit on the piece.
- The match's piece is `players: 2`; "played alone" is the same piece with no `players` field.
- AC7's network call is an import `net.fetch (i32, i32) → i32`; its second planted program imports
  `gen.ask@1.query (i32, i32)`. Both are refused by the sandbox subset check's import rule as the base reports it
  (checked at the base on the same programs in an item with no `live` and no `services`): `{ok: false, code:
  "subset_refused", item, refusals: [{rule: "import", what, import: {module, name}}]}`, with no refusal of another rule
  (the program without its import is admitted).
- AC9's "frame hash" for a piece with no `live` (so no `images` and no `frame` field) is what its frames draw: every
  step record's item hashes and arrays, and the session's `deep_hash`. "Compared with the merge base" is a release
  `deep-logic` built from the reference commit's export. "Adds no step time" is the change's step time over the
  merge base's within 1.05 (the timing lane's 5% margin floor, the tolerance AC1 names), each the median, over the
  play's 10 `step` calls of 60 steps, of a call's wall time (its line written to its reply read) over 60. The piece's program
  runs 2,000 rounds of a 64-bit xorshift a step.
- AC9 gates on the change opening a piece with `live` and `images` whose step records carry `frame` and `images`, so a
  run that builds the merge base twice can't pass.

## Harness checks at the base

Before the base run, a probe (not committed) drove these programs and pieces through the base's release `deep-logic`:
every program assembles; `plain`'s piece is admitted, its layout puts `reading:wind` at the read region's offset 0 (264
bytes) and the seed after it, and an appended wind value of 2.5 reaches `level` at step 0; `asker`, `asker` with
`net.fetch` and `asker` with `gen.ask@1.query` in an item with no `live`, `services` or `asset` source are admitted, and
refused `subset_refused` naming each import, respectively; every piece with a `sky` source of shape `asset` is refused
`bad_input` naming `sky` ("shape is scalar, vec, layout or series"); `--planted live_in_match_admitted` exits 2 with
`bad_input`. The merge-base path ran whole once: the reference `27723e6bd2f6` (HEAD^1, since HEAD was the merge base)
exported and built in release in 710 s under load, and a 600-step play (in 10-step calls, a draft since moved to 60)
gave equal step hashes, arrays, deep hashes and tracks in both builds. Step times read under a load average near 57 on
18 cores scattered from 0.62 to 3.4 of the base's, which is why a run takes the median call and why `judgeLimit` reads
such a machine INCONCLUSIVE (under one idle core), never a pass.

`BASE-FAILURE.txt` is the run at the base.
