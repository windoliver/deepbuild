# #5904 acceptance tests: the game shell in the web player

Written blind from issue #5904, the design sections it links and base commit `6926c9064c`, by a job that saw no
implementation, branch, PR or plan. Every expected value comes from the issue, the design or this suite's own fixture
game. Code at the base was read only to learn how to build and call things. The implementing agent never edits these
files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## How the two sides are compared

The web player's steps advance on the page's clock, so the step a key lands on differs run by run. So **the replica plays
the inputs the page recorded, by step**: a test drives the page with real keys, a pad or touches, reads
`probe().shell.inputs`, and hands that list to the replica's `play`. Both then took the same device inputs at the same
shell steps, and each row is compared: `screen`, `level`, `level_step`, `focus` and `hash`. The inputs the page recorded
are first held to the ones the test sent, in order. A test sends an input only once the step of the one before has run,
so a step takes at most one. No comparison reads a pixel.

## The surface under test

Everything the base has is used as it is: `deep-show run` (one JSON line in, one answer line out) with its `planted` key,
`deep show`, `deep_query`, `logic` and `export` with `video.codec: web`; the bundle's `index.html` with its one
`<deep-player>`, whose canvas takes the keys when it has focus; `ready`, `play()`, `pause()`, `currentTime`, `probe()`;
`probe().records`, the carry records the origin's storage holds; and `deep-drive`'s `play` call with `shell`. Each name
marked *(chosen)* is this suite's, the smallest one the criteria need, shaped like its neighbours.

### `probe().shell` *(chosen)*

`null` on a piece with no shell. Else an object whose names are the ones the replica's answer gives a shell:

| Key | What it holds |
|---|---|
| `size` | `[w, h]`: the size the shell is shown at, the view's pixels that taps and drags are given in. The view is the frame the player's canvas shows, centred in the canvas's box as `object-fit: contain` centres it |
| `steps` | rows `{step, screen, level, level_step, paused, unlocked, done, focus, layers, focus_stack, hash}`, each as the replica's row gives it (`screen` a screen's name or `null` while a level plays, `focus` a control's ID or `null`). `probe()` gives the last step run alone, `[]` before the first; `probe({shell: {from, to}})` *(chosen)* gives every step run with `from` ≤ `step` < `to` |
| `inputs` | every device input taken since the page loaded, `{step, key}`, `{step, pad}`, `{step, tap: [x, y]}` or `{step, drag: [[x, y], …]}`: `step` the shell step it entered at, the first not yet run. `key` is the key's `KeyboardEvent.code` (`ArrowDown`, `Enter`, `Escape`, `KeyC`), `pad` the pad button's name (`south`, `down`, `start`). One press is one input: a release or a repeat lists none |
| `track` | the entries written, as the replica's `track`: `{shell: {control, value} \| back \| pause, step, device}` |
| `arrays` | the shell item's arrays at the last step run, `{name → values}`, every array its hash covers |
| `entered`, `carry`, `refusals` | as the replica's answer gives them |

A shell game plays on for as long as its clock runs: it has no end, and `currentTime` is the seconds played *(chosen)*.
Shell step k runs at k / 60 s, so once `currentTime` is set to (k + 1) / 60 the last step run is k, as for any logic item.

### The replica's `inputs` journey *(chosen)*

`{call: "play", document, assets, seed, shell: {journey: "inputs", inputs, steps, size}}`: shell steps 0 to `steps` − 1,
each given the input `inputs` lists for it or none, with `inputs` and `size` as `probe().shell` gives them. It answers
`{ok: true, shell: {steps, entered, carry, track, refusals, refused, …}}` as the `moves` journey does. An input carries its own
device, so the call names none. Each `assets` value is base64 by SHA-256, the screens' and the levels' documents among them.

### `logic` on a shell game *(chosen)*

