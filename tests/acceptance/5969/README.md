# #5969 acceptance tests: an exported game goes on playing after its player opens a save, imports a record or starts fresh

Written blind from issue #5969, the design sections it links (Export: web player, Logic: saves) and base commit
`a98f272d5d`, by a job that saw no implementation, branch, PR or plan. Every expected value comes from the issue, the
design or this suite's own fixtures. Code at the base was read only to learn how to build and call things. The
implementing agent never edits these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## The surface under test

The `index.html` the export writes, opened in headless Chrome over DevTools and left to start by itself (#5959). No test
calls `play()`. The page's own buttons are pressed by a click of the browser's own mouse at the button's centre, after
the page scrolls it into view, so the button takes the focus as a person's click gives it; keys are the browser's own
trusted key events, sent to whatever holds the focus. **Import save**, **Import profile** and **Import record** open the
browser's file chooser, which the test answers through DevTools with the file. **Export save** gives the browser a
download, which the test takes from the download folder.

Everything the base has is used as it is: `deep-show run` with its `planted` key, `deep show`, `deep_query`, `export` with
`video.codec: web` and `logic` with a `track`; `<deep-player>` with `paused`, `pause()`, `currentTime` (set to seek, only
in AC3) and `probe()`: its `step`, `step_hash`, `entries`, `saves` and `shell` (`steps`, `inputs`).

A logic game's step is `probe().step`. A shell game's step is the steps it has run, one more than the `step` of the row
`probe().shell.steps` gives, and 0 when it gives none.

### Planted players *(chosen)*

Named by the scenario's `planted` key on `deep-show run`, as `web_ignores_autoplay` is, never an environment variable. Each
is the shipped player with one thing wrong. At the base each name is unknown, so `deep-show run` refuses the scenario.

| Name | What it does wrong | AC |
|---|---|---|
| `web_stays_paused_after_button` *(chosen)* | after **Open save**, **Import save**, **Import record**, **Start fresh** or **Import profile**, the player is paused at the step the button put it on, whether it was playing before the click or not, as the base does | 1 |
| `web_button_plays_paused` *(chosen)* | after each of those five buttons the player plays on, even when a script had paused it before the click | 3 |

## Criteria and tests

All in `buttons.test.ts`.

| AC | ID | Tests | What must match | Wrong program |
|---|---|---|---|---|
| 1 | `#5969.38a48f5c` | 3 | the save game left playing lists slot 1's save at step 60 and plays past step 180; after a click on **Open save**, and on a fresh page after a click on **Import save** with the file **Export save** gave, the step goes back to 60 or later, then runs on 30 steps; one press of D then writes `{action: 1, repeat: 0}` on `moves` and nothing else, and the step hash 30 steps later is the app's on the page's entries | planted `web_stays_paused_after_button`: "stays on step 60"; the merge base |
| 2 | `#5969.f9145d91` | 2 | the profile game left playing past step 180: after a click on **Start fresh**, and on a fresh page after a click on **Import profile** with a profile record, the step goes back, then runs on 30 steps, and one press of D writes `{action: 1, repeat: 0}` on `moves` and nothing else. The shell game left playing past step 180: after a click on **Import record** with a carry record, its step goes back, then runs on 30 steps, and one press of ArrowDown is its one input since and moves its focus onto `levels_button` | the merge base |
| 3 | `#5969.a2235255` | 2 | the save game paused by `pause()`, sought to 3 s, then a click on **Open save**; sought to 3 s again, then a click on **Import save** with the exported file: 30 frames after each it reads `paused` true at step 60 | planted `web_button_plays_paused`: "after Open save the page plays" |

## The fixtures

`fixtures.ts`, made at test time. Each piece is 1280 × 720, 120 s long, and steps at 60 a second.

- **The save game**: #5959's logic game (a `board` piece with one `logic@1` item, `rules`, and one `actions` control,
  `moves`: `left` on A and `right` on D), its WebAssembly written there, with one more write array, `save` (one i32,
  ahead of `state`), and `saves: {slots: 1, request: "save"}`. Its program writes 1 into `save` at the step whose clock
  reaches 60 and 0 at every other, so it saves slot 1 once, at step 60 (Logic: saves: a save made when step k ends
  holds step k + 1).
- **The profile game**: the same game with the write arrays `best` and `keep` (one i32 each, ahead of `state`) and
  `profile: {arrays: {best: {type: i32, count: 1}}, request: "keep"}`. It never writes a record.
- **The profile record**: `{arrays: {best: [7]}, shape: {best: {type: i32, count: 1}}, step: 0}`, as `deep-logic` writes one,
  in a file named by its SHA-256 with `.profile`.
- **The shell game**: #5904's fixture game, as `../5904/game.ts` makes it, whose level 1 gives a carry record and level 2
  takes one.
- **The carry record**: level 1's record of `score` 7 and `collects` 1 at its step 40, `from` level 1's document, its
  layout (the bytes its program exports at `layout_at`) and its program, as `deep-logic` writes one, in a file named by
  its SHA-256 with `.carry`.

## Running it

```sh
npm ci
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5969 --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5969/tsconfig.json
```

`--root` keeps the repo's vitest config out, which needs the built workspace packages. The suite builds `deep-show` with
`--no-default-features --features full` once a file, in `CARGO_TARGET_DIR` or `target/`, and uses the committed player
wasm. It needs Google Chrome (or `CHROME_BIN`) with a WebGPU adapter, headless, and no network, hub or screen. Each
export waits for the machine's GPU lease, so a run takes longer beside another session's export: a call has 30 minutes
and a test an hour, which each test sets itself. It has no `lane.json`: each page has its own browser context, download
folder and storage, and each run its own browser profile, port and folders. Waits are on the page's frames, DevTools
events and child exits, each bounded by a deadline.

`BASE-FAILURE.txt` is the one run asked for on the base commit. It got no test grant in its 60-minute wait, so no test
ran there: the file says so, lists the checks that did run, and gives what each test should meet first at the base as
read from the code, not as seen. The fixtures, the planted names and the browser mechanics have not been run.

## Where the issue and the design leave a choice

- "Left playing" is the page past step 180 by its own start. "Runs on" is 30 more steps from the first step read after
  the click that is lower than the step read just before it. "From the save's step" is that first step being 60 or later;
  the step hash after the key press, held to the app's run of the page's entries, says the play went on from the save's
  state.
- "Goes on from where the fresh start, the profile or the record puts it": the step goes back below the step at the
  click, as the base's seek to 0 does, and then runs on. The issue names no value for it.
- "A key press of one of its actions writes that action's entry", for the shell game, whose title screen takes no
  action: the press of ArrowDown is the one input `probe().shell.inputs` lists since, and the focus is then on the title
  screen's first control, `levels_button`, as #5959's suite has it.
- "Each button" in AC3 is each button of the same game that opens a save: **Open save** and **Import save**. Between them
  a script seeks the paused player to 3 s, so the second button's effect can be told from the first's.
- The base shows no **Import record** on a shell game: the shell's `saves()` says it takes no record. The issue names
  **Import record** on a `shell@1` game, so the test asks the page to show it on #5904's game, whose level 2 takes one.

## Not tested

No criterion names these: a visible play, pause or play-again control (out of the issue's scope), a slot picker on a
game with more slots, **Delete profile**, **Export profile**, **Export record**, a refused save, profile or record, a
pad's buttons, and browsers other than Chrome. No WebGPU adapter or no Chrome ends a test `BLOCKED`, which is not a pass.
