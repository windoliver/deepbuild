# #6003 acceptance tests: instant replay on the game shell

Written blind from issue #6003, the design sections it links and base commit `658b8cd641`, by a job that saw no
implementation, branch, PR or plan. Every expected value comes from the issue, the design or this suite's own fixture
game. Code at the base was read only to learn how to build and call things. The implementing agent never edits these
files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## Criteria to tests

| Criterion | File | What it does | Planted twin |
|---|---|---|---|
| AC1 `#6003.a92ab8c5` | `replay` | The goal's replay row by row: held at 660, 480 rows, level times, `behind_net`, the ball where the bake has it and at the end at rest on the ground against the net's cords, then step 661 | `replay-steps-level` fails `shell.journeys` with `shell.replay`, naming 661 or 662; its last replayed row has run level step 1140 |
| AC2 `#6003.1b35fecc` | `replay` | To level step 3,600 with two replays and with none: one hash at every level step and one level track, the kick key pressed in each replay; `shell.journeys` passes it | `replay-keys-reach-level` fails with `shell.replay`, naming the kick |
| AC3 `#6003.de437e8a` | `replay` | Confirm and back, 2.0 s in, by keys, a pad and touches, row by row, all six ending on one hash; `shell.journeys` passes confirm by the three devices | `replay-ignores-skip` shows 480 rows and fails with `shell.replay`, naming confirm |
| AC4 `#6003.45f88142` | `replay` | An orbiting replay: 20 seeks inside it, out of order, and one past it, each against the row played | `replay-draws-held-state` shows the ball in the net on all 480 rows and fails the row-by-row judgement of AC1 and AC4, naming frame 0 |
| AC5 `#6003.59bcda5c` | `framing` | `camera.framing` passes on the replay's own camera, ball and keeper at 33 level times | `replay-framed-at-held-step` fails `camera.framing`, naming the ball and level time 7.0 s |
| AC6 `#6003.23a13768` | `replay` | A goal at 640 inside the first one's span; `before: 20`; an undeclared kind; a rate of 3/2 | none named |
| AC7 `#6003.e4468911` | `web` | The page played by keys to level step 3,600, through one whole replay and one skipped, against the replica on the keys the page recorded | none named |
| AC8 `#6003.2a7681af` | `shown` | A person's call on this run's three pictures and its recording | none named |

## How the steps are counted

Level step k runs at k ÷ 60 s and its program's first argument is k. A row's `level_step` counts the steps run, so it
reads k + 1 once step k has run. This suite reads k itself from the fixture's `match.clock` array.

The kick at level step 420 scores at 600. With `after: 1` the level runs through step 660 on shell step S, whose row still
shows the level. Rows S + 1 to S + 480 are the replay's frames 0 to 479, at level time 7.0 s + i ÷ 120 s, with the level
held at 660. Row S + 481 has no replay and has run level step 661.

A press 2.0 s in lands on frame 120's shell step. That row has no replay and the level still at 660. The next has run 661.

