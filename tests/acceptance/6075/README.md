# #6075 acceptance tests: a logic level's full-state hash does not depend on the key order of its actions control

Written blind, before any implementation, by jobs that saw only issue #6075, the design sections it links
(Control: actions, key repeat and gamepads; Control: actions: held actions and fine sticks; Recipe: shell@1 game
shell and its journeys) and the base commit `6c4fa6298b`. No other branch, pull request, worktree, stash or session
was read. Every expected value comes from the issue, the design or this suite's own fixture. The implementing agent
never edits these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read at the base, only for surfaces

`tests/acceptance/6031/` (README, helpers, tests), copied and cut down here, never imported;
`crates/deep-logic/src/play.rs` (`gesture`) and `crates/deep-logic/src/shell/level_controls.rs` (`actions_of`),
the two places the issue names; `crates/deep-logic/src/shell/journey.rs` (the `moves` journey, `{play: n}` and the
level policy `{actions: {name: [level steps]}, span}`, which presses an action by its first key);
`crates/deep-logic/src/track.rs` and `crates/deep-logic/src/world/world_impl.rs` (an action entry's bytes,
`tag, of, repeat, 0`, after an 8-byte player slot, after the control's 8-byte count, so `of` sits 20 bytes into the
control's read); `crates/deep-show/src/kinds/corpus_run.rs` (`corpus_run`'s `runs[].golden.deep_hash`);
`crates/deep-replica/src/drive/plant.rs` (how a plant is named); `scripts/proof-change.mjs` (criterion IDs).

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s; every test's title starts `AC<n> #6075.<id>`.

| AC | ID | File | What it asserts |
| --- | --- | --- | --- |
| AC1 | `#6075.e05b13e6` | `replica.test.ts` | The replica plays the same `moves` journey with keys (start the level, play 60 level steps, the level policy pressing alpha, charlie, alpha) on the fixture game and on its reordered copy. The level reads all three presses and two different action numbers, and every row's `hash` is the same in both |
| AC1 | `#6075.e05b13e6` | `web-player.test.ts` | The web player plays the fixture's export with keys on a held clock, pressing KeyA, KeyC, KeyA in the level; the copy's export is given the inputs the first page recorded, each at the step it took there. Both pages record the same inputs and every row's `hash` is the same in both |
| AC1 | `#6075.e05b13e6` | `planted.test.ts` | Planted `actions-as-written` on the replica: AC1's replica comparison fails, naming the step the level first reads a press and `alpha` |
| AC2 | `#6075.f101d52b` | `gallery.test.ts` | Every gallery example holding a `logic@1` item whose `golden` stores a `deep_hash` plays, through `corpus_run`, to that same deep hash (compared with keys sorted) |

`twins.json` maps AC1 to `actions-as-written`. AC2 has no planted twin: it is a regression guard on stored
values, and a fix that changes one fails it, naming the game, the stored hash and the played one.

### AC2 beside this suite

The gallery stores literal deep hashes (`crates/deep-show/gallery/gallery.json`, `golden.deep_hash`), so AC2 is
tested here. The shipped suites that play logic games in a shell also run unchanged, with no edit to any of their
files: `tests/acceptance/851/`, `3605/`, `933/`, `3991/`, `3991-oracle/`, `5904/` and `6031/`, and
`crates/deep-replica/tests/shell_list.rs` and `crates/deep-show/tests/shell_level_formula.rs`. A hash that has to
change is listed in the PR with its reason, through an approved proposal, as the criterion says.

## The fixture (`game.ts`)

A 1280 × 720 board holding one `shell@1` item, `game`, with the six screens (the title's `start_button` starts level
0) and one level. The level is a board with a `text@1` heading and a `logic@1` item `l1` stepping at 60 Hz, reading
the `actions` control `moves` and writing `last`, `presses` and `done` (one i32 each). Its program, a wasm module
built by `game.ts` at the offsets a layout probe's `deep_query` region map gives, adds each step's entry count to
`presses` and, when there is one, writes the first entry's action number + 1 to `last`.

| | `moves`' actions as written | in the copy |
| --- | --- | --- |
| keys | alpha `KeyA`, bravo `KeyB`, charlie `KeyC` | the same |
| order | `alpha`, `bravo`, `charlie` | `charlie`, `bravo`, `alpha` |

The copy is the fixture with the `actions` object written in reverse key order and nothing else changed: equal to
it as canonical JSON. By name in code-point order alpha is 0 and charlie 2 in both; as written, alpha is 0 in the
fixture and 2 in the copy, so a program numbering as written stores `last` 1 against 3 from the first press.

The moves: `[{activate: start_button}, {play: 60}]`, device `keys`, size 1512 × 982, level policy
`{actions: {alpha: [10, 40], charlie: [25]}, span: 600}`.

## Surfaces

- `deep-drive`'s `play` with `shell: {journey: "moves", moves, device: "keys", size, level}`, answering
  `shell.steps` rows with `step`, `level`, `level_step`, `screen`, `values` and `hash`.
- `deep-show run` with `deep_show` and `deep_query` (`what: logic`, the region map), `deep show` and `export`
  (`video.codec: web`), and `corpus_run` over a copy of the gallery cut to its logic games.
- The bundle's `<deep-player>`: `ready`, `play()`, `probe().shell` (`steps`, `inputs`), `probe({shell: {from, to}})`,
  with keys as the browser's own trusted events and the page's clock held by the test, as #6031's suite does.

### The comparison *(chosen)*

Rows are compared by index. The first row whose `hash` differs fails with
`step <step>: the full-state hash is <a> with the actions as written and <b> with them reordered; level_step <n>, after the press of <action>`,
where `<action>` is the last action pressed at or before that row. A different number of rows fails, naming both
counts.

### The planted logic module *(chosen)*: `actions-as-written`

Named by `DEEP_DRIVE_PLANT`. It reaches the replica through keys: the journey's level policy presses each action
by its first key, and the shell's level controls (`actions_of`), and `gesture` wherever an action is pressed by
name, number the action in the order the document writes the `actions` keys, as the base does; everything else is
the shipped program. Under it the copy's hash differs from the fixture's from the step the level reads the first
press of alpha.

## Run them

```sh
npm ci
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6075 \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6075/tsconfig.json
```

Each file builds what it needs once under `scripts/lease` (`deep-drive` with `--features env-plants`; `deep-show`
with `--no-default-features --features full`), copies it out of `target/` and runs it as this suite's child,
stopped by PID. The web player needs Google Chrome (or `CHROME_BIN`) with a WebGPU adapter, headless; without one
the test ends `BLOCKED`, which is not a pass. `lane.json` runs the folder alone.

Typecheck: NOT RUN. The worktree's `node_modules` is a link to the main checkout's, which holds no installed
packages on this machine, so `tsc` could not be found and no types could be resolved. It is owed with the run.

## At the base

Not run: `INCONCLUSIVE`. The replica builds only on macOS for this suite, and every Spark build or test needs a
coordinator GO this job did not have. `BASE-FAILURE.txt` says so and, marked as not observed, what the base's code
is expected to do: the replica and web player comparisons fail at the step the level reads alpha's press, naming
alpha; the planted replica doesn't start, since the base knows no `actions-as-written`; the gallery test passes.
