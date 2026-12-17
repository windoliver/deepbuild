# #5960 acceptance tests: the game shell in the app's own window

Written blind from issue #5960, the design sections it links and base commit `b3b1799ab2`, by a job that saw no
implementation, branch, PR or plan of #5960. Every expected value comes from the issue, the design or the fixture game.
Code at the base was read only to learn how to build and call things. The implementing agent never edits these files
(AGENTS.md, Proof); a dispute goes to a blind redraft.

## The surface under test

The issue's section "How a check reads it", as it stands: `deep-app --canvas <scenario.json>` in a `canvas-fixture` build with
`follow: true`, `inputs` with `at_step`, `run_steps`, `capture_steps`, the report's `game` and `captures`, and the planted apps of
`DEEP_CANVAS_PLANT`. This suite adds no name of its own. `game.steps` rows, `inputs`, `track`, `arrays`, `entered`, `carry` and `refusals` are what
`tests/acceptance/5904/README.md` says of `probe().shell`, `steps` from step 0 to the last step played.

The base's parts are used as they are: a real hub (`deep hub run`) in a HOME of its own, `deep show` of the game's document, the
app following that hub in its real window, and `deep-drive`'s `play` call with `shell: {journey: "inputs"}`. The fixture game and the
replica's call are imported from `../5904/`, the hub, `deep show` and the app's build from `../3517/helpers.ts`.

## How the two sides are compared

The window plays on its own clock, so the step an input lands on differs run by run. A test scripts its inputs by step, reads
the inputs the report says the window took, holds them to the ones it handed over, in order, and gives that list to the
replica. Both then took the same device inputs at the same shell steps, and each row is compared: `screen`, `level`,
`level_step`, `focus` and `hash`. No comparison reads a pixel.

A script waits 90 steps after each activation, so an input that enters late never meets the 12-step fade. Keys and a pad
move focus by the design's rule: the first Down on a screen focuses its first enabled control, each further one the next.

The panel is 1000 × 700 points in a window of that size, and the game's documents are 1280 × 720, so the game is drawn at
`[0, 68.75, 1000, 562.5]`: fitted, centred, not stretched. Presses are handed to the window at points of that rect.

## Criteria and tests

| AC | ID | File | What must match | Wrong program |
|---|---|---|---|---|
| 1 | `#5960.5d8bdd57` | `app-shell` | the whole journey by keys, row by row against the replica; it shows the title, level select, both levels, pause, game over and credits | `never-loads-level`: "in level 1 … level_step is" |
| 2 | `#5960.e22fcde3` | `app-shell` | the same journey by a pad and by presses: each run's rows against the replica, its entries against the keys' in order, only the design's arrays, and the rect it is drawn in | `focus-in-arrays`: the array by name, and the hash |
| 3 | `#5960.b48be0ad` | `app-shell` | level 1's carry record and level 2's start on it against the replica; a second app process on the same hub and HOME starts with level 2 unlocked and level 1 done, and level 2 enters with the same record | `records-in-memory`: the carry record by hash, and the profile record |
| 4 | `#5960.aead83c7` | `app-shell` | level 1 paused, then each level step's hash against the replica's run without the pause, focus and resume presses and with `collect` at the same level step | `pause-runs-level-clock`: the first level step after the pause |
| 5 | `#5960.f6e912d8` | `app-shell` | the ninth activation: its entry, the layers, the hash, the one refusal; the rows, entries and refusals against the replica | `opens-ninth-layer`: "opens deep as modal layer 9" |
| 6 | `#5960.89747375` | `shown` | a person's call on this run's three pictures | none |

The journey of AC1 and AC2: title, credits, back, level select, level 1, `fall`, game over, level select, level 1, `collect`, pause,
resume, `collect`, `finish`, level select, level 2, `collect`, `finish`, level select.

## Running it

```sh
npm ci --ignore-scripts
scripts/lease npm run build --workspaces
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5960 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/5960/tsconfig.json
```

Run it without `CARGO_TARGET_DIR`: the hub finds `deep-show` and `deep-hook` only in this checkout's `target/`. Each file builds `deep-app`
(`--release`, `canvas-fixture`), `deep-show`, `deep-drive`, `deep-hook` and `deep-evidence` once. The window opens on this Mac's screen and
takes no keyboard or pointer of yours. Each run but the relaunch's second has its own hub and HOME, since the records are the
hub's files. With the screen locked, no macOS or a window that draws no frame, a test ends `BLOCKED`, which is not a pass.

## The taste call

AC6 writes `title.png`, `pause.png` and `level-select.png` to the git-ignored `target/evidence/5960/` and prints their hashes. `title.png` is the
window 10 s after it opens, with no input and only fields the base has, so **the same test run at the base commit writes the picture
from before the change there**: copy it aside before running the change. Push all four with
`node scripts/evidence-media.mjs push 5960 <file>…`, show them, and record the call here as `TASTE.json`:

```json
{ "issue": 5960, "criterion": "#5960.89747375", "verdict": "looks_right", "who": "…", "when": "<ISO 8601>", "before": "<sha256>",
  "screenshots": { "title.png": "<sha256>", "pause.png": "<sha256>", "level-select.png": "<sha256>" }, "note": "…", "maker": { "person": "…" } }
```

With no call, or a call on other pictures, the test ends `INCONCLUSIVE`, which is not a pass; `looks_wrong` fails it.

## Where the issue leaves a choice

- "Paused for 600 shell steps": at least 600, since the window's clock decides the step the resume lands on.
- "Closed and started again": the first `deep-app` process ends and a second starts on the same hub and HOME; its game's steps count
  from 0, and it opens on the title.
- "Naming the array": any array of the shell the design's list doesn't give, since the issue names none.
- `game.size` is the document's size, 1280 × 720, and a press's recorded `tap` is in it.

## Not tested

No criterion names them: a drag, an agent's call while the game plays, a game held while its panel isn't shown, and a game
that can't start or whose process ends. The records are read through a relaunch, not as files.
