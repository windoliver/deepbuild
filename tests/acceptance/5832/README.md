# Acceptance tests for #5832: logic values see the world occurrence rows their items step on, in the app and the web player

Written first, blind, from issue #5832 (its opening paragraph, Scope, three acceptance criteria and Out of scope), the
issues it names (#1075, which it builds on, and #135, which it is part of), the design (`AGENTS.md`;
`docs/canvas-primitives.md`, Logic `logic@1`, Array and table: column view, and Export: web player) and the base commit
`4b6ea49f6a`, by a job that never saw an implementation. No other branch, pull request or session was read. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding).

## The surface under test

`deep-show run` at the base, driven through `../945/helpers.ts` (read only): the calls `deep_show` (present a
document), `eval` (the app's frame at a time, with the arrays it names, as `../172/helpers.ts`'s `evaluated` reads it),
`logic` (the app's logic bake, each step row's `step` and `arrays`), `export` with `video: {codec: "web"}`, and
`corpus_run` of a gallery folder holding `physics_04_breakout` alone (`../1075/helpers.ts`'s `physicsGallery`), whose
run gives the bot's recorded track. The web bundle is served and opened in headless Chrome with WebGPU by #172's
`Server`, `Chrome` and `Tab` (`../172/helpers.ts`, read only), and read through `probe()`: its `step` and its `values`
by stable ID. The installed gallery (`crates/deep-show/gallery/`) gives `physics_01_ferry`'s program and
`physics_04_breakout`'s document and program.

### The drop documents *(chosen)*

AC1 and AC2 name "a document with one 3D world, a ball dropped onto a static slab, and a logic item that reads
`<world>.occurrences` and writes `won` = 1 at the ball's first contact with the slab (the gallery's `physics_01_ferry`
program does this)". `helpers.ts`'s `dropPiece(height)` writes it: one `physics.world@1` named `yard` (3D, 60 Hz,
gravity −9.81 m/s²) holding a static box `slab` whose top is at y = 0 and a dynamic sphere `ball` of radius 0.2 m whose
lowest point starts `height` above it, with `ball`'s pose output to a drawn `mark.sphere@1`; and `physics_01_ferry`'s
own logic item `game`, its program (by hash, from the installed `physics_01_ferry.wasm`), `writes` (`won`, `lost`) and
all, reading `yard.occurrences`. That program writes `won` = 1 at the first `contact_begin` row between the bodies its
row names as indices 0 and 1 of the world's bodies sorted by ID, which here are `ball` and `slab`. A drop from 0.6 m
lands after about 0.35 s; one from 60 m after about 3.5 s, so one second in it has touched nothing.

## Criteria to tests

| Criterion | File | Tests, and what fails each |
|---|---|---|
| AC1 `#5832.1c8f4495` | `web-won.test.ts` | each drop document, exported to the web player with no track, opened in headless Chrome from `index.html#t=1` and read at step 60: `probe().values["game.won"]` is 1 for the drop from 0.6 m and 0 for the drop from 60 m |
| AC2 `#5832.41b7133e` | `app-won.test.ts` | each drop document presented in the app: its frame at 1 s (`eval` at 705,600,000 flicks with `arrays: ["game.won"]`) reads 1 for 0.6 m and 0 for 60 m, and equals `game.won` in the row of step 60 of the app's `logic` call (61 steps) on the same document |
| AC3 `#5832.093445c5` | `breakout-bricks.test.ts` | `physics_04_breakout` on its bot's recorded track (the corpus run's `bot.track`, each entry's writer `you`, as #1075's web test plays it): exported to the web player with that track, opened from `index.html#t=5` and sought to steps 300 and 600, `probe().values["game.bricks"]` equals `game.bricks` in the rows of steps 300 and 600 of the app's `logic` call (601 steps) on the same track |

Each criterion's planted twin is its own test in the same file, titled `planted twin`: the criterion's judge
(`judges.ts`) shown failing planted values that a wrong program reads, naming the criterion's subject, and passing the
values a right one reads:

