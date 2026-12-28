# #5923 acceptance tests: the train job steps a piece's physics world

Blind acceptance tests for windoliver/deepbuild#5923 ("The train job steps a piece's physics world on the pinned
backend, so a policy can learn a game that moves bodies"), criteria AC1 and AC2. Written at base `3d6d8a8db6` from the
issue, the design and the base commit alone; no implementation of #5923 was seen.

## What was read

- The issue (`gh issue view 5923 --json title,body`) and `node scripts/design-section.mjs --issue 5923`: Check input:
  playtest; World and backend `physics.world@1`. From `docs/canvas-primitives.md`: Logic `logic@1` (its `fires` and
  fire region, a world input applied at the world's first step at or after the logic step) and the reads of
  `<world ID>.occurrences`.
- For surfaces only, at the base: `packages/jobs/train/` (`index.ts`, `tool/train.mjs`, `tool/copy.mjs`,
  `tool/logic.mjs`), `crates/deep-logic/src/train.rs`, `crates/deep-logic/src/play.rs` (`piece_of`, `play_bound`, its
  `checkpoints`), `crates/deep-logic/src/track.rs` (`rows_read_by_logic`, `row_bytes`),
  `crates/deep-logic/src/piece/fires.rs`, `crates/deep-logic/src/world/world_impl.rs` (a rows read in the read
  region), `crates/deep-logic/src/grid_bot.rs` (`Iface::of`, grid classes), `crates/deep-policy/src/lib.rs`,
  `crates/deep-replica/src/drive/{play.rs,vehicle.rs}`, `crates/deep-canvas-physics/src/{occurrence.rs,doc.rs,doc/inputs.rs}`,
  `crates/deep-play/src/form.rs`, `packages/extension-host/src/{plant.ts,host.ts,jobs.ts}`, `packages/hub/src/core.ts`
  (`play`: the hub hands the replica the `document`). Helpers of `tests/acceptance/4285` (hub with the train job and the
  playtest, replica pool, `runCheck`), `184` (replica pool, assets, run seeds), `533` (deep-logic `check`) and `555`
  (the assembler) are imported read-only; `1834`, `2009`, `2010` and `4236` showed a world document, a launch input on
  `{logic: <item>}` and a sensor shape.

## Criteria to tests

IDs are `#5923.` plus the first 8 hex of SHA-256 of each checkbox's text (trimmed, whitespace collapsed, `- [ ] `
dropped).

| AC | ID | Test (file: title start) | Planted twin |
|---|---|---|---|
| AC1 | `#5923.32e0f66b` | `ac1-push-to-exit.test.ts`: `#5923.32e0f66b a policy trained for 200,000 steps reaches the exit past the pushed crate in more of its 20 replayed runs than the seeded legal bot in its 20, both counts in the evidence` | `DEEP_5923_PLANT=copy-steps-logic-only`: `… planted copy-steps-logic-only: a policy trained for 200,000 steps by copies that step the logic without the world reaches the exit in no more runs than the seeded legal bot` |
| AC2 | `#5923.df49f776` | `ac2-copy-hashes.test.ts`: `#5923.df49f776 the train job's episode 0, its world stepped by a train copy, hashes the same at each checkpoint as the replica's play of its track from its seed` | `DEEP_5923_PLANT=copy-steps-logic-only`: `… planted copy-steps-logic-only: a train copy that steps the logic without the world hashes differently from the replica's play of its episode, naming the first step that differs` |

