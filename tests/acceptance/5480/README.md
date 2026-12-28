# #5480 acceptance tests: live pictures in the app's player

Blind tests for windoliver/deepbuild#5480 (live pictures in the app's player: a playing canvas hands gen.ask@1 asks
to the hub and records their answers), written from the issue, the design and the base commit
`74c91e49ce8393c83b0788c52a074dc4849f3146` only. No implementation of #5480 existed anywhere this job could read.

## What was read

- The issue's body (scope, two criteria) and #1447's, whose follow-up it is.
- `node scripts/design-section.mjs technical-design.md#live-pictures`; in `docs/canvas-primitives.md`: Logic: readings,
  Logic: between-step services, Port and Input track entries.
- The owner's surface brief for #5480's blind job: a live piece in a canvas document (`params.images` on the logic@1
  item, the image@1 item as the slot, `sources`, the program and fallback read from the hub's evidence store), the
  app's player (`deep show` onto panel `main`, your click and Play through `canvas.user`), what #5480 adds in the hub
  (`live.run {panel}` and its reply, the presented revision drawing the slot's picture), `live.replay` unchanged, and the
  planted programs.
- At the base, for surfaces and harness only, imported read only: `../1446/jobs/helpers.ts` (the real hub in a temp
  home, the images@1 model package, the loopback fixture with its call log and hold, `stored`), `../1447/hub/helpers.ts`
  (`openLive`, the live piece's program encoder `buildPiece`, `runFile`, `framesOf`, `replay`), `../325/helpers.ts`
  (`control`, `run`, `childEnv`), `../3517/helpers.ts` (`asTheApp` for `canvas.user` and `canvas.drawn` as the app,
  `picture` to read a PNG). Read only: `../210/` and `../498/gate/helpers.ts` (the shapes of `input` and `play`),
  `packages/hub/src/hub-canvas.ts`, `canvas.ts`, `live-play.ts`, `crates/deep-show/src/hub/presented.rs`,
  `crates/deep-show/src/ports.rs` (a piece's play starting), `crates/deep-logic/src/pictures.rs`.

## Criteria

IDs are `#5480.` and the first 8 hex of SHA-256 of each checkbox's text, trimmed and whitespace collapsed
(`scripts/proof-change.mjs`'s `criterionId`), recomputed from the issue. Every test's name starts `AC<n> #5480.<id>`.

| AC | ID | File | Tests | Planted twins (`DEEP_HUB_PLANT`) |
| --- | --- | --- | --- | --- |
| AC1 | #5480.1fe10cc1 | `ac1-slot-switch.test.ts` | while the model holds the answer 2 s the app's play runs on (at least a quarter of 60 steps a second) and the panel draws the fallback; once recorded, the panel draws the model's picture and the run's frame changes at the recorded step; two twins | live-app-ask-waits, live-app-keeps-fallback |
| AC2 | #5480.43b4f139 | `ac2-replay.test.ts` | the run `live.run` keeps of the app session replays through `live.replay` to the same frame hashes with no call at the fixture; the twin | live-replay-calls |

`twins.json` maps each criterion's ID to its planted programs. A planted test passes only when its judge finds the
failure its twin must cause; a world that can't start (a hub that doesn't list the plant) fails it, never passes it.

## How to run

```sh
npm ci --ignore-scripts
scripts/lease npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-show --bin deep-logic
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -p deep-hook
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5480 \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Both cargo builds go to the checkout's own `target/` (no `CARGO_TARGET_DIR`): the hub finds `deep-show`, `deep-logic`
and `deep-hook` only there, and won't start without `deep-hook`. Each world is #1447's: a real hub (`deep hub run`) in a temp home, `DEEP_HUB_PLANT` for a
twin, deepbuild/meshgen and a test package registering one images@1 model, `easel`, at #1446's loopback fixture, which
holds every answer until the test releases it. No real key, model or host outside loopback is used.

## Surfaces invented beyond the brief (mine)

- **The document** (`01JB5480D00000000000000001`, 256 × 256, `profile: figure`) holds an image@1 item `picture` (box
  `[0, 0, 256, 256]`, `fit: contain`, `asset` the fallback's hash) and #1447's logic@1 item `painter`: its program,
  `live` template `boat` (`A paper boat on wave {n} at dusk.`, `n` in 0 to 1,000,000, `per_minute` 60, fallback
  #1447's baked PNG), `services: {"gen.ask@1": {max_per_step: 1}}`, `reads: ["reading:boat"]`, and
  `images: {picture: {live: "boat", request: "painter.picture"}}`. The program asks once, `n` 5480 at step 30, and
  writes the request's number into `painter.picture` at step 31. Program and fallback are written into
  `<root>/evidence/<2 hex>/<62 hex>` before `deep show --doc <id> --document <file> --json`.
- **Your click and Play**: `input` down and up at the centre of the presented revision's `rect`, then `play` with the
  down's `serial`, each as `canvas.user` on an app connection.
- **What the slot draws**: the presented revision of the document from `canvas.drawn`, its layer whose `doc` is the
  document, and that layer's `picture` read from the evidence store. The slot draws a picture when the layer's two most
  frequent opaque colours each lie within 48 (RGB distance) of that picture's own two colours; the fallback and the
  model's answer are two-colour striped PNGs far apart in colour.
- **No step waiting**: two `live.run` readings across the fixture's 2 s hold, after the call reached it; fewer than a
  quarter of 60 steps a second between them is a step waiting on the model. The step an answer is recorded at is the
  ask's `step` in `live.run`; the run file's frame there must differ from the step before's.

## Known limits

- The brief's base fact does not hold: at the base, `deep show` refuses the document (logic@1.0 defines neither `live`
  nor `images`, and deep-logic refuses `images` on an item), so no live piece reaches Play in the app. The click and
  Play steps are therefore unproven against the base. `BASE-FAILURE.txt` has the run.
- A play whose ask takes more than 60 s of wall clock to reach the model, or 60 s to settle after its release, fails
  rather than passes.
