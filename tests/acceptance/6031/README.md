# #6031 acceptance tests: a shell's full-state hash does not depend on the key order of a screen's controls

Written blind, before any implementation, by a job that saw only issue #6031, the design sections it links
(Recipe: shell@1 game shell with its "As built (#3991)" and "As built (#5904)" paragraphs; Check input: shell journeys)
and the base commit `ba7c153d67` (main merged with #5940's head `ef1fa73ecd`). No other branch, pull request, worktree,
stash or session was read. Every expected value comes from the issue, the design or this suite's own fixture. The
implementing agent never edits these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read at the base, only for surfaces

`tests/acceptance/3991/` (README, `helpers.ts`, `shell.ts`) and `tests/acceptance/5904/` (README, `helpers.ts`,
`game.ts`), copied and cut down here, never imported; `crates/deep-replica/src/drive/game_shell.rs` and `plant.rs`
(how `play` takes a shell and how a plant is named); `crates/deep-logic/src/shell/journey.rs` (the `moves` and
`inputs` journeys); `crates/deep-show/src/export/shells.rs` (a screen's inline document is exported by its hash);
`scripts/lanes-lists.mjs` (the `lane.json` keys); `scripts/proof-change.mjs` (criterion IDs).

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s; every test's title starts `AC<n> #6031.<id>`.

| AC | ID | File | What it asserts |
| --- | --- | --- | --- |
| AC1 | `#6031.64edff65` | `replica.test.ts` | The replica plays the same `moves` journey with keys on the fixture shell and on its reordered copy: open the `deep` modal from the title's `deep_button`, open a second `deep` layer from `deeper`, back twice, go to the credits and back. Both runs give the same number of rows, the journey shows one and two modal layers, and every row's `hash` is the same in both |
| AC1 | `#6031.64edff65` | `web-player.test.ts` | The web player plays the fixture's export with keys on a held clock, through the same moves; the copy's export is then given the inputs the first page recorded, each at the step it took there. Both pages record the same inputs, every row's `hash` is the same in both, and the rows show one and two modal layers |
| AC1 | `#6031.64edff65` | `planted.test.ts` | Planted `controls-by-key-order` on the replica: AC1's replica comparison fails, naming the first step a modal layer is open (the step `deep_button` opens `deep`) and `deep_button` |
| AC2 | `#6031.9c04c7ab` | none here | See below |

`twins.json` maps AC1 to `controls-by-key-order`.

### AC2 is proven by the shipped shell suites, not by a test here

No shell suite at the base stores a full-state hash as a literal: the journeys compare hashes inside one run (devices
against each other, a paused play against a never-paused one, the web player against the replica). Their stored values
are the journeys' own expectations and the taste calls' picture hashes. So "each shipped shell journey's stored hashes
still match" is proven by running these unchanged and seeing them pass, with no edit to any of their files, including
their `TASTE.json`:

- `tests/acceptance/851/`, `tests/acceptance/3605/`, `tests/acceptance/933/`, `tests/acceptance/3991/`,
  `tests/acceptance/3991-oracle/`, `tests/acceptance/5904/`
- `crates/deep-replica/tests/shell_list.rs` and `crates/deep-show/tests/shell_level_formula.rs`, the two crate tests
  that play a shell

A hash that has to change is listed in the PR with its reason, through an approved proposal, as the criterion says.

## The fixture (`shell.ts`)

A 1280 × 720 board holding one `shell@1` item, `game`, with the six screens and one more, `deep`, every screen's
document inline. Each control is a `rect@1` filled `raised` with a `text@1` label in `ink`. One level, a board whose
`rect@1` `l1` is what `done: l1.done` names; no journey here enters it.

| Screen | Controls as written (the fixture) | Controls in the copy | `focus` (both) |
| --- | --- | --- | --- |
| `title` | `settings_button`, `credits_button`, `deep_button` | `deep_button`, `credits_button`, `settings_button` | `settings_button`, `credits_button`, `deep_button` |
| `settings` | `settings_back` | `settings_back` | — |
| `deep` (`modal: true`) | `deeper` {go: deep}, `deep_close` (back) | `deep_close`, `deeper` | `deeper`, `deep_close` |

The copy is the fixture with each screen's `controls` object written in reverse key order and nothing else changed:
equal to it as canonical JSON. Each screen gives `focus`, so the order controls take focus is the screen's own and the
same in both documents, whatever the key order (focus order is out of this issue's scope). `deep_button` is control 2
of the title as written and control 0 in the copy, and `deeper` control 0 and 1, so a shell that numbers controls by
key order stores different numbers in `focus_stack` as soon as a layer opens.

The moves: `[{activate: deep_button}, {activate: deeper}, {back: true}, {back: true}, {activate: credits_button},
{back: true}]`.

## Surfaces

Everything the base has, used as it is:

- `deep-drive`'s `play` with `shell: {journey: "moves", moves, device: "keys", size: [1512, 982]}`, answering
  `shell.steps` rows with `step`, `screen`, `layers`, `focus_stack` (`[{screen, control}]` by IDs) and `hash`.
- `deep-show run` with `deep show` and `export` (`video.codec: web`), the bundle's `<deep-player>`, `ready`, `play()`,
  `probe().shell` (`steps`, `inputs`, `size`), `probe({shell: {from, to}})`, as #5904's suite reads them; keys are
  the browser's own trusted events, and the page's clock is held by the test as #5904's AC5 holds it.

### The comparison *(chosen)*

Rows are compared by index. The first row whose `hash` differs fails with
`step <step>: the full-state hash is <a> with the controls as written and <b> with them reordered; …, opened by <control>`,
where `<control>` is the control of the as-written row's last `focus_stack` entry (the control that opened the top
layer), or its `focus` when no layer is open. A different number of rows fails, naming both counts.

### The planted shell *(chosen)*: `controls-by-key-order`

Named by `DEEP_DRIVE_PLANT`, as `focus-resets-on-back` and `focus-escapes-modal` are. The replica's shell numbers each
screen's controls in the order the document writes their keys, in `focus_stack` and wherever else the shell numbers a
control, and is otherwise the shipped shell. Under it the copy's hash differs from the fixture's from the step
`deep_button` opens `deep`.

## Run them

```sh
npm ci
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6031 \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6031/tsconfig.json
```

Each file builds what it needs once under `scripts/lease` (`deep-drive` with `--features env-plants`; `deep-show` with
`--no-default-features --features full` for the web player), copies it out of `target/` and runs it as this suite's
child, stopped by PID. The web player needs Google Chrome (or `CHROME_BIN`) with a WebGPU adapter, headless; without one
the test ends `BLOCKED`, which is not a pass. `lane.json` runs the folder alone.

## At the base

Not run: the throttle gave no test grant in 120 minutes, so the run ended `INCONCLUSIVE` before any build.
`BASE-FAILURE.txt` holds that output and, marked as not observed, what the base's code is expected to do: the replica
and web player comparisons fail at the step the deep modal opens, naming `deep_button`, because the base numbers
controls in key order; the planted replica doesn't start, since the base knows no `controls-by-key-order`.
