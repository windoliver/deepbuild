# Acceptance tests for #5878: couch play

Written blind from issue #5878, the design sections it links and the base commit `d1986341d0`, by a job that saw no
implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a
blind redraft.

## What each test shows

| File | Shows |
| --- | --- |
| `ac1-two-pads` | Two pads write their own players' entries. Both press within step 61, player 2 first, and logic reads player 1's entry first. The run file, in its own order and reversed, replays to the same full-state hash. |
| `ac1-two-pads`, planted | `local_pads_merged` makes both pads one player, and the failure names the entry at step 61. |
| `ac2-join` | A second pad's `join` seats player 2, and `local.seats` reads it on the stamped step. A third pad past `max: 2` gets no seat and writes nothing. The keyboard and the pointer are one player. |
| `ac3-split-views` | Each view holds its own runner at its middle, and the lantern whose `seen` is player 2's alone shows in view 2 only. Split and shared reach equal full-state hashes. |
| `ac3-split-views`, planted | The same logic item reading `match.me` is refused at check, naming `level`. |
| `ac4-disconnect` | An unplugged pad's seat reads absent within one step. The pad comes back after 5 s as the same player. After 10 s away the piece's bot plays the seat. |
| `ac5-two-bots` | A playtest with two first-party bots as local players 1 and 2 passes on the co-op level, whose door opens only with both runners on their plates. Each bot's own pace is found under its own player. |
| `ac6-web` | Two emulated pads play the co-op level in headless Chrome. Its entries and its full-state hash at every checkpoint are the app's. |
| `ac7-castle-cost` | A cap that fits one view of the castle refuses two, `over_budget`, naming the GPU time. A second test reads two views' frame GPU time against the showpiece class's 10 ms. |
| `ac8-taste` | The run records two bots playing the co-op level in split views and reads the one taste call. |

## What was read

The issue; `node scripts/design-section.mjs --issue 5878`; AGENTS.md; ADR 0001. For call shapes at the base: suites `541`,
`290`, `552`, `506`, `277`, `5990`, `6318-redraft-a`, `5739`, `2888`, `194-redraft-ac11`, `3017`, `4278`, `1048` and `5984`, and
the sources of deep-show, deep-gpu, deep-player and the playtest they call.

## The surface under test

The issue names `local: {players: {min, max}, join, views}`, a split view's `player`, `match.me`, and `local.seats` (0 empty,
1 seated, 2 absent). The shapes below it leaves open. Each is in one place, all but the last three in `surface.ts`.

| Shape | Where | Reason |
| --- | --- | --- |
| A pad's press is `{type: 'pad', slot, button, value}` | `padButton` | #541's test-backend event, with the slot that tells pads apart |
| A pad leaving or coming back is `{type: 'pad', slot, connected}` | `padConnected` | The same event, with the one fact the seam reports |
| An entry's player is its `player`, and none means 1 | `playerOf` | As the base's track writes it |
| An entry applies on step ceil(t / step) | `stampOf` | The base's rule |
| A seat entry is `{seat: {player, state}}`, state `joined`, `absent`, `back` or `left` | `seatEntries` | The issue's "one seat entry at the step a device joins, goes absent or comes back". Only `joined` is asserted |
| The planted backend is the scenario's `planted: 'local_pads_merged'` | `MERGED_BACKEND` | deep-show takes its other planted twins this way |
| A run file is `{piece, track, steps}`, replayed by handing its track to `logic` and `eval` | `runFile` | The base's replay |
| Two bots in one run are one entry of the check's `bots`, `{local: [bot, bot]}`; the nth is local player n | `localBots` | `bots` is a list of runs' bots at the base, so a pair needs one entry |
| A seat given up after 10 s reads 0 | `GIVEN_UP` in `fixtures.ts` | The issue gives three values and calls that seat neither seated nor absent |
| The fixture's own logic plays a given-up seat | `levelProgram` in `fixtures.ts` | #277's rule: the piece's bot plays a seat its logic reads as open |
| Two views' GPU time is bounded by the split frame's `gpu_ms` plus each half drawn alone | `readRun` in `castle.ts` | At the base a frame's `gpu_ms` leaves out its overlay views, so the frame alone could pass without them |

A `join` press may also write a `moves` entry; no test counts it.

AC7's reading is PASS when the bound holds 10 ms in `judgeLimit` over five runs, FAIL when the split frame's own time is
over, and INCONCLUSIVE otherwise, or off the reference Mac, or without the GPU lease.

## Run it

```sh
npm ci --ignore-scripts --prefer-offline
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 RUSTC_WRAPPER= \
  node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/5878 --testTimeout=1800000 --hookTimeout=1800000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5878/tsconfig.json
```

## How the documents were checked

Each document was run without its new fields on already built copies of deep-show and deep-drive, with no build and no
grant. The base presents them all, takes the presses, plays the level with one bot, exports it to the web with the
app's hashes, and films it. What that showed is in `BASE-FAILURE.txt`.

## The taste call

`ac8-taste` writes `docs/evidence/5878/two-bots-split.mp4` and prints the sha256 of its frames' hashes. Attach the recording to the
PR, show it to the owner and record the answer in `TASTE.json` beside this file. Without it, or with other frames, the
run is INCONCLUSIVE.

```json
{ "issue": 5878, "criterion": "#5878.ebacd606", "verdict": "looks_right", "who": "the owner", "when": "2026-12-31T12:00:00Z",
  "recordings": { "two-bots-split.mp4": "<the printed sha256>" }, "note": "" }
```
