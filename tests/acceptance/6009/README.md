# #6009 acceptance tests: the seed of the day

Written blind from issue #6009, the design sections it links and base commit `973796ce04`, by a job that saw no
implementation, branch, PR or plan. Every expected value comes from the issue, the design or this suite's own fixture
game. The implementing agent never edits these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

**Not run.** The job was told to run no build, test or type check. The expected failures below are read from the base's
code, not observed. The one thing run was a small Node script that instantiated the level's WebAssembly by hand.

## What was read

- The issue, live, and `node scripts/design-section.mjs --issue 6009 --all`. AGENTS.md.
- The suites 6003, 3605, 5904, 6031 and 833. Helpers are copied and cut down from them, never imported.
- For surfaces only: `crates/deep-logic` (`shell.rs`, `shell/{run,journey,rules,profile,input,level_controls}.rs`, `clock.rs`,
  `profile.rs`, `play.rs`), `crates/deep-replica/src/drive/{game_shell,play,plant}.rs`, `crates/deep-player/src/shell.rs`,
  `crates/deep-show/src/export/shells.rs`, `packages/checks/playtest/{index,shell}.ts`, `scripts/proof-change.mjs`, `scripts/lanes-lists.mjs`.

## Criteria to tests

| Criterion | File | What it holds | Wrong program | Expected failure at the base |
|---|---|---|---|---|
| AC1 `#6009.f2969d32` | `daily` | At 1,797,550,200 the copies at −480 and +540 minutes both hold day 20,804 on their level's track, with one level hash and one shell hash at level step 0; at 1,797,553,800 both hold 20,805 | `daily-adds-offset`: the +540 copy starts on 20,805, and the check fails naming 20,805 and 540 | the shell is refused, `shell.control`: `{start: daily}` "starts a level the shell lacks"; the planted name is unknown, so that replica doesn't start |
| AC2 `#6009.6d50f928` | `daily` | Two runs of 20,804 at different hours, equal hashes at every step; 20,805 differs at level step 0. The track replayed alone, clock 3 days on: day 20,804, the run's arrays at every step, the run's final hash. The level's `reads` name no reading | `daily-rereads-day-at-replay`: the replay first differs at step 0, and the check fails naming `step 0` | the same two |
| AC3 `#6009.166a2a93` | `daily` | Six runs in one launch: 20,804, 20,805 (lost), 20,806, 20,806 with a better score, 20,808, 20,807. Streaks 1, 2, 3, 3, 1, 1; best 3; four results | `daily-keeps-better-run`: fails naming 20,806. `daily-back-resets-streak`: fails naming 20,807 | the shell is refused; the check fails on the shipped program with `shell.control` |
| AC4 `#6009.8101da65` | `record` | 70 days in one launch: the record's file holds days 20,810 to 20,873 in order with score and win, and streak 70. Relaunch: all back from step 0 with an empty shell track. Start fresh: none. Relaunch: all back. Records deleted, relaunch: none | `daily-outside-profile`: fails naming one of the `daily_…` arrays | the same two |
| AC5 `#6009.416a45fc` | `web` | The exported game played by keys through day 20,804, day 20,805 and a practice run, then the page's recorded inputs played in the replica under the same clock script: `screen`, `focus` and `hash` equal at every step | none named | the export is refused, `shell.control` |
| AC6 `#6009.9b46131d` | `record` | `daily.level` 1 in a shell of one level, a `daily.score` naming no array and one naming no logic item: each refused with `shell.daily` before any step, naming the field, by the replica and by the check | none named | the right shell isn't admitted: `shell.control` |

IDs are `criterionId`'s in `scripts/proof-change.mjs`. `twins.json` maps the four criteria that name wrong programs.

Each planted test first passes the same `daily` journey on the shipped program.

## Surfaces chosen here

Used as the issue gives them: `daily: {level, score}`, `does: {start: daily}`, the six shell arrays, the entry, `shell.daily`, the
journey `daily`. Used as the base has them: the replica's `inputs` journey, `store`, `launch`, `profiles[].file`, `level_tracks`,
`level_hash`, `refused`, a level's track replayed alone (`journey: replay` with `of`), and the web player's `probe().shell`.
**The rest is this suite's**, the smallest the criteria need.

1. **The clock script beside a shell.** `clock: {start, rate, jumps, offset}` stands at the top level of the replica's `play` call,
   beside `shell`, as a piece's play takes it. Its steps count from the shell's step 0. `start`, `rate` and `jumps` are #833's.
2. **`offset`** in the clock script: the viewer's UTC offset in minutes, a number, 0 when left out. It is the reading's second value.
3. **The day's entry** in `level_tracks[].entries`: `{t: 0, daily: {day}}`, `day` a number. Other keys are free.
4. **A replay of the level's track alone** (`shell: {journey: replay, of, steps, values}` with `track`) takes `clock` too. The shipped
   program never reads it there.
