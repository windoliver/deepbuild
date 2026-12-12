# #1447 acceptance tests, part H: live pictures on a real hub

Blind tests for windoliver/deepbuild#1447 (ask for a picture while a game plays: logic names a locked template and gets a
request's number, the answer arrives recorded by hash, and replay calls nothing), written from the issue, its design
sections, the owner's surface brief and the base commit `850a2d2bf1267211780180b489cc7612e5368b2b` only. No
implementation of #1447 existed anywhere this job could read. Part L (`../logic/`) holds AC6, AC7 and AC9.

## What was read

- The issue's body: scope, fields, nine criteria, proof.
- `node scripts/design-section.mjs --issue 1447`: Pictures a game asks a model for while it plays; Logic: between-step
  services; Logic: readings; Input track entries; Generation job.
- The owner's surface brief for #1447's blind parts (the logic item's `live`, `gen.ask@1`'s request and result, the
  `asset` reading, image slots and `frame`, `asks`, the hub's `live.play` and `live.replay`, the run file, the planted
  programs).
- At the base, for surfaces and harness only: `../../1446/jobs/` (README, `helpers.ts`, imported read only: the real
  hub in a temp home, meshgen's install, the images@1 model package, the loopback fixture and its call log, `stored`),
  `../../325/helpers.ts` (`control`, imported read only), `../../533/` and `../../210/` (deep-logic's JSON lines, the
  piece, `check`'s layout, sessions named `s1`, a program encoder in bytes), `../../213/` (the services region),
  `../../125-redraft-ac17a/` (a timed test judged by `scripts/benchmark.mjs`'s `judgeLimit`), `scripts/lease`,
  `scripts/lanes-lists.mjs` (lane.json), `packages/hub/src/canvas.ts` (how the hub finds a binary under `target/`).

## Criteria

IDs are `#1447.` and the first 8 hex of SHA-256 of each checkbox's text, trimmed and whitespace collapsed
(`scripts/proof-change.mjs`'s `criterionId`), recomputed from the issue. Every test's name starts `AC<n> #1447.<id>`.

| AC | ID | Part | File | Tests | Planted twin (`DEEP_HUB_PLANT`) |
| --- | --- | --- | --- | --- | --- |
| AC1 | #1447.7ab57628 | H | `ac1-no-wait.test.ts`, `ac1-p99.test.ts` | no step of a 600-step play waits for a 2 s answer and every ask reaches the fixture; the twin; p99 step time within 5% of the piece with no requests (timed) | live-ask-waits |
| AC2 | #1447.f19d14e6 | H | `ac2-replay.test.ts` | the replay gives the run file's frames, each seek equals the frame played there, zero calls; the twin | live-replay-calls |
| AC3 | #1447.1103e731 | H | `ac3-slots.test.ts` | an out-of-list value settles refused with no call; the calls' prompts are the locked template filled, byte for byte; the twin | live-slots-unchecked |
| AC4 | #1447.49ee0a4a | H | `ac4-reuse.test.ts` | one template and slots asked twice in a play and twice in a later one: one call, one hash; the twin | live-no-reuse |
| AC5 | #1447.a4f12659 | H | `ac5-rate-failed.test.ts` | past `per_minute` refused with no call, a 500 settles failed, both images keep the fallback at every step, the play runs on; the twin | live-no-rate |
| AC6 | #1447.f4c2b0fa | L (`../logic/`) | | | |
| AC7 | #1447.a23d774d | L (`../logic/`) | | | |
| AC8 | #1447.e4112fce | H | `ac8-missing.test.ts` | with the answer's picture removed from the store, a replay and a seek end BLOCKED naming its hash and draw nothing; the twin | live-replay-draws-missing |
| AC9 | #1447.ed4c980c | L (`../logic/`) | | | |

`twins.json` maps each criterion's ID to its planted programs. A planted test passes only when its judge finds the
failure its twin must cause; a world that can't start (the base lists no such plant) fails it, never passes it.

## How to run

```sh
npm ci --ignore-scripts
scripts/lease npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -p deep-hook
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-logic
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1447/hub \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1447/hub/tsconfig.json
```

Both cargo builds go to the checkout's own `target/` (no `CARGO_TARGET_DIR`): the hub finds `deep-logic` only there, and
the tests run the same binary, the newer of `target/release/deep-logic` and `target/debug/deep-logic`, for `check`'s
layout and to step a run's piece over its recorded track. Each world is #1446's: a real hub (`deep hub run`) in a temp
home, `DEEP_HUB_PLANT` for a twin, a copy of `packages/jobs/meshgen` installed, then a test package registering one
images@1 model, `easel`, at #1446's loopback fixture (`openFixture`, answering a distinct opaque 256 × 256 PNG per
prompt and logging every call). Calls the install's qualification makes are counted out. No real key, model or host
outside loopback is used.

## Surfaces invented beyond the brief (mine)

- **The piece's item** is written as #533's and #210's suites write it, `items: {painter: {kind: "logic@1", params:
  {program, step_rate: 60, reads, writes, services, live}}}`, with `reads` naming `reading:<template>` for each template,
  `services: {"gen.ask@1": {max_per_step: 1}}`, and writes `results` (i32 × 2 per ask: the request's number and state
  from its gen.ask@1 result, copied at the step after it asked) and one i32 per image slot. Every template's `size` is
  `[256, 256]` (the model's one size) and its `fallback` one baked 256 × 256 PNG in the piece's `assets`.
- **The program** is WebAssembly written as bytes by this suite's encoder (as #210's), exporting `memory` (one page),
  `init`, `step`, `reads_at` 0, `writes_at` 4,096 and `services_at` 8,192, with no imports. Each step it writes the
  request count (0 on a step with no ask) and the scheduled requests, and at the step after an ask copies its result,
  and into an image slot's write the request's number that slot shows. Its write offsets come from `check`'s layout of
  the same piece with a program that asks nothing (#533's way).
- **Reading a run's images** (AC3's refused state, AC5's fallbacks): a session of `deep-logic` opened on the piece with
  the run file's `track` (`open {piece, track}`, session `s1` as #533's suite reads it) and stepped to the last step;
  each step record's `arrays["painter.results"]` and `images`.
- **AC1**: one ask every 50 steps from step 25 (12 asks) in a 600-step play, each a different number in a `{min, max}`
  slot, so each is a call. "Waits for the answer" is a step whose `ns` reaches the fixture's 2 s hold; that failure names
  the step. The p99 test plays a warm-up pair and then five pairs (asking, then the same piece with no asks, each pair
  asking new numbers) and judges each pair's p99 ratio against 1.05 with `judgeLimit`; off the reference Mac or loaded
  it is `INCONCLUSIVE`, never a pass.
- **AC2**: one ask answered and one the fixture answers 500 (so a planted replay that asks again has a call to make even
  if a stored answer would serve the first); seeks to 0, the answer's recorded step and the steps either side, 300 and
  599. The frame at the answer's step must differ from the step before's, so the picture is in the frame.
- **AC3**: `beast` 7 of a 3-entry list is request 3 (step 2); the in-list asks fill to `A fox drawn in ink, 0.25 times
  its height, on a plain card.` and `A badger drawn in ink, 3 times its height, on a plain card.`
- **AC4**: the bird kite asked at steps 2 and 600 of a 900-step play (its first answer long stored by step 600) and
  again in a second play of the same piece: one call in all, four asks ready with the hash the fixture sent.
- **AC5**: a card template at `per_minute` 2 asked three times at steps 2 to 4, and a sign template asked once at step
  5 whose call the fixture answers 500; image slots `first` (the first card), `past` (the third card) and `broken`
  (the sign). `first` must show the fallback before its answer's step and the answer from it on, so the slot is seen
  to change at all.
- **AC8**: "missing" is the answer's file removed from `<root>/evidence/<2 hex>/<62 hex>` after a replay that ended
  `done`; "draws nothing" is no `frames` and no `frame` in the BLOCKED answer.

## Known limits

- Plays that need an answer settled (AC2, AC4, AC5, AC8) give it 9 to 15 s of wall clock; a hub whose drawing job takes
  longer leaves it pending and the test fails rather than passes.
- The p99 comparison is one reading of five pairs, under whatever load the machine has.
