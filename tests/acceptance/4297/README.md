# #4297 acceptance tests: a model bot that plays from the screen

Blind acceptance tests for windoliver/deepbuild#4297 ("A model bot can play from the screen: it is shown the frame a
player sees in place of the interface's values, and its runs beside a values bot's read whether the picture alone can
be played"), criteria AC1 to AC5. Written at base `658b8cd641` from the issue, the design and the base commit alone; no
implementation of #4297 was seen.

## What was read

- The issue (`gh issue view 4297 --json title,body`) and `node scripts/design-section.mjs --issue 4297 --all`: Check
  input: playtest, Play interface `game.play@1`, Determinism class.
- For surfaces only, at the base: `packages/checks/playtest/` (`types.ts`, `bots.ts`, `model.ts`, `run.ts`, `band.ts`,
  `index.ts`, `iface.ts`), `packages/extension-host/src/` (`host.ts` `runCheck` and `deep.canvas.play`, `sources.ts`
  `SourceHost.ask` and `Sources.ask`, `source-types.ts`), `packages/hub/src/drive.ts`, `packages/evidence/src/index.ts`,
  `crates/deep-replica/src/drive/{play.rs,access.rs,plant.rs}` and the gallery's drawn maze,
  `crates/deep-show/gallery/marks2d_02_maze.json`.
- Helpers of `tests/acceptance/184` (replica pool), `533` (deep-logic `check`), `555` (the assembler) and `1048` (an
  empty secret store) are imported read-only.

## Criteria to tests

IDs are `#4297.` plus the first 8 hex of SHA-256 of each checkbox's text (trimmed, whitespace collapsed, `- [ ] `
dropped).

| AC | ID | Test (file: what it holds) | Planted twin |
|---|---|---|---|
| AC1 | `#4297.a4e46ddc` | `ac1-request.test.ts`: every request holds one picture, at most 512 px on its long side and of the page's shape, exactly the rows listed at its step, and no value | the frame bot's own request joined with the values bot's prompt: the first problem is `carries the value exit_reached` |
| AC2 | `#4297.d5df89d4` | `ac2-picture-alone.test.ts`: four runs, each out of the maze from its pictures alone; each track, played again here without the bot, has the same checkpoints and final hash; the runs are `counted: false`, the goal is missed, and a `share` of `[0, 0.5]` that four counted runs would break isn't broken | replicas started with the base's plant `drops-first-bot-entry`: `playtest.replay` names the run |
| AC3 | `#4297.465218ec` | `ac3-evidence.test.ts`: the hashes of the pictures the stand-in received are one list in the evidence, one entry for each ask, each beside a fingerprint, and their bytes are kept | the same evidence without its last frame, against one ask fewer, and without its fingerprints: each fails, naming the frame or the count |
| AC4 | `#4297.46430804` | `ac4-side-by-side.test.ts`: five runs a bot, three of them from an open start: 3 and 3 get out on the fixture, 3 and 0 on the twin; each report holds its two counts; the twin's outcome and failures are those of the same check without the frame bot | the fixture's twin, whose exit has the floor's color |
| AC5 | `#4297.e8f125c8` | `ac5-refused.test.ts`: a piece with no camera and a space interface are refused with no run, no ask and no step played, naming the camera and the space form; a budget of two calls asks twice | a values bot plays the piece with no camera; a budget of three calls asks three times |

## The maze

`maze.ts` is one canvas document: a page of 320 × 180, a maze of 16 × 9 cells of 20 px, one logic item `maze`
(`logic@1`, 60 steps a second) assembled by #533's assembler, and marks that draw it. `S` is the open start, `C` the
closed one, `E` the exit:

```
################
#......#.......#
#.#S..#..####..#
#.###.##.#.....#
#...#.E#.#.###.#
###.###....#####
#...#..###.#C.##
#.#...#....##.##
################
```

- **Starts.** The program starts the walker at `S` when its seed is odd and at `C` when it is even. `C` is a pocket of
  three cells with no way out. The document's own seed, 4297, starts at `S`. The check seed 4298 with
  `piece_seed: run` starts three of five runs at `S`, so a count of 3 is told from 0 and from the number of runs.
- **Way out.** From `S`: right, right, down, down, right. A model bot asks at steps 0, 15, 30, 45 and 60, one move an
  ask, so five asks; a run that never gets out asks six times in its 90 steps.
- **Interface.** The grid form over `maze.grid` and `maze.cell`; the values `exit_reached`, `steps_to_exit` and
  `maze_code` (always 731940628, so a value that travels without its name is still seen); the actions `north`, `east`,
  `south` and `west` on the presses `up`, `right`, `down` and `left`, so a listed row is `[0, 0, 0]` to `[3, 0, 0]`;
  no row is listed once the walker is out. The goal is `way_out`: `exit_reached >= 1`.
- **Drawing.** Rectangles filled by look roles: walls `ink`, floor `muted`, exit `session_readout`, walker `focus`, the
  walker moved by two drivers that read `maze.cell`. The top row is wall and holds a legend, in this order: a wall, the
  floor, the exit, the walker. A reader compares each cell's center with the legend, so nothing here fixes a color, a
  theme or a picture size.