5. **Rows.** In a shell that has `daily`, each replica row also gives `daily_day`, `daily_streak`, `daily_best`, `daily_days`,
   `daily_scores` and `daily_won`, as the arrays stand after that step. A single value may be a number or a list of one, and a win
   `true` or 1.
6. **The profile record** holds the same six names in its `arrays`. `daily_days`, `daily_scores` and `daily_won` always have 64 elements.
   With nothing kept, `daily_day` is −1 and the streak and best 0. Results stand oldest first; an unused element's day is 0 or below,
   and where unused elements stand is free.
7. **The check's input for the journey.** `play: {piece, seed, journeys: ["daily"], devices, sizes, level: {span}, daily: {runs: [{clock, actions}]}}`.
   `actions` is `{action → [level step]}`, as `level.actions`. The runs share one profile store that starts empty. Each is a
   launch of its own under its own `clock`: from the title, the control that starts the daily is activated and the level played
   with `actions` until it ends. The check passes when each run's day, result and streak are the issue's, each launch starts from
   what the one before kept, and each run's level track, replayed alone under a clock 3 days on, gives the run's day and final hash.
   Every replica call it needs goes through `deep.canvas.play`, with `clock` beside `shell`.
8. **What a `shell.daily` failure names.** The message holds `shell.daily` and: the day the planted shell started and the offset in
   minutes (AC1); `step 0` (AC2); the run's day (AC3); one of the six array names (AC4). A day may be written 20805 or 20,805.
   The words around them are free.
9. **The refusal** has code `shell.daily` and a message holding `daily.level` or `daily.score` (a `/` for the dot will do).
10. **The web player's clock script** is `clock` on the `export` call, as in 1. The bundle carries it, and the page's shell reads it
    from its own step 0. `probe().shell.arrays` holds the six arrays.
11. **Delete** is the removal of the store's `.profile` files, the folder of `profiles[].file`, since the base gives a shell no other
    call for it.

### Planted programs

Each is a `DEEP_DRIVE_PLANT` name in a build with `env-plants`, and is the shipped program with one thing changed.

| Name | What it does |
|---|---|
| `daily-adds-offset` | Takes the day from the seconds plus the viewer's offset |
| `daily-rereads-day-at-replay` | A level's track replayed alone takes its day from the call's clock script, not from the entry |
| `daily-keeps-better-run` | A later run of the last kept day replaces its result when its score is higher |
| `daily-back-resets-streak` | A finished run on a day before the last kept sets the streak to 1 |
| `daily-outside-profile` | Leaves the six arrays out of the profile record, so a launch starts with none |

The criterion's own order leaves the streak at 1 on day 20,808, where a reset to 1 can't be seen. So the planted run is 20,807,
20,808, 20,807: the streak is 2 when the clock moves back.

## The fixture game

`game.ts`, made at test time: a 1280 × 720 board with one `shell@1` item, `game`, the six screens, one level and a 2-step cut. The
first control of the title, the level select and game over starts the daily, so Down and Enter start it from each.

The level has one logic item, `rules`, at 60 steps a second. `hit` (KeyH) adds 1 to `score`, `finish` (KeyF) sets `done`, `fall` (KeyX)
sets `lost`. `init` keeps the seed's low 32 bits, `roll` shows them, and `noise` mixes them in at every step. The program is
WebAssembly bytes encoded in `game.ts` against the region map `deep-logic`'s `check` gives.

Runs in one launch take 40 shell steps each. The clock script jumps on the first of them and the daily starts on the eleventh.

## Run them

```sh
npm ci
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6009 \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism [daily.test.ts | record.test.ts | web.test.ts]
node node_modules/typescript/bin/tsc -p tests/acceptance/6009/tsconfig.json
```

`daily.test.ts` and `record.test.ts` run on headless Linux or macOS with no GPU and no Chrome. They build `deep-logic` and
`deep-drive` (with `env-plants`). `web.test.ts` runs on the reference Mac: it also builds `deep-show` and needs Google Chrome (or
`CHROME_BIN`) with a WebGPU adapter, headless. It uses the committed player wasm and never builds it. A build that fails, no
Chrome or no adapter ends `BLOCKED`, which is not a pass.

## Not tested

- That the seed is hash(the document's seed, "daily", the day) by value: the criteria ask only that days differ and a day repeats.
- A daily played inside a start fresh: the issue doesn't say whether its result then replaces the kept record.
- A shell with `daily` played with no clock script, and the `daily` journey by a pad or touches: no criterion names them.