AC1's stated count: the policy trains for **200,000 steps** (`params.steps`). The evidence of each AC1 test is one JSON
line on stdout under its ID: `train_steps`, `policy_at_exit` (the policy's runs of 20 that reached the exit) and
`legal_at_exit` (the seeded legal bot's of 20), the seed, the span and the policy's hash; the test itself checks that
every one of the 40 runs was played in a replica with its bot and played again from its track without it, ending at the
same full-state hash. AC2's evidence line holds the episode's seed and steps, its checkpoint count and the first step
that differs (`null` when none does).

## The fixture: the yard

`yard.ts` is a document with one logic item `pusher` (`logic@1`, step rate 60, assembled from WAT by #533's assembler)
and one world `yard` (`physics.world@1`, 3D, 120 Hz, rapier3d `=0.36.1`, gravity −9.81 m/s²). The document's seed is
5923 and it declares the point control `aim`.

The logic is a 7×7 grid, rows from the top, `y` growing south; `.` open (class 0), `#` blocked (class 1), `C` the
crate (class 2 while the crate is in its bay, 0 once it has left), `E` the exit (class 5):

```
.C.....
######.
.......
.######
.......
######.
E......
```

The unit starts at `(0, 0)`, whose one neighbour is the crate's cell `(1, 0)`; the exit `(0, 6)` is 30 moves away along
the one corridor, through the crate's cell. A primary press on `aim` whose cell is a neighbour of the unit moves it
there when that cell is open or the exit; when that cell holds the crate, it fires the world input `shove` instead
(`fires: {yard: ["shove"]}`; the fire region at `fires_at`: an i32 count of 1, then the f64 `vertical`, 0). The item
reads `yard.occurrences`, and the first `sensor_exit` row it reads (kind 5 of `deep_canvas_physics::occurrence::KINDS`)
marks the crate gone, which opens its cell. Reaching the exit sets `won`, after which nothing moves. Each step it
writes `pusher.grid` (49 i32), `pusher.cell` (2 i32), `pusher.won`, `pusher.dist` (the corridor distance to the exit,
the crate's cell counted open), `pusher.legal` (up to four rows `[0, x, y]`, north, east, south, west: each neighbour
not blocked, the crate's cell while the crate is there) and `pusher.nlegal`.

The world `yard`: a static floor whose top is y = 0; `bay`, a static body whose one shape is a sensor, a 1.2 m cube
centred at (0, 0.6, 0); `crate`, a dynamic 0.8 m cube that starts at (0, 0.6, 0), inside the bay and 0.2 m above the
floor, so it drops onto the floor in the world's first steps whatever the logic does; and the input `shove`, a `launch`
of the crate at (0, 0, 8) m/s on `{logic: pusher}`. A shove slides the crate out of the bay along +z; the bay's
`sensor_exit` is the only way the logic learns of it. So the exit is reached only by pushing the crate out of the way,
and only a world that steps moves it.

The play interface (`PUSH_PLAY`) is #4285's maze interface on the pusher's paths, the crate's class 2 listed under
`blocked`. The playtest: 20 runs a bot, seed 5923, span 90 steps, goal `{ "name": "exit", "when": "won >= 1" }`,
`piece_seed: own`, bots `[{ logic: { policy: <hash> } }, { legal: { pick: 'seeded', every: 1 } }]`. Both bots push at
once (the start's one legal row is the crate's cell); the seeded legal bot then walks the 30-move corridor at random,
which in 90 steps reaches the exit in well under one run in twenty. A policy that learned the corridor walks it in
about 40 steps after the crate has left its bay. A policy trained where the world never moves never sees the crate's
cell open, so after the shove it meets only states it never saw and walks at random, as the legal bot does.

## The surface

Every name below that the issue and design don't give is this draft's invention, the smallest the criteria need.

### The train job takes a document with its worlds

- The suite runs #4285's train job (`packages/jobs/train`, job kind `train`, the first tool `host.jobs()` lists for it)
  as #4285's suite does: `host.runJobTool(tool, 'train', host.jobParams('train', params), { piece }, undefined,
  undefined, watch)`, `params` `{ play, reward, steps, seed }` unchanged.
- The input `piece` may now be the UTF-8 JSON `{ "document": <canvas document>, "assets": { "<sha256>": "<base64>" } }`:
  the document as deep-drive's `play` takes it under `document` (its logic items, `controls`, `seed` and `worlds`), and
  its programs by hash as `play` takes them under `assets`. A piece `{ seed, class, controls, items, assets }` is
  taken as at the base.
- Each train copy steps the document's logic items and its worlds together, as deep-drive's `play` of the same
  document steps them on the pinned backend and build: each input a logic item fires reaches its world at the world's
  first step at or after the logic step, and each occurrence row of a world reaches the logic items that read
  `<world ID>.occurrences`. The policy learns from those steps.
- The job's `report` output also holds `episode`, the job's episode 0 as the copy that stepped it recorded it:

  ```json
  { "number": 0, "seed": <the episode's seed>, "steps": <the steps it stepped>,
    "entries": [<its track's entries, as deep-drive's play reply's entries>],
    "checkpoints": [{ "step": <k>, "hash": "<the piece's full-state hash at step k, the world's included>" }, …] }
  ```

  `checkpoints` are the hashes deep-drive's `play` reply gives under `checkpoints` for the same steps: the suite plays
  the document with `{ document, assets, seed: episode.seed, piece_seed: 'own', track: episode.entries, span: { steps:
  episode.steps }, play, frames: [] }` and compares the two lists step by step, a step one list lacks counting as a
  difference.
- The host hands `DEEP_5923_PLANT` from its environment to job tools, as it hands `DEEP_4285_PLANT` (`toolPlantEnv`,
  `packages/extension-host/src/plant.ts`). With `DEEP_5923_PLANT=copy-steps-logic-only` each train copy steps the
  logic alone and leaves every world as built: no fired input applied, no world step, no occurrence row read. It still
  writes `report.episode`, its checkpoints the hashes of the state it stepped.

### The replica plays the document's worlds

- deep-drive's `play` of a `document` steps its worlds whenever a logic item fires into one or reads its occurrence
  list, whatever form the play interface takes (at the base it binds a world only for the interface's `vehicle`
  form), and its `checkpoints` and `final` include the world's hash, as `play_bound` does at the base. The playtest's
  runs and replays reach the replica through the hub's `{ ...run, document }` (`packages/hub/src/core.ts`), which the
  suite's hub stands in for with the document and its programs under `assets`.

## Run them

```sh
npm ci                          # once, in a fresh worktree
npm run build --workspaces      # once
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 120 -- sh scripts/lease \
  npx vitest run --root tests/acceptance/5923 --testTimeout=600000 --no-file-parallelism
npx tsc -p tests/acceptance/5923/tsconfig.json
```

Every test carries its own timeout (90 minutes) above `--testTimeout`. The suite runs alone (`lane.json`): it builds
deep-drive with `env-plants`, deep-logic and #533's assembler, starts replicas, and its train jobs take every core. The
replica runs on macOS only; elsewhere each test is INCONCLUSIVE.

`BASE-FAILURE.txt` is the suite's one run at the base, `3d6d8a8db6`.