An array draws the value of the last level step at or before the level time (Logic's default, `hold`), so frame i draws
the ball of level step 420 + ⌊i ÷ 2⌋.

A failure that names "the first level step that differs" may write 661, the step, or 662, the rows' count of steps run.

Level times are compared exactly, in flicks, and places and poses within 0.1 mm.

## Surfaces invented here

Everything the base has is used as it is. The issue names `replays` and its fields, the array `replay`, the journey
`replay {level, to}`, `shell.replay` and `occurrence.undeclared`. The rest is this suite's, the smallest the criteria need.

### In the shell's document

`before` and `after` are numbers of seconds, `rate` is `[p, q]` as other rational fields are, and `move` is the move's name.
`on.kind` is `match.goal`.

### The check's input

`replay: {level, to, during}` beside `level` and `pause`. `level` is the level's index and `to` the count of level steps
the journey plays to. `during: {confirm | back | <action>: [replay step]}` lists what the run's device presses in every
replay, at that replay's own steps from 0, as `level.actions` lists presses at level steps. A press at replay step n enters
at the shell step that would show frame n. With touches, confirm and back are each a tap on the replay screen's control
that does back, and an action is a tap in its touch zone. The journey enters the level from the title as the others do.

### The replica's call

`shell: {journey: "replay", device, size, level, replay, …}`, with `level` and `replay` as the check's input gives them, and:

| Field | Meaning |
|---|---|
| `replays: false` | Play the level without its replays, as `paused: false` plays the pause journey never paused |
| `paths: [path]` | Values each replayed row evaluates, as `eval`'s `paths` does |
| `seek: [shell step]` | After the play, seek to each and answer the row there, in the order given |

The base already answers `journey: "replay"` with one level's own track played with no shell; the `moves` journey's judge
calls it. That call carries `of`, `steps` and `values`. This one carries the object `replay`, and that tells them apart.

### The replica's answer

| Field | Meaning |
|---|---|
| `steps[].replay` | The shell array: the running replay's index, or −1 |
| `steps[].replayed` | `null` on a step that shows no replay. Else `{t, camera, pose, values}`: the level time drawn, in flicks; the camera's ID; its evaluated `{position, target, fov}` in metres and degrees; and each of `paths` evaluated in that frame |
| `sought` | One row for each of `seek`, shaped as in `steps` |

A replayed row's `screen` is the replay screen's name and its `level` stays 0, as for any screen over a level.

### Refusals

A shell its check refuses answers `refused: {code, message}` and no step, as at the base. For a kind the rules don't emit,
the code is `occurrence.undeclared` and the refusal names the kind. For a rate above 1, any code will do, and the refusal
names the replay by its place in the list: `replays/2`, `replays[2]` or `replay 3` for the third.

### What a `shell.replay` failure names

The level step for AC1. For AC2 the entry: the action `kick`, its control `kick_control` or its key `KeyK`. For AC3 the
press: `confirm`. The words around them are free.

### The web player

`probe().shell.steps` rows gain `replay`, with the replica's meaning. Nothing else is asked of the page.

### Planted shells

Each is a `DEEP_DRIVE_PLANT` name in a build with `env-plants`, and is the shipped shell with one thing changed.

| Name | What it does |
|---|---|
| `replay-steps-level` | Runs a level step on every shell step the replay shows |
| `replay-keys-reach-level` | Writes a level action pressed during a replay to the level's track |
| `replay-ignores-skip` | Takes confirm and back during a replay and goes on showing it |
| `replay-draws-held-state` | Draws every replayed frame from the level's state at the held step |
| `replay-framed-at-held-step` | Frames the shot from the kept items' poses at the held step alone |

## How framing is judged

The test reads the camera's pose and the ball's and the keeper's places from the replay's rows at 33 level times. It puts
them in a plain 3D scene whose own time is the level time, and asks the base's `camera.framing` about that scene. So a
failure names the ball and the level time in the check's own words, and nothing new is asked of `camera.framing`.

By the fit the Shot section describes, the whole span's framing keeps the ball inside by over 180 px of 900 and the pair
spans at least 0.23 of the safe frame, where the check asks 0.2. The held step's framing puts the ball at 7.0 s about 70 px
past the edge the check allows.

## The fixture game

`game.ts`, made at test time. A 900 × 900 board with one `shell@1` item, `game`: the six screens, the modal screen `replay`
with its tag, its prompt and one control, `skip`, which does back, and one level.

The level is a 3D scene with two cameras, `main_cam` and `behind_net`, a pitch, a goal with a net of cords, `keeper` and `ball`,
whose place three drivers read from the rules' arrays. Its rules, `match`, are WebAssembly bytes encoded in `game.ts` against
the region map `deep_query` gives:

- `kick` (KeyK, west, a zone bottom left) rolls the ball along the ground from its spot at (−7, 0.3, −6.525) m. The pitch
  is flat at 0 and the ball's radius is 0.3 m. n steps after the kick it is n × (720 − n) × (47, 0, 71) µm from its spot, so
  it runs straight, at 3.7 m/s at first, and slows evenly as a ball on grass does. The 180th step is the first with the whole
  ball over the goal line. On the 220th it reaches the net at 1.4 m/s, touches the fourth upright cord, whose near face is at
  1.585 m, and stays there at (−1.83, 0.3, 1.285) m: at rest from level step 640, 20 steps before the hold. It is back on its
  spot 300 steps after the kick. A kick while the ball is away from its spot moves nothing.
- `match.goal` is emitted on the 180th step after the kick, and on any step that reads `tap_in` (KeyT, north, a zone
  bottom right).
- `noise` mixes every step and every press, so a level one step off, or one press off, differs at every later hash.

## Run them

```sh
npm ci
npm run build --workspaces --if-present
export PATH="/opt/homebrew/opt/rustup/bin:$PATH" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6003 \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6003/tsconfig.json
```

The suite builds `deep-drive` with `env-plants` and `deep-show` with `--no-default-features --features full`, once a file, in
`CARGO_TARGET_DIR` or `target/`. The extension host it starts needs the built workspace packages. The web tests use the
committed player wasm, never build it, and need Google Chrome (or `CHROME_BIN`) with a WebGPU adapter, headless. They hold the
page's clock and give it frames of 1/120 s, so every key lands on a known step. No network, hub, relay or screen lock state.

## The taste call

AC8 writes `before-the-goal.png`, `replay.png`, `after-the-replay.png` and `goal-replay-restart.apng` to the git-ignored
`target/evidence/6003/` and prints their hashes. They are the page's own frames, and the recording runs at the shell's
speed, 15 pictures a second. `replay.png` is the replay's frame 120: through `behind_net` the whole ball is in clear view up to
frame 181, and after that a post or the net's cords cross it. Push them with
`node scripts/evidence-media.mjs push 6003 <file>…`, show them, and record the call here as `TASTE.json`:

```json
{ "issue": 6003, "criterion": "#6003.2a7681af", "verdict": "looks_right", "who": "…", "when": "<ISO 8601>",
  "screenshots": { "before-the-goal.png": "<sha256>", "replay.png": "<sha256>", "after-the-replay.png": "<sha256>",
    "goal-replay-restart.apng": "<sha256>" }, "note": "…" }
```

With no call, or a call on other pictures, the test ends `INCONCLUSIVE`, which is not a pass; `looks_wrong` fails it. No other
test reads a picture or the call.

At the base the web player shows a shell's 3D level as blank ground when a driver reads one of the level's logic arrays, as this
fixture's ball does. The same level exported alone draws, and so does the shell's level with those drivers taken out. The rows and
hashes AC7 compares are right either way, so only these pictures show it.

## Not tested

A `where` expression, `pan` and `follow`, replays on more than one kind, the limit of 8, and the level's overlays being left out
of a replay: no criterion names them.
