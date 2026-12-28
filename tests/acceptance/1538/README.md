# Acceptance tests for #1538: the menu bar's count is seen on a crowded, notched bar

Written first and blind, at base commit `850a2d2bf` (Merge pull request #5343), from issue #1538 (its problem, What's
known, Scope, five acceptance criteria and Proof; it has no comments), the design and the base, before any
implementation. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job (design: Dogfooding).

## What was read

- Issue #1538.
- `docs/technical-design.md`: the DeepBuild app row of the components table ("The menu bar (the tray on Windows and
  Linux) shows one count: its item draws the mark and the number and nothing else …"); States people see.
- At the base, for surfaces only: `crates/deep-app/src/main.rs` (`mod menu_bar`), `lib.rs` (`menu_bar_line`),
  `empties.rs`, `copy/en.json`; the suites `1809` (README, `helpers.ts`, `probe.swift`; `helpers.ts` imported read
  only), `1462` and `1172` (how they picture the menu bar), and `26` (through `1809`).
- The owner's surface brief for this job: the facts of this Mac on macOS 27.2 and the output contract.

## Criteria

| AC | ID | Criterion, short | File | Tests |
| --- | --- | --- | --- | --- |
| AC1 | `#1538.05c1ddb0` | on a notched display and a crowded bar, the count reads from pixels inside the areas beside the notch | `seen.test.ts` | 1 |
| AC2 | `#1538.73ffe484` | a Cmd-dragged place survives ⌘Q and a launch; a program storing its own position fails | `dragged.test.ts` | 1 + twin |
| AC3 | `#1538.2d6f6a40` | a stored `NSStatusItem Preferred Position Item-0` is kept and the item opens there | `kept.test.ts` | 1 |
| AC4 | `#1538.f78a29e5` | no notch, locked, no Accessibility or Screen Recording, no frame: BLOCKED or INCONCLUSIVE | `unseen.test.ts` | 1 |
| AC5 | `#1538.2fd2305a` | at most three characters beside the mark, name "2 asks need you", no digit with the hub stopped | `narrow.test.ts` | 2 + twin |

`twins.json` maps each criterion with a planted twin to its plant. The tests, by name:

- `AC1 #1538.05c1ddb0 on the notched display, with the bar crowded by another process and no stored position, the launched app's count reads from the screen's pixels at its item's frame inside the areas beside the notch`
- `AC2 #1538.73ffe484 on the crowded bar, a real Cmd-drag, ⌘Q and a second launch leave the item at the dragged place with its count read from the pixels there, and its stored position as the drag left it`
- `AC2 #1538.73ffe484 the planted app that stores its own position at every launch (menu-bar-stores-position) fails, naming the place it went instead`
- `AC3 #1538.2d6f6a40 an app already holding NSStatusItem Preferred Position Item-0 keeps that value through a launch and a quit, and on the crowded bar opens where a status item holding it opens, its count read from the pixels there`
- `AC4 #1538.f78a29e5 a reading of the real app that passes reads BLOCKED or INCONCLUSIVE once its display has no notch, its screen is locked, Accessibility or Screen Recording is missing, or its item has no frame`
- `AC5 #1538.2fd2305a with two asks open the item draws the count 2 beside its mark, at most three characters, and its accessible name and tooltip read "2 asks need you"`
- `AC5 #1538.2fd2305a with the hub stopped the item draws no digit beside its mark and its accessible name reads "The hub isn't answering"`
- `AC5 #1538.2fd2305a the planted app that draws the sentence as its title (menu-bar-draws-sentence) fails, naming its width`

## How to run

