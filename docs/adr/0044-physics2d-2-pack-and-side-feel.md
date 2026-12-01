# 0044: physics2d.lib@2's pack, the side form's gate and side.feel's probes

Status: accepted (#939). The design states the side form under Play interface `game.play@1`, `side.feel` under Check input: playtest and the interface under Logic: library interfaces (`docs/canvas-primitives.md`, As built #939); the decisions below are the ones written nowhere else.

## The interface and its pack

- **The additions are physics2d.lib@2's, in a pack of their own.** `packs/physics2d-2.0.0`, `scripts/physics2d-pack.mjs`, `INTERFACE`. #939 has them join physics2d.lib@1 while #416 hasn't shipped and take physics2d.lib@2 after. #416 has shipped, and its suite holds physics2d.lib@1 to its five exports, to a library of those five passing every fixture, and to its digest. So `packs/interfaces-1.0.0` is unchanged, as `packs/circuit-1.0.0` was for circuit@2 (#3604), and physics2d.lib@2 holds physics2d.lib@1's five exports and its slide and fall cases beside the new ones.
- **The pack ships no library that passes.** `scripts/physics2d-pack.mjs`, `library`. Its three planted libraries are one text with one fault each: friction by the average, a one-way shape that also blocks from below, gravity left off after a ladder. Each exports all eight functions, since a library that lacks one is refused for the export and never reaches a fixture.
- **A fixture's expected values come from the script's own model of the step order.** `scripts/physics2d-pack.mjs`, `World`. It is the rule in plain arithmetic, in the order the library's text does it, and the script stops when the model's peak, landing step, ladder exit or speeds aren't the issue's.
- **A launch is a flag on the body.** `library`, offset 56. `body` sets it for a vertical speed above 0 and a jump sets it; the next `step` moves the body by that speed, takes no gravity and clears it. Every other step takes gravity first, as physics2d.lib@1's cases need.
- **The world's bytes.** `library`, `$at`, `$shape`, `$rung`. Gravity, the ground's friction, the substeps and three counts in 32 bytes; 64 bodies of 88 bytes (seven f64, then launch, the shape stood on, the ladder held, steps since grounded, spent, kept press, floats); 16 one-way shapes and 16 ladders of four f64: 6,688 of the interface's 8,192 bytes.
- **A window's steps are floor(seconds × rate + 0.5).** `steps`. WebAssembly's nearest rounds a half to even, and the rule rounds it up.
- **The landing's four steps are left out of the one-way fixture.** `oneWayFixture`. The issue takes the landing within 2 steps, so steps 123 to 126 carry no expected value and step 127 does.

## The level's layout

- **The validator answers the lowest bad byte.** `validator`. It reads a row's fields in byte order and tests each number for a finite value before the order that reads it, so x1 not finite and x1 at x0 both answer the row's byte 16.
- **A level holds at most 4,096 rows.** `ROWS`. `max_bytes` is 8 + 40 × 4,096, far under a pack layout's 64 MiB and the validator's 4 MiB of memory.
- **`first_party` lists a pack's `layouts`.** `crates/deep-logic/src/first_party.rs`, `packs`. Only a pack that declares some carries the member, so every other pack's entry is as it was.

## The side form

- **A level that isn't the publisher's is refused as `bad_input`.** `crates/deep-logic/src/grid_bot.rs`, `side_names`. `play.missing` names an array a piece doesn't publish; here both sides are there and differ, and the refusal names both asset IDs and the logic item.
- **The publisher is the item that writes `units.pos`.** `side_names`. Its `assets` hold the level; an interface that names no level is refused the same way.
- **The form's defaults are written into the locked interface.** `packages/checks/playtest/iface.ts`, `lockedSide`. A check then reads one `feel`, and the host compares a run's interface with the input's as it stands.
- **Other forms' bots are refused by their key.** `packages/checks/playtest/bots.ts`, `OTHER_FORMS`. The walker and the kiter aren't built (#273, #826); a side interface refuses them by name with the grid's three.
- **A game project's build is `build` in place of `piece`.** `packages/checks/playtest/run.ts`. No build is launched: the side form is refused before anything plays.

## side.feel

- **A probe is a policy bot, one play from the piece's start.** `packages/checks/playtest/feel.ts`, `probe`. Its keys hold a stick's value as the track spells one and the interface's `jump` action by name, so every entry has the writer `bot` and its time is the step ÷ the rate.
- **The rate is read from a play of one step.** `runFeel`. A play answers its step's length in flicks.
- **A press before step 2 isn't probed.** `runFeel`, `jobs`. The stick's entry is stamped at step 1.
- **One failure a measure.** `runFeel`. A count more than a step off is said first; a second jump is said only for a window whose count holds.
- **The host lets a side.feel run play its probes, and holds its pass to them.** `packages/extension-host/src/plays.ts`, `feelProbe`, `unprobed`. A probe is a policy of keys alone on the controls the input's interface gives `move` and `jump`. A pass must count every probe the host saw read values and carry each one's track as evidence; the input's own bots' runs aren't asked of it.

## The pictures

- **A play that carries a side interface is drawn as a side view.** `crates/deep-replica/src/drive/play.rs`, `SideView`. The frame holds the level's rows by class (solid, one-way, ladder with its rungs, hazard hatched), each region's outline and each unit's box at its `units.pos`, scaled to fit with 1.5 m of headroom; a play with no side interface, or one whose level can't be read, keeps the bands of bytes (#184). The two interface fixtures carry no interface, so their frames are bands.

- **A play's recording is its kept frames at 2 a second.** `crates/deep-replica/src/drive/play.rs`, `recording`, `RECORDING_FPS`. The frames a play keeps are a few steps of a run, so each is shown for half a second. A play that keeps no frame and asks for a recording is refused.