- **Camera.** The page lies away from the world's origin, at (400, 300), and the document's camera looks at it. A
  picture drawn without the camera shows no maze.
- **Twins.** One draws the exit in the floor's role and changes nothing else. One has no camera.

## The stand-in

`stand-in.ts` is the provider. Asked with a picture, it reads the walls, the walker and the exit from the picture, and
nothing from the words, finds the way and answers the listed row `[action, 0, 0]` of its first move. Asked with none,
it does the same from `cell` and `cells` in today's text prompt. With no walker, no exit or no way it answers
`I see no way out.`, which is no row. The hub's `http` option hands it each request, and a request to any other host
is refused and counted; every test ends with none.

## The surface

The issue drafts `sees: frame`. These are this draft's own picks where the issue and the design give no name:

- `sees` sits in the bot's `model`, beside `provider`: `{ "model": { "provider": "maze-reader.test@1", "sees": "frame" } }`.
  A bot that says nothing sees values.
- The provider `maze-reader.test@1`, granted as the host `maze-reader.test`; the goal `way_out`; the value names above;
  the document ids `01JB4297P0000000000000000` + 1, 2 and 3.
- The hub is an in-process extension host with a real evidence store, no canvas core and two `deep-drive` processes.
  Its `replica` option takes the host's play call, puts the whole document in place of the piece's name and the
  evidence root in `evidence`, as the hub does, and gives back the replica's reply unchanged. When a reply names a
  PNG the replica kept in `<out>/frames/<sha256>.png`, the hub puts those bytes in the evidence store under that hash.
  So the picture may reach the host in the reply or through the evidence store.

## What the suite accepts

- **The picture in a request**: a PNG found by its signature in any field of the request, as raw bytes, base64 (plain,
  URL-safe or in lines), a data URL, inside JSON or in a multipart body. The same bytes twice are one picture. It has
  8 bits a channel, no interlace, any color type and any size up to 512 px on the long side, 16 by 9 within a pixel.
- **The listed rows**: each spelled `[action, a, b]` anywhere in the words, as today, in any order, and no other
  triple.
- **A value of the interface**: one of its names (`exit_reached`, `steps_to_exit`, `maze_code`, `cell`, `cells`)
  followed by a number, or `maze_code`'s number anywhere. A name with no value, as in a sentence on the goal, is none.
- **The frames shown**: one place of the check's result, or of a file of the evidence store the result names by hash,
  that holds the shown hashes, one for each ask, and no other hash: a list of hashes, a field of a list of records, an
  object keyed by hash or by step, one file a frame, or one text. The bytes are kept when the evidence store or a
  replica's frames folder has them.
- **The fingerprint**: beside a hash, in its record or one around it: a field whose name holds `fingerprint` or
  `machine` and isn't empty, or a text that names this Mac's OS build or its chip.
- **The report**: anything in the result besides its outcome, failures, evidence and runs (so `readings`, `readout` or a
  field of its own), or a text of the evidence store the result names by hash, that names `way_out` and gives both
  counts: beside the words `values` and `frame`, beside `bot 1` and `bot 2`, or in the bots' order. `none` and `no`
  read as 0.

## Run them

```sh
npm ci                          # once, in a fresh worktree
npm run build --workspaces      # once
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --testTimeout=600000 --no-file-parallelism tests/acceptance/4297
npx tsc -p tests/acceptance/4297/tsconfig.json
```

Each test carries its own timeout (90 minutes) above `--testTimeout`: the first builds deep-drive with `env-plants`,
deep-logic and #533's assembler. The suite runs alone (`lane.json`). On a machine that isn't a Mac each test is
INCONCLUSIVE, never passed.

## What ran

The suite has not run, on the base or anywhere: no build grant came in 60 minutes and the test grant was given up, so
nothing was built, there is no `BASE-FAILURE.txt`, and no replica has played or drawn this fixture. Not shown, and to be
checked at the first run:

- that deep-drive takes the document, its interface and the policy bot, and draws the exit where `maze.ts` puts it, in
  a color of its own (`ink`, `muted`, `session_readout` and `focus` must differ in the look it draws with);
- that the values bot gets out through the real host and replica;
- that each test fails on the base for its own reason. Read from the base's code, not seen: AC1, AC2, AC3 and AC5's
  budget fail because a request holds no picture, AC4 because the frame bot gets out of the twin 3 times and not 0, and
  AC5's refusal because the piece with no camera is played.

Checked without a build, by scripts that are not kept:

- the suite type-checks;
- the maze's program, assembled by a scratch assembler and run in Node with made-up offsets: the grid, the listed rows
  and the distance are right at each of 90 steps, the stand-in answering from a prompt in today's form leaves the open
  start at step 61 after five asks, and the closed start never;
- the stand-in and the request judge on pictures a scratch script drew from the document, 128 to 512 px wide, in light
  and dark colors and three PNG color types, in twelve carriers;
- the evidence and report judges on right and wrong records of made-up shapes.
