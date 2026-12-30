# #5992 acceptance tests: the pilot and the craft form

Acceptance tests for criteria 2 to 6 of windoliver/deepbuild#5992. Every expected value comes from `issue.md` or
`docs/canvas-primitives.md`. Nothing here has been run: the job that wrote it could only read files.

The tree it was written in already holds an implementation, so this suite is not fully blind. The drafter read parts
of `crates/deep-logic/src/pilot.rs` (its setup, its frame and wander, its stick entries, its speed target with throttle
and brake) and `docs/adr/0111-the-pilot-and-the-craft-form.md`, which reports a model's lap times on this course and
how an earlier suite shaped it. No expected value was taken from either. After a reader's comments, criteria 3, 5 and 6
and the shared gate assertion were redrafted from the issue and the design.

## Expected values

| Criterion | Expected | File | The sentence it comes from |
|---|---|---|---|
| 2 `#5992.d8dcea15` | 20 of 20 runs pass `{gates, laps: 3}` in a 150 s span | `issue.md` | "finishes `{gates, laps: 3}` in 20 of 20 seeded runs within a 150 s span" |
| 2 | the planted piece fails `playtest.goal_missed`, naming gate 3 | `issue.md` | "misses gate 3 and fails `playtest.goal_missed`, naming it" |
| 3 `#5992.95ca0f8e` | the first yaw entry turns the unit left, the first pitch entry raises its nose | `issue.md` | "the pilot's first yaw entry turns it left by the vehicle body's sign and its first pitch entry raises its nose" |
| 3 | left is a positive yaw entry | `docs/canvas-primitives.md`, the pilot and the craft form | "a positive yaw turns the unit left, as the vehicle body steers" |
| 3 | the planted pilot writes both sticks | `issue.md` | "A planted pilot in the extension's conformance kit that writes its sticks in world axes" |
| 3 | its first yaw entry comes later than the real pilot's | `issue.md` | "the unit starting at a heading of −90° and the line ahead along +Z": in world axes the line starts dead ahead, so the wanted yaw, "2 × speed × sin α ÷ look_ahead", starts at 0 |
| 3 | the planted pilot misses gate 1, and the failure names the goal | `issue.md` | "misses gate 1 and fails, naming the goal" |
| 4 `#5992.6f1aec22` | at most 16.58 + 0.3 m/s at 0.8 and 13.11 + 0.3 m/s at 0.5 | `issue.md` | "at or under √(0.8 × 12 × 28.65) = 16.58 m/s plus 0.3 m/s, and one at 0.5 at or under 13.11 m/s plus 0.3 m/s" |
| 4 | the planted pilot reaches the first turn and misses its gate, named | `issue.md` | "reaches the first turn from a standing start [...] misses its gate and fails, naming it" |
| 5 `#5992.cab3ffc6` | 20 of 20 runs lap the oval | `issue.md` | "laps a level oval of 25 m bends in 20 of 20 runs" |
| 5 | each of those runs holds a bank of 44.4° within 3° | `issue.md` | "and holds a bank of atan(0.8 × 12 ÷ 9.81) = 44.4° within 3° through the middle third of each bend" |
| 5 | the planted pilot misses the first bend's gate, named | `issue.md` | "never turns, misses the first bend's gate and fails, naming it" |
| 6 `#5992.7ef0f1a4` | best laps in [15.5, 19] s and [19, 24] s, share [0.8, 1.0] | `issue.md` | "put their best laps in the brief's bands, [15.5, 19] s and [19, 24] s with share [0.8, 1.0]" |
| 6 | the 0.8 pilot's median best lap is lower | `issue.md` | "the 0.8 pilot's median best lap is lower" |
| 6 | planted: one median, and a band fails, named | `issue.md` | "gives both levels one median and fails a band, naming it" |
| 6 | the band is named by the code, the test `bot <i>` and the goal | `docs/canvas-primitives.md`, the driver and the vehicle form | "failing `playtest.band` in the test `bot <i>`, naming the goal" |

## Fixtures

From the issue: the course (60 m straights at 0 m and 30 m, half turns of 25 m radius climbing and falling 30 m at a
constant rate, 8 gates of 8 × 8 m), throttle 4 m/s², brake 8 m/s², top speed 30 m/s, yaw 60°/s, pitch 30°/s, 12 m/s²
sideways, g 9.81 m/s², `wander` 0.5 m.