With the workspaces built (`npm ci --ignore-scripts; npm run build --workspaces`), cargo and `swiftc` on `PATH`, on
macOS 27 with a notch, in a logged-in, unlocked session whose runner has Accessibility and Screen Recording:

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1538 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1538/tsconfig.json
```

Vitest writes `tests/acceptance/1538/node_modules/.vite/`; delete it before committing.

## The world

Each test starts the real `deep-app` on a real hub in a temp home with two asks seeded and setup finished
(`../1809/helpers.ts` `realWorld`), notifications allowed, reads it from outside its process, and stops only what it
started, by PID. `deep-app` is built plain and with `--features env-plants` (`../1809/helpers.ts` `appBinary`), and
every launch copies it under a fresh name, `deepapp<8 hex>`, so it is a never-seen app to `defaults` and to
MenuBarAgent and holds no stored position. The world and the binary are made before the crowd starts, so the crowd
sits on the person's bar only while the app is read. Each test deletes the defaults domains it made, and only those,
and the binary copies.

## Surfaces this suite invented beyond the brief (mine)

- **The crowd** (`crowd.swift`, compiled with `swiftc`, run as `crowd1538`, stopped by PID). Before it starts, the
  suite reads MenuBarAgent's bar: every top-level group of its bar window, a group with children being an item on the
  bar and one without an item parked in the overflow. The crowd then makes fixed-length status items that fill the room
  right of the notch until 80 pt (±12) is left, with nothing in the overflow; each item takes its length and 16 pt
  more. 80 pt holds the mark and three characters and not the sentence: on this Mac a stand-in with a mark and "2"
  was 47.5 pt wide and landed on the bar, and one that widened to "2 asks need you" went to the overflow. If the bar already has items in its overflow, or too
  little room to crowd, the test is `BLOCKED`.
- **The overflow reading.** With no `AXMenuBarItem` for the app, one more parked group in MenuBarAgent's bar than
  before the launch reads as the item put in the overflow: `FAIL`, naming the notch's range. No frame and nothing new
  in the overflow reads `INCONCLUSIVE`.
- **The title from pixels** (`probe beside-mark`). `screencapture -x -R` of the item's accessibility frame. A column
  holds ink when a pixel in its middle three fifths differs from the same row's first pixel by more than 90 (summed
  RGB). The first run of ink, until a 2 pt gap, is the mark; Vision text recognition (accurate, no language
  correction, scaled ×3) reads the picture from the next ink to the right edge. Checked on this Mac with a stand-in
  drawing the kit's `trayTemplate@2x.png` as a 16 pt template: it read "2", "99+", "2 asks need you" and nothing for
  an empty title, at frames 48, 65, 138 and 34 pt wide. "Reads the count" means the numbers the pixels give include
  the one the item's accessible name holds.
- **The notch's areas** are `NSScreen.auxiliaryTopLeftArea` and `auxiliaryTopRightArea` of the display at the origin,
  turned to top-left coordinates. The item's frame must lie wholly inside one of them.
- **The Cmd-drag** (`probe drag`): Command held as a key event, a mouse down, 30 drag steps and a mouse up, all
  carrying Command, posted to the HID event tap, from the item's centre to 3 pt inside the right edge of the crowd's
  rightmost item; then the pointer goes back where it was. A drag that leaves the item within one item's width of
  where it was reads `INCONCLUSIVE`. Checked once on this Mac with a stand-in on the crowded bar: the drag moved it
  from x 930 to x 1125, and after SIGTERM and a relaunch under the same name it came back at x 1125.
  "Quitting" is ⌘Q posted to the app's PID, SIGTERM if it is still running 10 s later.
- **AC2's stored position.** `defaults read <name> "NSStatusItem Preferred Position Item-0"` must read nothing after
  the first launch (the name is fresh, so only the app could have stored one), and after the second launch must read
  what it read after the drag and the quit (both absent counts as the same). This is how `menu-bar-stores-position`
  fails on a macOS whose MenuBarAgent ignores the key.
- **AC3's "there".** MenuBarAgent ignores the key on this Mac (the brief), so "opens there" is judged against a plain
  status item (the crowd program under a fresh name `standin<8 hex>`, one item titled "2") that holds the same value,
  400, under its own name, launched on the same crowded bar and stopped before the app starts: the app's item's right
  edge within one item's width of the stand-in's. The value must read 400 after the launch and after the quit.
- **AC4** takes one real reading of the app on the crowded bar and, only if it reads `PASS`, puts each condition into
  it (no notch areas; locked; no Accessibility and no item; no Screen Recording and no pixels; no item and nothing new
  in the overflow). Each must read `BLOCKED` or `INCONCLUSIVE`. A real reading that doesn't pass makes the test
  `INCONCLUSIVE`, since a condition's `BLOCKED` can't then be told from the reading's own failure.
- **AC5** runs on the bar as it is, uncrowded. The tooltip (`AXHelp`) is read beside the name, from Scope ("stays as
  its accessible name and tooltip"). The hub-stopped test also wants the name to start "The hub isn't answering"
  (Scope: "One phrase … is in the name"), and the item to keep a frame.

## Plants

`DEEP_HUB_PLANT=<name>` in the app's environment, read through `deep_app::plain::planted` in `deep-app` built with
`--features env-plants`. The implementer adds each name; at the base neither exists, so a planted run is the base
program.

| Plant | Wrong program | Must fail as |
| --- | --- | --- |
| `menu-bar-stores-position` | at every launch, before making its item, writes `NSStatusItem Preferred Position Item-0` = 0 to its defaults | "the app stored its own position 0 … the item went to …" |
| `menu-bar-draws-sentence` | draws the whole sentence as its title, as the base does | exactly "the item draws "…" (N characters) beside its mark, W pt wide" |

## Disputes and assumptions a redraft may revisit

1. **The crowd's room.** "Crowded" is read as 80 pt left right of the notch with nothing in the overflow. A
   never-seen item on a bar that already has an overflow lands in the overflow whatever its width (seen with 14
   crowd items), so no program could pass there.
2. **The overflow is not behind the notch.** On macOS 27.2 nothing was seen drawn behind the notch; the base's item
   goes to the overflow. AC1 at the base fails naming that and the notch's range, not a frame over the notch.
3. **One read of the pixels.** A single digit is small for Vision; the crop is scaled ×3. A program that draws the
   count where Vision can't read it fails.
4. **Two asks.** The hub's doctor may raise asks of its own over minutes (`../1809/redraft-ac4/README.md`); AC1 to AC3
   look for the count the item's name holds, and AC5 reads right after the launch.

## Files

`helpers.ts`, `probe.swift`, `crowd.swift`, `seen.test.ts` (AC1), `dragged.test.ts` (AC2), `kept.test.ts` (AC3),
`unseen.test.ts` (AC4), `narrow.test.ts` (AC5), `twins.json`, `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
