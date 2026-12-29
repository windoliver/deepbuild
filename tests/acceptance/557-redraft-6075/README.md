# Acceptance tests for #557, criterion 1: the descender plays a keyboard crawler

Written blind from `issue.md`, the design and the base commit. Nothing here has been run. Criterion 2 is not covered.

`crawler.test.ts` holds one test of the criterion and one of its planted bot. Both go through the same judge,
`mistakesOnRoute` in `stage.ts`. `fixtures.ts` holds the crawler, its controls, its play interface and its playtest.

```sh
npx vitest run --root tests/acceptance/557 --testTimeout=600000 --no-file-parallelism
npx tsc -p tests/acceptance/557/tsconfig.json
```

## The fixture

One corridor on a 5 × 7 floor, from the hero at (1, 3) to the exit at (1, 5): 2 moves north, 2 east, 4 south, 2 west,
then the stairs. The crawler takes a move into an open cell, lists each move it would take, and publishes in `heard`
the 16 bytes it read for the last entry on `moves`. The D press is a real key press through `deep-show run` on a
document with the same controls. The value it writes is then played into the crawler, which publishes its bytes too.

## Expected values

"Design" is `docs/canvas-primitives.md`.

| Value | Where it comes from | The sentence |
|---|---|---|
| The entry for a listed move east row is the control's east index with repeat 0 | `issue.md`, criterion 1 | "whose entry for a listed move east row is that control's east index with repeat 0, byte for byte a D press's entry" |
| North 0, east 1, south 2, west 3, for the names `a_north`, `b_east`, `c_south`, `d_west` | Design, Control: actions, key repeat and gamepads | "an action's index in `actions` by name, in code-point order as canonical JSON sorts keys, never as written, with `repeat: u16` (0 for the press)" |
| The crawler reads the words 0, 1, 0, 0 for a move east | Design, the same section | "In a logic item's read region, 16 B: `u32 tag` (0 an action, 1 a stick, 2 a look), `u32` the action's index, …, `i32` the repeat, x or dx, `i32` 0, y or dy" |
| D is `KeyD` | Design, the same section | "A key chord names physical keys, each by its `KeyboardEvent.code`" |
| A listed row is (action, x, y), north 0, south 1, east 2, west 3, descend 4 | Design, Play interface `game.play@1` | "i32 rows of (action, a, b), `action` an index into `actions` in declaration order and `a`, `b` its arguments (a cell's x and y, …)" |
| The entry at step k is for a row listed at step k − 1 | Design, the same section | "A first-party bot acts only by choosing a listed row, which becomes the entry a player's gesture on that action's control would make (…), stamped at the next step with the writer `bot`" |
| The 10 moves of the corridor, in order | Design, Check input: playtest: the bots | "the descender walks the same way to the nearest exit and takes its `action` there. Each acts only through a listed row whose target is the next cell of its path" |
| The run's track reaches the run's own final hash without its bot | Design, Check input: playtest | "Every run's track is played again in a fresh replica without its bot and must reach the same full-state hash" |
| The playtest passes and counts 20 runs | Design, Check input: playtest | "`runs: u16 = 20 (per bot)`" and "`testsRun` counts runs" |
| The band [1, 1] is read at its first look | Design, Check input: playtest: the bots | "A band of [0, 0] or [1, 1] claims every run … it is read at its first look, never refused and never played again" |
| The planted bot only moves north, and fails `playtest.band` naming the descender and its share | `issue.md`, criterion 1 | "a planted bot that writes the control's first action for every row only ever moves north and fails playtest.band, naming the descender and its share" |
| The planted share is 0 | The fixture, with the sentence above | A hero that only moves north never reaches an exit that lies south of it |

The floor, the seed 557, the span of 40 steps, the goal `escaped` and the band are the fixture's own.

## The planted program

`bot-writes-first-action` (`DEEP_DRIVE_PLANT`, the `env-plants` build of `deep-drive`) writes the control's first
action whatever row the bot chose. Its entries for the two moves north are right by luck. Its entry for the first
listed move east row is north's, so the judge fails there, the hero stands at the corridor's north end and no run
takes the stairs.

## Not settled

- **Which action is the control's first.** The criterion says the planted bot only moves north. By the design's
  code-point order, controls named `north`, `south`, `east` and `west` have `east` first. So the control's actions are
  named to put north first, and the play interface's actions keep the names north, south, east and west. East's index
  then differs from its place in the control as written and in the interface.
- **A control handed over out of order.** The replica gets the piece as canonical JSON, as a hub's stored document is.
  No test hands it a piece whose keys are in another order, which the design's "never as written" may also cover.
- **The planted bot's name.** Neither the issue nor the design names it. It is taken from the base commit's
  `crates/deep-replica/src/drive/plant.rs`.
- **The base already holds this plant and the mapping it breaks.** So these tests may pass at the base, and the planted
  bot is then what shows they can fail.
- **How the message spells a share.** Neither source says. The test reads `share 0`, the spelling
  `tests/acceptance/555/README.md` set.
- **The moves' `args`.** The issue doesn't give them. They are `cell`, since the descender needs a row with a target.
