# Acceptance tests for #5990, criterion 5: a rival's catch-up

Written blind from `issue.md`, the design sections it links and the code in this folder at the base commit. Nothing was run: imports, names and types were checked by reading. This suite covers criterion 5 (`#5990.2fd74d1a`) and no other. The base already holds `packs/racelib-1.0.0`, `race.line` and its planted libraries, so these tests may pass at the base. The code was read for surfaces and calls, and no expected value comes from it. Two sets of inputs do come from code: the arrays' alignment and the contact frictions, both under "Taken from the code". A dispute goes to a blind redraft (design: Dogfooding).

## Run

```sh
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5990 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/5990/tsconfig.json
```

## The surface

`ac5-catch-up.test.ts` starts the real `deep-drive` (#184's helpers, debug build with `env-plants`) and makes one `play` call on a canvas document.

- **The world** holds two vehicle bodies, `rival` and `player`, on #923's oval, stepped at 120 Hz with logic at 60 Hz.
- **The program** (`program.ts`) is this suite's own. It links `race.line@1.0.0` and imports `lib:race.lib@1`, reads both cars, and calls `step` with the player as car 1 and catch-up on. It fires the library's `drive`, `steer` and `brake` on the rival only.
- **The player's car** takes the playtest driver's entries: a throttle, a brake and a steering stick.
- **The lead** is worked out here from the two bodies' positions, each measured along the oval in closed form and counted over the laps. The library's `along` is not read. A lap is the rival's, counted from the course's first point.

## Expected values and inputs

| Value | Where it is used | File | The sentence it comes from |
|---|---|---|---|
| lead within [30, 90] m, laps 3 to 6 | `leadFailures` | `issue.md`, criterion 5 | "the car's lead along the line stays within [30, 90] m (drafted) over laps 3 to 6" |
| judged from the first step past 60 m | `leadFailures` | `issue.md`, criterion 5 | "once it has first passed 60 m" |
| more than 200 m by lap 6 | the twin's test | `issue.md`, criterion 5 | "A planted library that ignores `catch_up` passes 200 m by lap 6 and fails the fixture, naming the lap" |
| `grip_use` 0.5, skill 0.8, lead 60, ease 0.25 | the call and the program | `issue.md`, criterion 5 | "driven by the playtest's driver at `grip_use` 0.5 and one car at skill 0.8 with `catch_up {lead: 60, ease: 0.25}`" |
| `push` 0.05, `look_ahead` 6, `gap` 8, `pass` 2.5 | the program | `issue.md`, Fields | "`step {course, cars, player …, look_ahead: m = 6, gap: m = 8, pass: m = 2.5, catch_up: {lead: m = 60, ease: 0..1 = 0.25, push: 0..1 = 0.05}`" |
| two 50 m straights, 20 m radius, 8 m wide | the line, the world and the lead | `issue.md`, criterion 1 | "#923's oval (two 50 m straights joined by two half circles of 20 m radius, 8 m wide)" |
| 1,000 kg, drive 2,000 N, brake 4,000 N, grip 1, 120 Hz and 60 Hz | the world and the program | `issue.md`, criterion 1 | "#251's 1,000 kg fixture car (drive 2,000 N, brake 4,000 N, grip 1) at 120 Hz and logic at 60 Hz" |
| gravity 9.81 m/s² | the world | `issue.md`, criterion 1 | "√(0.8 × 9.81 × 20) = 12.53 m/s" |
| 25 s a lap at most, so six laps are 9,000 steps | the span played | `issue.md`, criterion 1 | "each laps inside #923's band for its level ([16.5, 20] s and [20, 25] s)" |
| `steer_max` 35° | the car, and `steer_full` | `docs/canvas-primitives.md`, Body `body@1`: vehicle | "`steer_max: deg = 35`" |
| a stick from −64 to 64; tags 0, 1 and 3; 16-byte entries | the program | `docs/canvas-primitives.md`, Control: actions, and held actions | "a stick's `{stick, x, y}`, each from −64 to 64" |
| the addresses inside `q`, `c`, `t` and `o` | the program | `packs/racelib-1.0.0/LAYOUT.md`, which the design names | "LAYOUT.md gives each byte" |

## Taken from the code, because neither the issue nor the design gives it

- **The alignment between the item's arrays is assumed.** `program.ts` holds each write array's place in the write region, and each read's place in the read region, as constants. They assume that each entry starts at the next multiple of 8 bytes after the one before it. The design (Logic `logic@1`, Region map) says only that offsets go in declaration order and are "computed at check". The 8 bytes come from `align8` in `crates/deep-logic/src/piece.rs`, which the region map in `crates/deep-logic/src/piece/checks.rs` applies after every entry. Among the writes it adds padding only after `legal` and after `nlegal`; every read's size is already a multiple of 8. The `play` reply gives no offsets, and `deep_query` is described as returning only the layout's digest, so the constants stay. If the alignment changes, `program.ts` is what must change. The fire region needs no such assumption: the design lays it out "end to end".
- **The contact frictions** in `races.ts`, 0.8 for the ground and 0.3 for the chassis, with their restitution and densities, are `MATERIALS` in `tests/acceptance/251/helpers.ts`, the world #251's suite puts its fixture car in. By the design, a wheel with no `tyre` holds up to `grip` × its load, and contact friction enters only through `tyre`. These wheels have none, so the frictions should act only where a chassis touches something.
- **The car's other measures** are #251's fixture car as the same file states it: a 2.5 m wheelbase, a 1.6 m track, 0.3 m wheels, 2 Hz springs and the chassis box.

## The planted program

`race_ignores_catch_up` is the pack's planted library, named by the design (Logic: library interfaces: race.lib@1, As built). `DEEP_DRIVE_PLANT` links it in `race.line`'s place, and the call stays the same. It never scales the rival's target speed by the lead, so the rival keeps gaining. The test requires its lead to pass 200 m by the end of lap 6, and every failure to come from the lead's band and name its lap. `twins.json` lists it.

## Choices the issue leaves open

- **Whose laps.** "Laps 3 to 6" are read as the rival's. The issue's gain of about 42 m a lap fits that: 225.7 m × (1 − 16.8 ÷ 20.7).
- **The start.** The issue gives no starting places. The rival starts 10 m ahead of the player on the same straight, both standing, so neither has to pass the other.
- **The player's row in `race.cars`.** The library needs the player among its cars, and a row needs a skill. It is 0.5, to match `grip_use`, and nothing the library writes for that car is fired.

## Not settled

- "About 42 m a lap" has no tolerance in the issue or the design, so no test asserts it.
- The [30, 90] m band is marked "(drafted)" in the issue. It is asserted as written.
- `twins.json` names a library that `DEEP_DRIVE_PLANT` selects, not a folder under `twins/`. `scripts/proof-runs.mjs` looks for a folder of that name and will report that it has no files.
- The suite has not been run or type-checked.
