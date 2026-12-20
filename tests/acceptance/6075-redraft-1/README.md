# #6075 acceptance tests, blind redraft 1: a logic level's actions are numbered by name

A blind redraft of `tests/acceptance/6075/` (AGENTS.md, Proof; the technical design's Dogfooding rule). The first draft's
helpers waited with `sleep()` pauses and unmarked timers, which `scripts/wait-ratchet.mjs` refuses. This draft waits for
the event each step needs: a child's `exit`, a readline line, a CDP reply or event, a frame of the page's held clock. Every
timer here only bounds such a wait and carries `// deadline: <why>`.

Written by a job that saw only issue #6075, the design it names and base commit `bcc4f6f38e`. It read no other draft
(not `tests/acceptance/6075/` or any `6075-*` folder), no branch, PR, worktree, stash or session, and no diff of the
repository's history. Every expected value comes from the issue, the design or this suite's own fixture. The implementing
agent never edits these files; a dispute goes to another blind redraft.

## What was read

- The issue (`gh issue view 6075`). It links no design section (`node scripts/design-section.mjs --issue 6075` prints
  none), so the section it is about was read from `docs/canvas-primitives.md`: "Control: actions, key repeat and gamepads"
  (its Values line: an action's index in `actions` by name, in code-point order as canonical JSON sorts keys, never as
  written, #6075) and "Control: actions: held actions and fine sticks" (the 16 B read-region entry).
- At the base, for surfaces only: `crates/deep-replica/src/drive/play.rs`, `game_shell.rs`, `plant.rs` (how a play takes a
  shell and how `DEEP_DRIVE_PLANT` is named); `crates/deep-logic/src/shell/journey.rs`, `run.rs` and `level_controls.rs`
  (the `moves` and `inputs` journeys, the level policy, a row's fields); `crates/deep-logic/src/play.rs` (`gesture`);
  `crates/deep-logic/src/piece.rs` and `piece/checks.rs` (a control's read slot, the regions' offsets);
  `crates/deep-show/src/kinds.rs` and `kinds/corpus_run.rs` (the gallery corpus run and its `corpus_plays_nothing` plant);
  `crates/deep-show/gallery/gallery.json`; `scripts/wait-ratchet.mjs`; `scripts/proof-change.mjs` (criterion IDs).
- Other suites' helpers, copied and cut down here, never imported: `tests/acceptance/6031/` (README, `helpers.ts`,
  `shell.ts`), `tests/acceptance/5904/` (`game.ts`, README, `helpers.ts`), `tests/acceptance/945/helpers.ts` (the
  `corpus_run` call and its run's fields).

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s; each test's title starts with `AC<n> #6075.<id>`.

| AC | ID | File | What it asserts |
| --- | --- | --- | --- |
| AC1 | `#6075.e05b13e6` | `replica.test.ts` | The fixture level and its copy are equal as canonical JSON. The replica plays the same `moves` journey on both (start level 1 from the title, then the level policy presses `jump` at level steps 4, 16 and 22 and `crouch` at 10, to level step 30). Each run counts the presses by name: `l1.jumps` 3, `l1.crouches` 1, `l1.presses` 4, `l1.last` 2. Both give the same number of rows and the same `hash` in every row |
| AC1 | `#6075.e05b13e6` | `web-player.test.ts` | Both levels are exported to the web player. The fixture's page plays the journey with the browser's own key events on a held clock, and takes `KeyJ`, `KeyC`, `KeyJ`, `KeyJ` in the level. The copy's page is given the inputs the first page recorded, each at its step. Both pages record the same inputs, and every row's `hash` is the same on both. The replica, playing the page's inputs through the `inputs` journey, counts the presses by name as above and gives the page's hash at every step |
| AC1 | `#6075.e05b13e6` | `planted.test.ts` | Planted `actions-as-written` on the replica: AC1's replica comparison fails, naming the first step the first press (`jump`, level step 4) shows in the hash, and `jump` |
| AC2 | `#6075.f101d52b` | `gallery.test.ts` | `crates/deep-show/gallery/gallery.json` still stores, for each shipped logic game, the golden step and deep hash the base stored (`stored-hashes.json`). The shipped gallery's `corpus_run` plays each of them (`played` above 0) and gives that deep hash at that step |
| AC2 | `#6075.f101d52b` | `planted.test.ts` | Planted `corpus_plays_nothing` (a corpus run that plays nothing and echoes each golden): AC2's corpus check fails, naming `logic_01_counter` |

`twins.json` maps AC1 to `actions-as-written` and AC2 to `corpus_plays_nothing`.

AC2 allows a stored hash to change when the PR lists the change with its reason through an approved proposal. A test can't
read a proposal, so any change fails here; the approved proposal is then the dispute that takes it to a blind redraft
holding the new value.

## The fixture (`level.ts`)

A `shell@1` game, `Hop Quest`: a title whose one control, `play_button`, starts level 1, and the five other screens a
shell has, each with an inline document. Level 1 is an inline board with one `logic@1` item, `l1`, which reads one
`actions` control, `moves`, and writes five i32 arrays declared in code-point order (`crouches`, `done`, `jumps`, `last`,
`presses`, so their offsets are the same however a reader orders them: 0, 8, 16, 24 and 32).

| Document | `moves.actions` as written | Each action's index by name |
| --- | --- | --- |
| the fixture | `jump` (`KeyJ`, pad `north`), then `crouch` (`KeyC`, pad `south`) | `crouch` 0, `jump` 1 |
| the copy | `crouch`, then `jump` | `crouch` 0, `jump` 1 |

The copy changes nothing but that key order. The program is written here as WebAssembly bytes. At each step whose `moves`
slot holds an entry with tag 0 (a press), it reads the entry's action index and adds 1 to `presses`, sets `last` to the
index + 1, and adds 1 to `crouches` when the index is 0 and to `jumps` when it is 1: it expects each action's index by
name, as the design's Values line says. A logic module that numbers actions as written gives `jump` 0 in the fixture
and 1 in the copy, so the two runs' hashes part at the first press.

## Surfaces

Everything the base has, used as it is:

- `deep-drive` (built with `--features env-plants`), one JSON line in and out: `{call: "play", document, assets, seed,
  shell: {journey: "moves", moves, level: {actions: {name: [level steps]}, span}, device: "keys", size}}` and
  `shell: {journey: "inputs", inputs, steps, …}`, answering `shell.steps` rows with `step`, `level`, `level_step`,
  `values` (`{"l1.jumps": [n], …}` while the level plays) and `hash`, the full-state hash. `DEEP_DRIVE_PLANT` names the
  planted program.
- `deep-show run` with `deep show` and `export` (`video.codec: web`); the bundle's `<deep-player>`, `ready`, `play()`,
  `probe().shell` (`steps`, `inputs`) and `probe({shell: {from, to}})`, as #5904's suite reads them; keys are the
  browser's own trusted events through CDP, and the page's clock is held by the test.
- `deep-show run [--planted corpus_plays_nothing]` with `corpus_run`, answering `runs` each with `name`, `played` and
  `golden: {step, deep_hash}`, over the build's installed gallery.

### The comparison *(chosen)*

Rows are compared by index. The first row whose `hash` differs fails with
`step <step> (level step <k>): the full-state hash is <a> with the actions as written and <b> with them reordered, after
the action <name>`, where `<name>` is the last action pressed before that row (by the policy's level steps on the replica,
by the recorded inputs on the web player). A different number of rows fails, naming both counts.

## Run them

```sh
npm ci
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6075-redraft-1 \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6075-redraft-1/tsconfig.json
```

Each file builds what it needs once under `scripts/lease` (`deep-drive` with `--features env-plants`; `deep-show` with
`--no-default-features --features full`), copies it out of `target/` and runs it as this suite's child, stopped by PID.
The web player needs Google Chrome (or `CHROME_BIN`) with a WebGPU adapter, headless; without one the test ends
`BLOCKED`, which is not a pass. `lane.json` runs the folder alone.

## At the base

Not run: `INCONCLUSIVE`. See `BASE-FAILURE.txt`. Checked here: `tsc -p` on this folder exits 0, and
`node scripts/wait-ratchet.mjs` reports no finding in this folder.
