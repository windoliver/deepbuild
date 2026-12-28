# Acceptance tests for #5633: the web player draws a live match from its own copy's logic arrays

Written blind from issue #5633 (its two paragraphs and two acceptance criteria), the design it rests on and the base
commit `2f4303fcdd` ("Merge pull request #5637 …"), by a job that never saw an implementation of #5633; none existed on
the base, and no other branch, worktree, pull request or stash was read. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft.

Lean: one test a criterion, the issue's own two-seat match, and the one planted twin criterion 2 names.

## What was read

- Issue #5633, and issue #265 for how the app draws a copy's frame from that copy's own logic arrays. The issue links
  no design section (`node scripts/design-section.mjs --issue 5633` says so).
- `docs/canvas-primitives.md`: Shared play over a relay; Net `net@1`; Net: rollback (prediction, `confirmed`, live
  frames that rest on a prediction); Net: lockstep (window 0: every step a copy runs is confirmed); Net: relay and Join;
  Net: desync and replay (the record: the merged track up to the last confirmed step); Export: web player (`probe()`).
- For surfaces only, read-only: `tests/acceptance/275/` (`match.ts`: `appAndWebArena`, `arenaDoc`, `arenaPlays`;
  `helpers.ts`: `exampleOf('arena')`), `549/helpers.ts` (`liveCopy`, `exportBundle`, `serve`, `Chrome`, `Tab`,
  `startRelay`, `startDoor`, `useBuilds`, `Script`, `runShow`, `failsNaming`), `551/helpers.ts` (`copy551Of`),
  `277/` (a planted web player chosen through the export's scenario: `web_catch_up_jumps`), `533/helpers.ts` (`eval`
  reading arrays at a time), `265/` (a planted twin that names an item and a step), and at the base
  `crates/deep-show/gallery/arena-match.json` (the drivers) and `crates/deep-show/src/frames.rs` (`eval`'s `track` and
  `paths`, answered as `values` by path).

## The surface under test

- The gallery's arena piece (deep_kinds search "rollback window"), read through #275's `exampleOf('arena')`. It draws
  seat 1's mover from `arena.movers[0]` through the driver `mover1_x` (target `items/mover1/at/pos/0`) and seat 2's
  from `arena.movers[1]` through `mover2_x` (`items/mover2/at/pos/0`). Its net item is set to window 0 (lockstep) and
  delay 2, with the relay at the door and a timeout of 120 s, so every step a copy runs is confirmed and a frame never
  rests on a prediction: the app copy's drawn position at a step is then one value, the confirmed one.
- The live match, as #275's `appAndWebArena` plays it: the shipped relay behind #549's door on 127.0.0.1, the app's
  copy (`play_match` on a panel, a person's click on its Join, #275's seeded script for seat 1, 600 match steps), and
  the web export (`video.codec: "web"`) of the same document in headless Chrome, joined through the app's link by a
  person's click on the player's own Join prompt. A person presses seat 2's keys (l, l, k, j, j, k, one every 0.3 s).
- The web player's frames: every 150 ms while the app's copy plays, `probe()` read once: `step` (the step the frame last
  drawn draws), `values["items/mover1/at/pos/0"]` and `values["items/mover2/at/pos/0"]` (the drawn positions), and
  `match.ran` and `match.end` of its copy. A frame counts when its copy's match runs (`ran` at least 1, no `end`) at a
  latest step, `ran − 1`, the app copy has confirmed.
- The app copy's drawn position at step k: the app draws its panel from the document played on its copy's own merged
  track at `(ran − 1)` steps, so it is `eval` of the document at `t = k` steps (in flicks) on the app's
  `record.track`, reading `paths` `items/mover1/at/pos/0` and `items/mover2/at/pos/0`. This holds at the base; the test
  checks it before any web frame: the app's drawn mover1 takes more than one place over the steps the frames show.

### Planted twin

`web_live_draws_track`: the web export run with it as the scenario's `planted`, as #277's planted web copy
`web_catch_up_jumps` (and #172's and #2856's planted players) are chosen: the exported bundle's player draws the
document's baked track during a match, at the page's own shown time, as the base does, and `probe()` reads that frame.

## Criteria to tests

IDs: `#5633.` and the first 8 hex digits of the SHA-256 of each checkbox's text (trimmed, white space collapsed,
`- [ ] ` dropped).

| ID | File (tests) | What it holds | Wrong program it fails |
|---|---|---|---|
| 1 `#5633.8fe748b4` | `ac1-web-frames.test.ts` (1) | In the lockstep two-seat arena match between the app's copy and the web player, the app copy's drawn mover1 moves over the steps the frames show; at least 20 web frames fall in the match; every one draws its copy's latest step (`probe().step` is `ran − 1`) and draws mover1 and mover2 exactly where the app copy draws them at that step, so the web marks move as the copy steps | The merge base, whose player draws the baked track at the page's shown time throughout the match |
| 2 `#5633.27795dda` | `ac2-planted-track.test.ts` (1) | The same match with the bundle exported under `web_live_draws_track`: the app copy's mover1 moves, and the frame check of criterion 1 fails with a failure that names a mover (`mover1` or `mover2`) and a frame (`frame <n>`, its step and its copy's latest step) | `web_live_draws_track` itself must fail; at the base the name doesn't exist and the export refuses it |

Each failure of the frame check reads `frame <n> draws step <s> while its copy's latest step is <k>: mover1 at <x>,
where the app copy draws it at <y> at step <k>`, naming every mover that differs, or both when only the step does.

## Run them

```sh
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
npm ci                                                           # once, in a fresh worktree, under scripts/lease
for f in ac1-web-frames ac2-planted-track; do
  CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 240 -- \
    npx vitest run --root tests/acceptance/5633 $f.test.ts --testTimeout=600000 --hookTimeout=3600000
done
node node_modules/typescript/bin/tsc -p tests/acceptance/5633/tsconfig.json
rm -rf tests/acceptance/5633/node_modules                       # vitest's cache after a --root run
```

The suite runs with its own root, as #275's does: the checkout's root config loads only once the workspace packages
are built.

Each file builds `deep-logic`, `deep-show` and `deep-relay` with cargo and #532's assembler (build them first under
`scripts/lease` so the files' builds find them done). Hosts: this Mac with `/Applications/Google Chrome.app` (or
`CHROME_BIN`) giving a WebGPU adapter headless, and `openssl` for the relay's certificate. A live phase that doesn't
finish within 40 minutes reads INCONCLUSIVE on a machine loaded past its cores, never PASS.

`BASE-FAILURE.txt` is one run of both files at the base.