| Criterion | Planted values | The failure names |
|---|---|---|
| AC1 | a player whose `game.won` plays the empty world (0 for both drops); a player that reads the world at its end (1 for both) | `game.won`, the drop (0.6 m, then 60 m) and the value |
| AC2 | an app whose frame reads 0 while its logic call reads 1 at step 60 for the 0.6 m drop; and the other way round | `game.won`, the drop from 0.6 m and the logic call's value at step 60 |
| AC3 | a player whose `game.bricks` stays at its first count while the app's falls; a player a brick behind at step 600 | `physics_04_breakout`, the step and `game.bricks` with the player's value |

## What the base does, and why every criterion fails there

At the base the canvas's logic module, which the app's frame and `probe().values` read, steps each logic item on the
form's input track alone, while the app's `logic` call and the step hashes step it on the world's occurrence rows
(#1075). So each criterion reads the play of a world in which nothing happened, and fails for that reason:

- AC1: one second in, `probe().values["game.won"]` is `0` for the drop from 0.6 m (the issue's 1) and `0` for the drop
  from 60 m (the issue's 0, so only the first drop fails).
- AC2: the frame at 1 s reads `game.won` `0` for the drop from 0.6 m, while the app's `logic` call reads `[1]` at step
  60, so it fails both on the issue's 1 and on equality with the logic call; for the drop from 60 m the frame reads `0`
  and the logic call `[0]`.
- AC3: `probe().values["game.bricks"]` is `8` (the wall untouched) at steps 300 and 600, while the app's `logic` call on
  the same track reads `[6]` at step 300 and `[3]` at step 600.

Each planted twin passes at the base: its judge fails the planted values, naming what the table above says. The
planted values are the base's own shapes (a frame's and `probe()`'s value a number, a logic row's a list of one).
`BASE-FAILURE.txt` holds the run, home folders written as `~`.

## Run them

```sh
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
node node_modules/typescript/bin/tsc -p tests/acceptance/5832/tsconfig.json
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/5832 --no-file-parallelism
```

| File | Needs | Where that is missing |
|---|---|---|
| `app-won.test.ts` | `deep-show` as `../945/helpers.ts` builds it (`cargo build --locked --bin deep-show`, or `DEEP_BIN_DIR`) | `BLOCKED:` from #945's helpers, naming the build |
| `web-won.test.ts`, `breakout-bricks.test.ts` (slow) | the above, and Google Chrome at its usual place or `CHROME_BIN`, with a WebGPU adapter headless | `BLOCKED:` from #172's tools, naming Chrome or WebGPU |

`lane.json` runs the folder alone: two files open web bundles in headless Chrome with WebGPU. Each file runs a copy of
the shipped `deep-show` (`../1075/helpers.ts`'s `world()`). `breakout-bricks.test.ts` plays `physics_04_breakout`'s
corpus run once for its bot's track. Temporary folders are deleted after each file; nothing is written outside them.

## Readings where the issue and the design leave a choice

- **"A drop from 0.6 m"**: the ball's lowest point starts 0.6 m (or 60 m) above the slab's top, at rest.
- **"One second in"**: the player's step 60 (60 Hz), reached from the link `#t=1` and `probe()` read once its `step`
  is 60; in the app, the frame at t = 1 s.
- **"`game.won` at step 60 of the app's `logic` call"**: the row of the `logic` call's `steps` whose `step` is 60
  (rows hold steps 0, 1, …, so the call asks for 61). The design's frame rule ("a frame at t reads the arrays as the
  last step at or before t left them") makes that the step the frame at 1 s reads.
- **"`game.bricks` at steps 300 and 600 in the app's `logic` call"**: likewise the rows whose `step` is 300 and 600,
  read against `probe()` once its `step` is 300 and 600.
- **A value**: an `i32` array of one element, read as a number or a list of one number (`countOf`), in the frame, the
  logic call's rows and `probe().values` alike.
- **The bot's recorded track**: the corpus run's `bot.track` for `physics_04_breakout`, each entry's writer `you`, given
  to the `logic` call and the export alike, as #1075's web test gives it, so the player plays the run whose step hashes
  it already matches.

## What isn't asserted, because no criterion says so

The `lost` array; any step hash or checkpoint; values at other steps; the world readings an item reads (out of scope,
#182); other examples.
