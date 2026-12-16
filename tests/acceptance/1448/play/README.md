# #1448 acceptance tests, part P: playtests with no model, and deep-logic's check

Blind tests for windoliver/deepbuild#1448 ("Live pictures are checked one by one before they show, capped by spend, and
a game must pass its goals with no model answering"), part P: AC2, AC3 and AC5. Part H (a real hub, AC1, AC4, AC6, AC7
and AC8) is `../hub/`. Written at base `38a7d6954914aff2f895ab8d842bec7c6d6a45d8` by a job that saw only the issue, the
design and the base commit; no implementation of #1448 existed anywhere it could read. The implementer doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- The issue, `gh issue view 1448 --repo windoliver/deepbuild`: scope, fields, eight criteria, proof.
- `node scripts/design-section.mjs --issue 1448`: Pictures a game asks a model for while it plays; Generation job; Check
  input: playtest; Play interface `game.play@1`. AGENTS.md.
- The owner's surface brief for #1448's blind parts (facts of the base and the output contract: the live template's
  typed slot and `safety`, `live.fallback`, `live.recorded`, the replica's `live` on `play`, the planted replicas and
  deep-logic's plant).
- For surfaces and harness only: `../../184/` (README, `helpers.ts`: `Replica`, `driveBin`, `tempDir`, a pool of
  `deep-drive` replicas as the hub's replica, the extension host with the playtest extension through `runCheck`),
  `../../1048/helpers.ts` (the host's `http` seam), `../../1447/logic/` (README, `helpers.ts`: the `sky` template, its
  fallback PNG, the piece's `live`, `sources`, `services`; `ac6-match.test.ts`'s refusal judge), `../../1447/hub/README.md`,
  `../../533/helpers.ts` (`assemble`, `logicBin`, `start`, `replies`, `checkCall`, `openCall`), `../../1915/fixtures/
  planted/atlas.mjs` (`encodePng`). At the base: `crates/deep-logic/src/pictures.rs` (templates, `gen.ask@1`'s request
  and result, the asset reading's 40 bytes), `crates/deep-logic/src/world/world_impl.rs` (the read region of an `each`
  reading), `crates/deep-replica/src/drive/play.rs` and `deep_drive.rs` (the play call, `evidence`, planted replicas),
  `packages/checks/playtest/index.ts`, `run.ts`, `iface.ts` (goals as expressions), `packages/hub/src/core.ts` (the hub
  passes `evidence` on a play), `packages/conformance/src/slot-types.ts` (`readings`, `readout`), `scripts/proof-change.mjs`.

## Criteria

IDs are `#1448.` and the first 8 hex of SHA-256 of each checkbox's text, trimmed and whitespace collapsed
(`scripts/proof-change.mjs`'s `criterionId`), recomputed from the live issue.

| AC | ID | Criterion | File | Planted twin |
| --- | --- | --- | --- | --- |
| AC2 | `#1448.283c5c1c` | A game whose win needs a picture to arrive fails `live.fallback`, naming the goal. The same game with its goal fixed passes | `ac2-fallback.test.ts` | `DEEP_DRIVE_PLANT=live-fallback-answers` |
| AC3 | `#1448.635bcba4` | A template with a typed slot and no `safety` is refused at check, naming the slot | `ac3-typed-slot.test.ts` | `deep-logic --planted typed_slot_unchecked` |
| AC5 | `#1448.cdd09c86` | A gate run pointed at a live endpoint is refused, naming the endpoint, and `live.recorded` makes zero calls beyond its stand-in | `ac5-recorded.test.ts` | `DEEP_DRIVE_PLANT=live-endpoint-unchecked` |

## Tests

| Test | What it asserts |
| --- | --- |
| `AC2 #1448.283c5c1c live.fallback answers every ask refused: …` | `live.fallback` on the game that needs a picture (`painter.won` set only by a `ready` reading) ends `failed` with a failure starting `playtest.goal_missed` that names the goal `painted`; each of its 3 runs' bot plays tells the replica `live: {refuse: true}` and its reply's `live` log answers the ask `refused` with no `sha256`, template `sky`, prompt the locked text filled. The same game with its goal fixed (`won` set once the reading settles, in any state) passes with `testsRun` 3, every ask again answered `refused`. |
| `AC2 #1448.283c5c1c planted live-fallback-answers: …` | On replicas started with the plant, the runs' `live` logs answer `ready` with the fallback's hash, and the AC2 judge fails, naming `painted`. |
| `AC3 #1448.635bcba4 deep-logic refuses a typed slot with no safety …` | A template `sky` with the typed slot `words` (`{typed: "sky_words", max: 40}`, the piece's `text` control `sky_words`) and no `safety` is refused at `check` and at `open`, and with `safety: "none"` at `check`: `{ok: false, code: "logic_refused", item: "painter", refusals: [{rule: "live", template: "sky", slot: "words", what}]}`, `what` naming `words`. With `safety: "test.sky.safe"` `check` admits it. |
| `AC3 #1448.635bcba4 planted typed_slot_unchecked: …` | `deep-logic --planted typed_slot_unchecked` admits the template with no safety, and the AC3 judge fails, naming `words`. |
| `AC5 #1448.cdd09c86 live.recorded pointed at a loopback endpoint …` | With `live: {answers, endpoint: "http://127.0.0.1:<port>/v1/images/generations"}` (a loopback server that answers a PNG and logs every request): the replica's own play answers `{ok: false, error: {code: "live.endpoint", message}}` naming the endpoint; the check ends `failed`, `testsRun` 0, one failure naming `live.endpoint` and the endpoint; no play of the piece ran a step; the endpoint and the host's `http` client got no call. |
| `AC5 #1448.cdd09c86 live.recorded with the stand-in passes …` | With `live: {answers: [{template: "sky", prompt, sha256}], endpoint: "stand-in"}` (the picture's bytes in the evidence store each play names): the game that needs a picture passes with `testsRun` 3; each run's bot play's `live` log is its one ask answered `ready` with the recorded hash; the asks answered over every play of the piece are 3, and `readings.stand_in_calls` is 3; the `readout` has at least 3 lines naming `sky`; the host's `http` client got no call. |
| `AC5 #1448.cdd09c86 planted live-endpoint-unchecked: …` | On replicas started with the plant, the replica plays the run pointed at the endpoint, and the AC5 judges fail, naming the endpoint. |

Test count: 2 + 2 + 3 = 7. `twins.json` maps each criterion's ID to its planted switch. A twin test passes only when its
judge finds the failure its plant causes; a world that can't start (no such plant, no such check kind) fails it.

## How to run

```sh
npm ci --ignore-scripts
scripts/lease npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-logic
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -p deep-replica --bin deep-drive --features env-plants
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1448/play \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1448/play/tsconfig.json
```

Each file builds what it drives through the imported helpers (honoring `CARGO_TARGET_DIR`, else the checkout's
`target/`): `deep-drive` debug with `env-plants` (#184's `driveBin`), `deep-logic` debug (#533's `logicBin`), and #533's
WebAssembly assembler. A build that fails fails its test. AC2 and AC5 run on macOS only (the replica's binaries exit
elsewhere); off macOS they fail `INCONCLUSIVE:`, never pass. Every replica is a child of the test file, stopped by PID;
no process is stopped by name or port. No real key, model or host outside loopback is used.

## Surfaces beyond the brief (mine)

- **The game** is deep-logic's piece (as #1447's and #184's suites write it): seed 1448, class `figure`, a slider control
  `tap` the bot plays (the program reads nothing of it), a source `sky` of shape `asset`, and one item `painter`
  (`logic@1`, 60 Hz, reads `reading:sky`, writes `won` i32, `services: {"gen.ask@1": {max_per_step: 1}}`, `live: {sky}`)
  whose template is #1447's `sky` ("A {weather} sky over the harbour at {hour} o'clock, painted in flat colours", 256 ×
  128, 6 a minute, #1447's 16 × 8 fallback PNG in the piece's assets). Its program (WebAssembly text, #533's assembler)
  asks once at step 0 for `weather` 1 and `hour` 18, so the prompt is "A stormy sky over the harbour at 18 o'clock,
  painted in flat colours". It reads the `sky` reading's count at the read region's offset 0 and its state at offset 12
  (the `each` region's u32 count, then each 40-byte asset value). The game that needs a picture sets `won` to 1 once a
  reading arrives in state `ready`; **the game with its goal fixed** sets it once a reading arrives in any state.
- **The playtest input**: one policy bot (`tap` from [0, 1] every 0.5 s), 3 runs, seed 1448, span `{steps: 120}`, goal
  `{name: "painted", when: "painter.won >= 1"}`, `frames: {every: 0}`. Fewer runs than the design's default 20, as the
  criteria name no count.
- **`live.recorded`'s `live`** sits in the spec's `play` (the input), beside `piece` and `bots`: `play.live: {answers,
  endpoint?}`. AC5's passing run names `endpoint: "stand-in"`.
- **The hub's replica** is a pool of two `deep-drive` processes behind the extension host's `replica`, which resolves
  `<doc>@1` to the piece and adds `evidence: <a temp evidence store>` to each play (as the hub's own replica does), where
  the recorded picture (a 256 × 128 orange PNG) is kept at `<2 hex>/<62 hex>`. Plays the suite makes itself send the
  same `evidence`.
- **A run's plays** are read from the pool's log: a play of the piece with a bot that answers `ok` with steps over 0 is
  one run's (the zero-step play before any run and the replays without a bot are left out).
- **"Zero calls beyond its stand-in"** is read as: the asks the stand-in answered (the `live` rows of every play of the
  piece) are the runs' asks, `stand_in_calls` counts exactly them, and neither the loopback endpoint nor the extension
  host's `http` client (#1048's seam, which refuses and logs every call) is called.
- **The typed slot's piece** (AC3) is the same item with the template `sky` holding `words: {typed: "sky_words", max:
  40}` ("A sky over the harbour with {words} written in the clouds, painted in flat colours") and the piece's control
  `sky_words: {kind: "text", text: {max_bytes: 64}}`; the safety check it names when admitted is `test.sky.safe`.

## Harness checks at the base

A probe (not committed) drove the suite's pieces through the base's `deep-logic` and `deep-drive`: the programs
assemble, both games are admitted, each asks once at step 0 with the prompt above, a reading appended after step 0 is
stamped at step 1, and `painter.won` then reads 1 for the game that needs a picture only on a `ready` reading and 1 for
the game with its goal fixed on a `refused` one. `BASE-FAILURE.txt` has the probe's readings and the run at the base:
7 of 7 tests fail, none in the harness.