The issue doesn't give these inputs, so they are this draft's choice. None is an expected value:

- The gates: 2 m deep, at the middle and end of the first straight, the middle and end of the climbing turn, the
  middle and end of the second straight, and the middle and end of the falling turn. Gate 3 is the first turn's.
- The oval: the course with no climb, so its straights are 60 m too. Its span is 60 s and its goal 1 lap.
- The banking craft's roll rate, 90°/s; its pitch rate is the yawing craft's.
- Criterion 3's line, (0, 0, 0) to (0, 60, 240), its gate 1 at (0, 15, 60) and its 10 s span.
- The craft keeps its wings level when it yaws, turns about the world's up, holds its pitch within 60°, and reckons
  its sideways limit and its banked turn at 1 m/s or more, so neither divides by zero at rest.
- `wander` 0.5 m, the issue's one value, in criterion 2's runs, so that their seeds differ. Criterion 5 names no
  wander, so its runs keep the bot's default of 0.

`craft.ts` writes each piece as WebAssembly text and `course.ts` holds the geometry. The line rider moves along a
table of the same course and has throttle and brake alone.

## Planted programs

| Criterion | Planted | What it gets wrong |
|---|---|---|
| 2 | `IGNORES_THE_PITCH_STICK`, a piece in `craft.ts` | it reads the pitch stick as 0, so it stays at 0 m under gate 3 |
| 3 | `DEEP_DRIVE_PLANT=pilot-world-axes` | it finds the bearing and elevation in the world's axes, not the unit's |
| 4 | `DEEP_DRIVE_PLANT=pilot-ignores-curvature` | it never slows for a bend, so the craft can't hold the first turn |
| 5 | `DEEP_DRIVE_PLANT=pilot-wings-level` | it never rolls, so the craft flies straight on |
| 6 | `DEEP_DRIVE_PLANT=pilot-ignores-turn-use` | it takes one bend speed at every level |

Each criterion names its planted program. The four pilots are the replica's own, under the names the design gives.
The planted runs of criteria 2, 4 and 5 play 1 run where the criterion's own test may play 20.

A pilot that does nothing also misses every gate, so no planted test passes on a miss alone. For gate 3 the unit must
first fly through gates 1 and 2. For criterion 3's gate 1, which has no gate before it, the planted pilot must write
both sticks, write its first yaw entry later than the real pilot does on the same flight, and fly farther than the
gate lies from the start. The real pilot passes that gate on the same flight.

## Not settled

- **Where the planted pilots live.** Criterion 3 puts its planted pilot in the extension's conformance kit. The
  design's as-built text names it as a replica plant, and this suite uses that.
- **The grade breaks.** Built as the issue words it, the course's grade changes sharply where each half turn meets a
  straight. The issue doesn't say whether they are eased. The lap bands and bend speeds are read on the uneased course.
- **Criterion 5's laps.** The issue gives no lap count.
- **How criterion 5's bank is read.** The bank belongs to each counted run, but a playtest's result carries no
  attitudes. So each counted run is played again from its seed with the attitude asked for, and its track must be the
  counted run's. With no wander the 20 runs may all be alike.
- **How a band is named.** The design doesn't give a lap band failure's wording. The suite asserts only the code, the
  test `bot <i>` and the goal. Each level is its own playtest with its own goal, so the goal tells which band failed
  and no test reads a run's name.
- **Words taken from the code.** The outcomes `passed` and `failed`, and the result's `runs` list, are the check
  result's own surface. The issue and the linked design sections don't spell them.
- **Criterion 4's 21.9 m/s and 40 m.** They explain why the planted pilot misses; no test asserts them.
- **Later laps of a planted run.** The suite also asserts that a planted unit never enters the gate it misses. A unit
  that strayed back through that gate on a later lap would fail this assertion.

## Run it

```sh
node scripts/throttle.mjs test --wait 120 -- sh scripts/lease \
  npx vitest run --root tests/acceptance/5992 --testTimeout=600000 --no-file-parallelism
npx tsc -p tests/acceptance/5992/tsconfig.json
```

deep-drive answers `play` off macOS too (`crates/deep-replica/tests/drive_off_mac.rs`), so no test asks for a Mac.
