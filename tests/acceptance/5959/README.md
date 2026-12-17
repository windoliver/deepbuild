# #5959 acceptance tests: an exported game starts when its page opens

Written blind from issue #5959, the design sections it links and base commit `77217eaf93`, by a job that saw no
implementation, branch, PR or plan. Every expected value comes from the issue, the design or this suite's own fixtures.
Code at the base was read only to learn how to build and call things. The implementing agent never edits these files
(AGENTS.md, Proof); a dispute goes to a blind redraft.

## The surface under test

The `index.html` the export writes, opened in headless Chrome over DevTools. Until the page has started, the test only
navigates to it and reads it: no test calls `play()`, none sets a focus, and only the sound tests click, once. Scripts
the test runs in the page carry no user gesture. Keys and the click are the browser's own trusted events.

Everything the base has is used as it is: `deep-show run` with its `planted` key, `deep show`, `deep_query`, `export` with
`video.codec: web`, `logic` with a `track`, and `media_mix`; `<deep-player>` with `ready`, `pause()`, `paused`,
`currentTime` and `probe()`: its `step`, `step_hash`, `entries`, `probe({shell: {from, to}})` and
`probe({mix: {from, frames}})`, `null` where nothing was mixed.

The page's steps advance on its own clock, so each comparison is at the step the page reached: the app's `logic` call plays
the entries the page recorded, and its hash after that many steps is held to the page's.

### Planted players and exports *(chosen)*

Named by the scenario's `planted` key on `deep-show run`, as `web_shell_never_loads_level` is, never an environment variable.
Each is the shipped player or export with one thing wrong.

| Name | What it does wrong | AC |
|---|---|---|
| `web_ignores_autoplay` *(chosen)* | the index page says `autoplay`, and the player doesn't read it: it stays paused at the start | 1 |
| `web_autoplay_every_piece` *(chosen)* | the export writes `autoplay` on the index page of every piece, a figure and a piece with no logic item among them | 3 |
| `web_autoplay_not_muted` *(chosen)* | a play that started by itself mixes its sound from the start, with no click or key press | 4 |

## Criteria and tests

| AC | ID | Tests | What must match | Wrong program |
|---|---|---|---|---|
| 1 | `#5959.babcd1b1` | `opened` | step 30 reached with no help; one press of D writes `{action: 1, repeat: 0}` on `moves` and nothing else; the hash 30 steps later is the app's on that entry | planted: "stays on step 0"; the merge base |
| 2 | `#5959.7a442a2f` | `opened` | shell step 30 reached, steps 0 to 29 all on `title`; the focus none, then `levels_button`, then `settings_button` as Down is pressed twice | the merge base |
| 3 | `#5959.a03ebe6f` | `opened` | `paused` true and one `currentTime`, at ready and 2 s later: 0, 0 and 1 | planted: "the figure at index.html started", and the piece with no logic item |
| 4 | `#5959.80dc1a32` | `opened` | five spans of 0.1 s in the first 2 s hold no mix; after one click on the canvas, the span 0.5 s behind the piece's time is the app's mix of it | planted: "before any click the page mixed the sound theme at …" |
| 5 | `#5959.09a2f7c0` | `opened` | the hashes at steps 30, 90 and 150 by a seek while paused, and at the first step read past each of them in the play that started by itself, which a seek back reads again | none named; its second test fails on the merge base |
| 6 | `#5959.39e0daa9` | `shown` | a person's call on this run's two pictures beside the two from before | none |

## The fixtures

`fixtures.ts`, made at test time. Each piece is 1280 × 720.

- **The logic game**: a `board` piece of 30 s with one `logic@1` item, `rules`, at 60 steps a second, and one `actions`
  control, `moves`: `left` on A and `right` on D. Its program is WebAssembly bytes encoded there. A press moves the ship by
  80 px, the star falls by 2 px a step, and a mixed word takes in the ship and the presses, so an entry one step off, or
  a step too many, differs at every later hash.
