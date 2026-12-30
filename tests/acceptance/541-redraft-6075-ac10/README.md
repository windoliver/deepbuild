# #541 acceptance tests: the web row of the pad mapping table

Written blind for criterion 10 of issue #541 (`#541.8f9bf5db`), from the issue, the design sections it links,
`docs/adr/0037-the-actions-control.md`, `GLOSSARY.md`, `AGENTS.md` and the code of the base commit. The other criteria
are not covered here. The code was read only to find the surfaces and how to call them. Nothing was run: imports, names
and types were checked by reading.

The base commit already holds a web pad backend (`crates/deep-player/src/pads.rs`, `web/element.js`), so the test may
pass there. The two planted programs are what show that it can fail.

## What runs

`ac10-web-pad.test.ts` builds `deep-show`, exports one piece to the web player, and plays the bundle in headless
Chrome. The export, the page server and Chrome are #172's helpers. The piece, the fixture pad, the schedule and the
judgement are in `helpers.ts`.

Once the player is ready, the page gets the test's own pad list (`navigator.getGamepads`) and a clock the test moves
by 1/120 s a frame. The test makes each change to the pad when `probe().step` reaches its step, and no wait depends on
time passing. `probe().entries` gives the input track. An entry belongs to the change whose 10 steps hold its time, and
it must be stamped at the change's own step or the next one.

| Steps | Change to the pad |
| --- | --- |
| 10, 20 … 140 | buttons 0 to 5, then 8 to 15, one at a time, each held for 5 steps |
| 150 | axis 1 goes to −1 and stays |
| 160 | axis 3 goes to 1 and stays |
| 170 | button 7 goes to 1 and stays |

## Expected values

`issue.md` is the issue's criterion 10 unless the row names another part. "Control: actions" is `docs/canvas-primitives.md`,
Control: actions, key repeat and gamepads. "ADR 0037" is `docs/adr/0037-the-actions-control.md`.

| Value | File | Sentence |
| --- | --- | --- |
| Buttons 0 to 5 and 8 to 15 write the actions of south, east, west, north, l1, r1, select, start, l3, r3, up, down, left and right | `issue.md` | "buttons 0 to 5 and 8 to 15, pressed one at a time 10 steps apart, write the actions of south, east, west, north, l1, r1, select, start, l3, r3, up, down, left and right in that order" |
| Presses 10 steps apart | `issue.md` | the same sentence |
| Each entry is stamped at the change's step or the next one | ADR 0037 | "A reading is stamped at the first step not yet run". Why two steps are allowed is under Not settled |
| Each action's index: `on_down` 0, `on_east` 1, `on_l1` 2, `on_l2` 3, `on_l3` 4, `on_left` 5, `on_north` 6, `on_r1` 7, `on_r2` 8, `on_r3` 9, `on_right` 10, `on_select` 11, `on_south` 12, `on_start` 13, `on_up` 14, `on_west` 15 | Control: actions | "an action's index in `actions` by name, in code-point order as canonical JSON sorts keys, never as written" |
| `repeat` 0 for a press | Control: actions | "with `repeat: u16` (0 for the press)" |
| One entry a press, and none at its release | Control: actions | "A press of a key chord or a pad button that an action in the current context holds writes one entry with that action's index, at the gesture"; no action here declares `release` |
| Axis 1 at −1: left stick (0, 64) | `issue.md` | "axis 1 at −1 writes the left stick as (0, 64)" |
| Axis 3 at 1: right stick (0, −64) | `issue.md` | "axis 3 at 1 writes the right stick as (0, −64)" |
| Each stick writes one entry while it is held | Control: actions | "writes an entry when that pair changes, at most one a step" |
| Button 7 at 1: r2's trigger 32,767 | `issue.md` | "button 7 at a value of 1 writes r2's trigger as 32,767" |
| Stick dead zone 0.2, r2 dead zone 0.05 | Control: actions | "`sticks: {left \| right → {dead_zone: 0..1 = 0.2}}`" and "`triggers: {l2 \| r2 → {dead_zone: 0..1 = 0.05}}`" |
| A step is 11,760,000 flicks | `docs/canvas-primitives.md`, The unit | "One flick is 1/705,600,000 of a second", at 60 steps a second, the rate of the issue's criterion 2 |

## The planted programs

`twins.json` names them for `#541.8f9bf5db`. Each is one wrong line in `crates/deep-player/web/element.js`, where the
page's pad is handed to the player, kept in `twins/<name>/lines.json`. The export puts that file in the bundle, so the
test plays the wrong line. The web row itself is Rust compiled into the player's stored wasm, which a changed source
line would not rebuild, so each twin gives the wrong row's effect from the page's side.

| Twin | What it gets wrong | How the test fails |
| --- | --- | --- |
| `axes-passed-through` | negates axes 1 and 3 before the web row negates them, so the page's own signs reach the track | the first failure is at step 150, with the left stick at (0, −64): "A planted backend that passes the page's axes through writes (0, −64) for the left stick and fails" |
| `west-and-north-swapped` | hands button 2's value over as button 3's and button 3's as button 2's, so the table reads west as north | the first failure is at step 30, the third press, with north's action in place of west's: "a planted table with west and north swapped fails at the third press, each naming the step" |

If a change rewrites one of those two lines, its twin no longer applies and the proof lane says so.

## Settled, and left out

**Button 7 is also the r2 button.** The context binds r2 to an action too, and ADR 0037 says when it counts as pressed:
"A pad button is down from half its value", "so l2 and r2 are a trigger's value and a button's press from one reading".
So at a value of 1 r2's action is written beside the trigger. The test doesn't assert it. The criterion names the
presses of buttons 0 to 5 and 8 to 15 only, and of button 7 only the trigger, so a failure there would not be a failure
of this criterion. At step 170 the test reads the trigger entries alone.

## Not settled

- **Which number the first step not yet run has.** ADR 0037 gives the rule and not the number beside the step the player
  shows. #172's README reads `probe().step` as "the steps run", and counting steps from 0 that makes the shown step the
  first one not yet run. The design's Logic section says "Step k runs at k times the step length", which makes it the
  next one. The test takes either and fails any other step.
- **The entry's field names.** The issue and the design give a stick's `{stick, x, y}` and an action's `repeat`. The
  names `action` for the index and `trigger` and `value` for a trigger come from the code.
- **The step rate without a logic item.** The issue gives none for this piece. The test uses 60 a second.

## Run

```sh
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/541 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/541/tsconfig.json
```

It needs the Rust toolchain, `npm ci`, the player sets from `refs/player/*`, and Google Chrome (or `CHROME_BIN`) with a
WebGPU adapter in headless mode. Without Chrome or the adapter the run ends `BLOCKED`, which is not a pass.