`{call: "logic", doc, steps, inputs, size, check: "logic.determinism", compare: "web", web: {step_hashes: {<shell ID>: [hash by step]}}}`:
the document's shell played on `inputs` at `size` for `steps` steps, its full-state hash at each step held to the web run's. It
answers `check: {kind, verdict, failures}` as it does for a logic item today: `PASS` with no failure, or `FAIL` whose
failure gives `item` (the shell's ID) and `step`, the first that differs or that the web run lacks.

### The bundle

The shell document names each screen's and each level's document by SHA-256. The export's `receipt.files` lists each by that
hash, in `sha256` or, for a file stored compressed, in `inflated.sha256`, as it lists every file today.

### Planted players and exports *(chosen)*

Named by the scenario's `planted` key on `deep-show run`, as `web_saves_keyed_by_origin` is, never an environment variable. Each
is the shipped player or export with one thing wrong.

| Name | What it does wrong | AC |
|---|---|---|
| `web_shell_never_loads_level` | draws the screens, and never loads a level's document: its logic never steps | 1 |
| `web_shell_focus_in_arrays` | the shell's arrays hold one more, `focus`, the focused control's index or −1, and the hash covers it | 2 |
| `web_shell_leaves_out_level` | the export writes every file but the last level's document | 3 |
| `web_shell_records_in_memory` | the player keeps the carry records and the profile record in memory, never in the browser's storage | 4 |
| `web_shell_runs_paused_level` | the level steps on behind the pause screen | 5 |
| `web_shell_opens_ninth_layer` | an activation with eight modal layers open opens a ninth: the row's `layers` then name ten screens | 6 |

AC7's wrong program is the merge base. AC8 has none.

## Criteria and tests

| AC | ID | Tests | What must match | Wrong program |
|---|---|---|---|---|
| 1 | `#5904.e244fa22` | `web-shell` | the whole journey by keys on the page's own clock, row by row against the replica | planted: "in level 1 … level_step is 0" |
| 2 | `#5904.bbf220e8` | `web-shell` | the same journey by a pad and by touches: the entries, each device's rows against the replica, the arrays and the last hash against the keys' | planted: the array `"focus"`, and the hash |
| 3 | `#5904.ccbdad90` | `web-shell` | each screen's and level's document is a file of the bundle, held and listed by hash | planted: `export.fidelity`, `file` the path of level 2's document, nothing at `out` |
| 4 | `#5904.1e5a574e` | `web-shell` | level 1's carry record, level 2's start on it, the rows; after `Page.reload` the marks, the record and a second start on it | planted: the carry record by hash, and the profile record |
| 5 | `#5904.12d3710f` | `web-shell` | level 1 paused at its step 400 for 600 rows, then each level step to 700; a seek before the pause and one past it | planted: `step 401` |
| 6 | `#5904.3b49d531` | `web-shell` | the ninth activation: its entry, the layers, the hash, the one refusal; the rows, entries and refusals against the replica | planted: `opens deep as modal layer 9` |
| 7 | `#5904.7b9ceaf1` | `web-shell` | a web run with no step fails at step 0, AC1's own run passes, the same run parted at step 40 fails there | the merge base |
| 8 | `#5904.bd33debf` | `shown` | a person's call on this run's three pictures | none |

## The fixture game

`game.ts`, made at test time; its hashes are its own bytes'. A 1280 × 720 board with one `shell@1` item, `game`:
six screens, one modal screen, two levels, `unlocked: [0]`, a 12-step fade, the pause on Escape, Start and a 48 px button at
the top right. Each screen's and level's `doc` is a SHA-256.

| Screen | Controls, top to bottom |
|---|---|
| `title` | `levels_button`, `settings_button`, `credits_button`, `deep_button` |
| `settings` | `settings_back` |
| `levels` | `level_1_button`, `level_2_button` (enabled by `game.unlocked[1]`), `pick_1_button` (selects level 1 and stays), `levels_back` |
| `pause` | `resume_button`, `leave_button` |
| `game_over` (`back: title`) | `game_over_levels_button` |
| `credits` (`ends: 3600`) | `credits_back` |
| `deep` (`modal: true`) | `deeper` (goes to `deep`), `deep_close` |

Each level holds one `logic@1` item, `l1` or `l2`, at 60 steps a second, whose program is WebAssembly bytes encoded in
`game.ts` against the region map `deep_query` gives. Three actions, each with a key, a pad button and a touch zone: `collect`
(KeyC, west, bottom left), `finish` (KeyF, north, bottom right), `fall` (KeyX, r1, top left). Every control
states its `class`, `label` and `role`. The screens call the levels First cave and Second cave, since a number on screen needs a source. Every step moves `clock` and a
mixed `noise` array, so a level one step off, or an input one step off, differs at every later hash. `finish` sets `done`, `fall` sets `lost`.
Level 1 gives `score` and `collects` as its carry record, and level 2 loads them at its step 0.

The journey of AC1 and AC2: title, credits, back, level select, level 1, `fall`, game over, level select, level 1, `collect`,
pause, resume, `collect`, `finish`, level select, level 2, `collect`, `finish`, level select, pick level 1.

## Running it

```sh
npm ci
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5904
node node_modules/typescript/bin/tsc -p tests/acceptance/5904/tsconfig.json
```

The default `node` runs it. `--root` keeps the repo's vitest config out, which needs the built workspace packages; where they
are built, `run tests/acceptance/5904` from the repo's root runs the same files. The suite builds `deep-show` with
`--no-default-features --features full` and `deep-drive` with `env-plants` once a file, in `CARGO_TARGET_DIR` or `target/`, and
uses the committed player wasm: it never builds the player. It needs Google Chrome (or `CHROME_BIN`) with a WebGPU adapter,
headless, and no network, hub, relay or screen lock state. It has no `lane.json`: each run has its own browser profile, port and folders.

Chrome plays in real time, except that a page held by a clock (AC5, so that the pause lands on step 400 and lasts 600 steps)
gets `performance.now`, `requestAnimationFrame` and frames of 1/120 s from the test, and a pad's page gets `navigator.getGamepads`
from it. Keys and touches are the browser's own trusted events.

## The taste call

AC8 writes `title.png`, `pause.png` and `level-select.png` to the git-ignored `target/evidence/5904/` and prints their hashes. Push
them with `node scripts/evidence-media.mjs push 5904 <file>…`, show them, and record the call here as `TASTE.json`:

```json
{ "issue": 5904, "criterion": "#5904.bd33debf", "verdict": "looks_right", "who": "…", "when": "<ISO 8601>",
  "screenshots": { "title.png": "<sha256>", "pause.png": "<sha256>", "level-select.png": "<sha256>" }, "note": "…" }
```

With no call, or a call on other pictures, the test ends `INCONCLUSIVE`, which is not a pass; `looks_wrong` fails it.

## Where the issue and the design leave a choice

- "At every step" is every row the page ran: `probe({shell})` must give them all, none skipped or repeated.
- "Keeps the focused control in the shell's arrays" is read through `arrays` against the design's list of the shell item's arrays,
  and by comparing the two devices' last values, since a touch leaves no control focused.
- "Level 2 starts with it at step 0" is level 2's `entered` entry plus its first rows' hashes: level 2 loads the record at its step 0.
- "A run never paused" is the replica's, with the pause, focus and resume presses left out and `collect` at the same level step.
- Rows are compared by the number of level steps done, from the first row to reach it.
- AC7 passes on the browser's own hashes, so it stands or falls with AC1's page. `web.step_hashes` is indexed by shell step.

## Not tested

Browsers other than Chrome, a `drag` input, the settings screen's controls, the sound, and a browser that refuses storage: no
criterion names them. No WebGPU adapter or no Chrome ends a test `BLOCKED`, which is not a pass.