- **The shell game**: #5904's fixture game, as `../5904/game.ts` makes it.
- **The piece with an actions control and no logic item**: the same board and control, its star moved by a driver.
- **The figure**: a `figure` piece with the same star and no control.
- **The logic game with sound**: the logic game with one strip, `theme`, a 24 s FLAC sweep from 200 Hz up, so each span of
  it sounds like no other.

## Running it

```sh
npm ci
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5959 --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5959/tsconfig.json
```

`--root` keeps the repo's vitest config out, which needs the built workspace packages. The suite builds `deep-show` with
`--no-default-features --features full` once a file, in `CARGO_TARGET_DIR` or `target/`, and uses the committed player wasm. It
needs Google Chrome (or `CHROME_BIN`) with a WebGPU adapter, headless, and no network, hub or screen. Each export waits
for the machine's GPU lease, so a run takes longer beside another session's export: a call has 30 minutes and a test an
hour, which each test sets itself. It has no `lane.json`: each run has its own browser profile, port and folders. Chrome
runs with `--autoplay-policy=no-user-gesture-required`, so a page may sound with no gesture, and with `--mute-audio`, which
silences the Mac's output and leaves the mix as it is.

`BASE-FAILURE.txt` is the one run on the base commit. A line of the fixture that draws the star changed after it, and the run of
`shown.test.ts` asked for then got no grant, so AC6's picture of the logic game has not been taken with that line.

## The taste call

AC6's pictures are of the page 2 s into its clock after the player is ready. The test gives that page `performance.now` and
`requestAnimationFrame` and hands it 120 frames of 1/60 s, so a second run takes the same pictures. It writes
`logic-game.png` and `shell-game.png` to the git-ignored `target/evidence/5959/` and prints their hashes. Run on the base
commit it writes them too, before it fails: those are the pictures from before the change.

Copy the four to `before-logic-game.png`, `before-shell-game.png`, `after-logic-game.png` and `after-shell-game.png` *(chosen)*, push
them with `node scripts/evidence-media.mjs push 5959 <file>…`, show them, and record the call here as `TASTE.json`:

```json
{ "issue": 5959, "criterion": "#5959.39e0daa9", "verdict": "looks_right", "who": "…", "when": "<ISO 8601>",
  "screenshots": { "before-logic-game.png": "<sha256>", "before-shell-game.png": "<sha256>",
                   "after-logic-game.png": "<sha256>", "after-shell-game.png": "<sha256>" }, "note": "…" }
```

With no call, a call on other pictures, or a picture `docs/evidence/5959/media.json` doesn't list, the test ends
`INCONCLUSIVE`, which is not a pass; `looks_wrong` fails it.

## Where the issue and the design leave a choice

- "Runs its steps" is step 30 within 30 s of `ready`. The planted player and the base stay on step 0 for those 30 s.
- "2 s after `ready`" is the page's own timer, started as the `ready` event ends, so a place the link names has been sought.
- "Mixes no sound" is a `probe({mix})` that answers `null` or only zeros. A sound mixed and then turned down fails.
- "At the piece's time" is the span half a second behind `currentTime`, held to `media_mix` within 0.001 of full scale: a
  sound that starts over, or that is one sample off, isn't there.
- "A key moves the focus": the design's first key on a screen focuses its first control, and Down the next one.
- "The step hashes of its play that started by itself" are read as the page runs, so at the first step past 30, 90 and 150 that
  a read meets, not at those steps.

## Not tested

No criterion names these parts of the scope: another element that holds the keyboard, a script's `pause()` before the start,
a script's event that tries to unmute, a key press as the first gesture, `#marker=` and `#stage=`, a piece with a relay, a
file that fails its hash, and browsers other than Chrome. No WebGPU adapter or no Chrome ends a test `BLOCKED`, which is not a pass.
