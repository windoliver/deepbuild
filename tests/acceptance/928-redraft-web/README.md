# #928 blind redraft: the web player's pitch ratios and sends beside the app's

This folder redrafts `tests/acceptance/928/ac5-web-player.test.ts`, which was written before any text named a surface to
read in the browser and so always ends BLOCKED. That folder is not edited, and nothing is imported from it or from
another suite. It proves `#928.a07af53a`: "The web player in headless Chrome gives the same pitch ratios and sends in
its analysis bake as the app for the same document and track."

## What was read

- Issue #928, body and comments, as updated 2027-01-01T19:54:09Z, with its Surface bullet's `probe({blocks})` line.
- At the base, `7195dd22ce`: `AGENTS.md`; `docs/canvas-primitives.md` (Document envelope; Logic `logic@1`; Logic:
  occurrences; Occurrence list; Emitter; Spawn; Spawn: tempo grid and air; Spawn: listener, doppler and zones; Export:
  web player; its compressed sound).
- At the base, for surfaces: `crates/deep-show/src/mixdown.rs`, `spawn.rs`, `export.rs` and `export/web_sound.rs`;
  `crates/deep-canvas-media/src/plan.rs`, `mix/spatial.rs` and `lib.rs` (`PLANTED`); `crates/deep-canvas/src/document`
  (`ENVELOPE_KEYS`, `check.rs`); `crates/deep-player/web/element.js` and `src/page.rs` (`probe()`).
- For form and fixtures: `tests/acceptance/928/`, `294/`, `172/helpers.ts`, `169/helpers.ts`, `544/`, `552/`,
  `2760-redraft-ac8/`, `687-redraft-web/` and `1832/README.md`; the headers of `scripts/comment-ratchet.mjs` and
  `scripts/wait-ratchet.mjs`.

No other branch, worktree, pull request, session note or implementation of this criterion was read.

## The criterion

| | |
|---|---|
| Surface, the app | `deep-show run`'s `media_mix` with the document and the track: `mix.emitters.<ID>.blocks` and each `mix.voices[].blocks` |
| Surface, the player | the same document presented and exported by `deep-show run` with `video: {codec: web}` and the same track, its bundle served on 127.0.0.1 and opened in headless Chrome: `probe({blocks: {from, to}})`, which answers `blocks: {emitters: {<ID>: [row]}, voices: [{spawn, occurrence, blocks: [row]}]}` |
| Expected value | for every emitter and voice, the same rows by `t`, each with the app's `pitch` and the app's `sends`, bus by bus |
| Wrong program | a player that plays the piece without the spatial part of its mix plan: every row reads `pitch` 1 and `sends` `{}` |

The criterion's text still says it is BLOCKED until the #172 core slice lands. The issue's comment of
2026-12-31T21:41:45Z says it landed on 2026-11-16, so this test doesn't read BLOCKED for it.

## The piece

Four seconds. A kart's engine, on an Emitter with doppler, passes a walking listener at 30 m/s through a zone that
sends to `lane`. The input track presses `tread` three times; the logic item `stepper` emits an occurrence with a
`point` for each press, and a Spawn with doppler plays a footstep there: 2 m inside the cave's zone, 0.5 m inside it and
1 m outside it. So the voices exist only when the track is played. The program is WebAssembly written in
`fixtures.ts`.

## The test

`web-blocks.test.ts`, one test:

1. The app's readings are not empty: the kart reads a row for each of the 1,500 blocks, ratios above 1.05 and below
   0.95, a send of −9 dB within 0.1 dB and blocks with none; the three voices read ratios other than 1 and, as
   criterion 4 gives them, −6.0 dB, −12.0 dB and no send. Two sides that answer nothing can't pass.
2. The piece is presented and exported to the web.
3. In headless Chrome, over the whole piece and over blocks 600 to 900, the player's rows equal the app's.

1 and 2 need no browser. A missing Chrome or WebGPU adapter throws `BLOCKED`, never a pass.

## Readings where the text leaves a choice

- **`scene` in a presented document.** The issue puts `scene.listener` and `scene.zones` beside the scene's camera, and
  says a piece with an Emitter exports to the web. `media_mix` reads them, and each emitter's place, in the document's
  top-level `scene`. "The same document" is read as that one: the object given to `media_mix` is the object presented
  and exported. At the base the document envelope has no `scene` key, and a presented document that holds one is refused.
- **"The same".** Equal numbers, with no tolerance: the scope says the player's readings equal the app's, and the design
  says evaluated data match. Each row's `gain` and `pan` must be numbers but are not compared, since the criterion names
  only pitch ratios and sends.
- **A voice with no block in the span** may be left out or answered with no rows; both read the same.
- **Spans** start and end on block boundaries, so "the blocks that span covers" has one reading.
- **No play.** The player is read once it is ready, without `play()`: the player works the rows out from its mix plan,
  and seeking equals playing. Nothing sounds, and Chrome is muted.
- **Where the player got its rows.** That it works them out in the browser, and isn't handed the app's rows in the
  bundle, is not tested.

## Planted twin

`twins.json` maps `#928.a07af53a` to it. Its wrong lines are in `twins/web_blocks_without_spatial/lines.json`, in the
line form of `tests/acceptance/1832/README.md`.

| Name | What it does wrong | The assertion that catches it |
|---|---|---|
| `web_blocks_without_spatial` | the web export writes the bundle's mix plan with each voice's doppler and the zones left out, so every row the player reads has `pitch` 1 and empty `sends` | "the whole piece: the player's pitch ratios and sends against the app's", naming `emitter kart` and the block |

The lines are in the export's `web_mix` in `crates/deep-show/src/export/web_sound.rs`, which `media_mix` doesn't call, so
the app's own rows stay right. They act through the plan alone. `crates/deep-player/web/sound.wasm` is a checked-in build
the proof doesn't make again: it must be built from sources that answer `deep_sound_blocks`, or the test fails before the
assertion above, on the twin and on the right program alike.

## Run

From the checkout's root, after `npm ci`, with Node 24 and Rust. The passing run is on a Mac whose Chrome gives a
WebGPU adapter headless; `CHROME_BIN` names another Chrome, `DEEP_BIN_DIR` lends a built `deep-show`.

```sh
node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/928-redraft-web
npx tsc -p tests/acceptance/928-redraft-web/tsconfig.json
```

Each run stops only the Chrome it started, by PID, and deletes its own temporary folders. Nothing here was run on the
machine that wrote it (`BASE-FAILURE.txt`).
