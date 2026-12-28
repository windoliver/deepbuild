# Blind redraft a of #1538's acceptance tests: the count is seen on a crowded, notched bar

Written blind at `54f9654b2` (base `850a2d2bf` plus the first draft, `../1538/`), from issue #1538 (no comments), the
design, the first draft and the owner's surface brief for this redraft (facts of this Mac on macOS 27.2 and the output
contract), without reading any implementation. It covers all five criteria. The first draft's files are imported read
only and never edited; the implementing agent does not edit these files (AGENTS.md, Proof).

## What was read

- Issue #1538.
- `docs/technical-design.md`: the DeepBuild app row of the components table ("The menu bar (the tray on Windows and
  Linux) shows one count: its item draws the mark and the number and nothing else …"); States people see.
- For surfaces and harness only: the first draft `../1538/` (README, `helpers.ts`, `probe.swift`, `crowd.swift`, the
  tests, `BASE-FAILURE.txt`); `../1809/` (`helpers.ts`) and `../1809/redraft-ac4/` (README, `BASE-FAILURE.txt`,
  `shown.test.ts`); `../1531/helpers.ts` for `openWorld`, `takeOutOurHooks`, `openTaskFor`, `events`, `openAsks` and
  `stopHub`; `brand/png/trayTemplate@2x.png` (the kit's mark, 16 pt).

## Why a redraft, against the brief's facts

1. **The count in the first draft's world drifts.** `../1809/helpers.ts` `realWorld` read "3 asks need you" within a
   minute (the hub's doctor raises `unblock` asks of its own), and Vision misses a lone "3", "0" or "6". So a
   right program fails the first draft's AC1 to AC3 on the pixels, and its AC5 on the name. This redraft's world holds
   exactly two open asks in the hub's record, checked there, so the count is 2, which Vision reads.
2. **"No digit" can't rest on Vision.** A lone "0" drawn with the hub stopped reads as nothing to Vision, so the first
   draft's hub-stopped test passes a program that draws 0. This redraft judges that state by ink: nothing drawn beside
   the mark.
3. **A locked screen** is waited out before each test (up to 10 minutes), then `BLOCKED`.

## Criteria

| AC | ID | Criterion, short | File | Tests |
| --- | --- | --- | --- | --- |
| AC1 | `#1538.05c1ddb0` | notched display, crowded bar, no stored position: the title reads from pixels inside the areas beside the notch, at the item's frame | `seen.test.ts` | 1 |
| AC2 | `#1538.73ffe484` | a real Cmd-drag, a quit and a launch leave the item at the dragged place, read from pixels; a program storing its own position fails | `dragged.test.ts` | 1 + twin |
| AC3 | `#1538.2d6f6a40` | a stored `NSStatusItem Preferred Position Item-0` is kept and the item opens there | `kept.test.ts` | 1 |
| AC4 | `#1538.f78a29e5` | no notch, locked, no Accessibility or Screen Recording, no frame: BLOCKED or INCONCLUSIVE, never PASS | `unseen.test.ts` | 1 |
| AC5 | `#1538.2fd2305a` | at most three characters beside the mark, name "2 asks need you"; hub stopped, no digit; the sentence plant fails naming its width | `narrow.test.ts` | 2 + twin |

The tests, by name:

- `AC1 #1538.05c1ddb0 on the notched display, with the bar crowded by another process and no stored position, the launched app's count reads from the screen's pixels at its item's frame inside the areas beside the notch`
- `AC2 #1538.73ffe484 on the crowded bar, a real Cmd-drag, a quit and a second launch leave the item at the dragged place with its count read from the pixels there`
- `AC2 #1538.73ffe484 the planted app that stores its own position at launch (menu-bar-stores-position) fails, naming the place it went instead`
- `AC3 #1538.2d6f6a40 an app already holding NSStatusItem Preferred Position Item-0 keeps that value through a launch and a quit and opens where a status item holding it opens, its count read from the pixels there`
- `AC4 #1538.f78a29e5 a passing reading of the real app reads BLOCKED or INCONCLUSIVE with no notch, a locked screen, no Accessibility, no Screen Recording, or a status item with no frame`
- `AC5 #1538.2fd2305a with two asks open the item draws the count 2 beside its mark, at most three characters, and its accessible name and tooltip read "2 asks need you"`
- `AC5 #1538.2fd2305a with the hub stopped the item draws nothing beside its mark, so no digit, and its accessible name reads "The hub isn't answering"`
- `AC5 #1538.2fd2305a the planted app that draws the sentence as its title (menu-bar-draws-sentence) fails, naming its width`

`twins.json` maps each criterion with a planted twin to its plant.

## How to run

With the workspaces built (`npm ci --ignore-scripts; npm run build --workspaces`), cargo and `swiftc` on `PATH`, on
macOS 27 with a notch, in a logged-in, unlocked session whose runner has Accessibility and Screen Recording, holding
the menu bar alone:

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1538-redraft-a --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1538-redraft-a/tsconfig.json
```

Vitest writes `tests/acceptance/1538-redraft-a/node_modules/.vite/`; delete it before committing.

## Surfaces beyond the brief

Mine, in this redraft:

- **The two-ask world.** `../1531/helpers.ts` `openWorld` (a real `deep setup` in a temp home, a real hub), its
  `takeOutOurHooks` and the hub's `claude.hooks` task: one open ask, checked on the record. The real `deep-app` then
  starts with `DEEP_APP_NOTIFICATION_SETTING=denied` and the hub raises `app.notifications`: two. Before any reading
  the test waits up to 4 minutes for the record (`events.read`, open = `ask.created` with no closing event) to hold
  exactly two, else `BLOCKED`. This is `../1809/redraft-ac4`'s recipe.
- **`probe beside`** (`probe.swift`). On `screencapture -x -R` of the item's accessibility frame: a column holds ink
  when a pixel in its middle three fifths differs from its row's first pixel by more than 60 (summed RGB); ink splits
  into runs at 2 pt of blank. Vision (accurate, no language correction, `minimumTextHeight` 0, ×3) reads the picture
  from the second run on. The first run is the mark.
- **Nothing beside the mark** (hub stopped): no run ends more than 20 pt right of the first inked column (the kit's
  mark is a 16 pt image with 12 pt of ink). A failure names the ink's span, the frame's width and what Vision read
  there. Checked on this Mac, Dec 11, with a stand-in status item drawing the kit's mark as a 16 pt template, image
  leading, on the bar with room: no title gave one run (11.5–23.5 pt, 34 pt frame), also dimmed; "0", "3" and "6" each
  gave a second run at 30.5–37.5 pt (49 pt frame), also "0" dimmed, while Vision read nothing for "0" and "3" and "9"
  for "6"; "2" read "2" (48 pt), "99+" read "99+" (65 pt), and the sentence read "2 asks need you" (138 pt).
- **The unlock wait**: the session's lock flag polled every 15 s for up to 10 minutes.
- **AC4's frameless item, read for real**: the item probe on the test's own process, which has no status item, with
  the overflow unchanged.
- **AC5 runs on the bar as it is**, uncrowded, `BLOCKED` when the bar already has an overflow (a never-seen item lands
  there whatever it draws). The tooltip (`AXHelp`) is read beside the name (the contract), and the hub-stopped name
  must start "The hub isn't answering" and neither the name nor the tooltip may say "No hub".

The first draft's, imported from `../1538/helpers.ts` (its README describes each): the crowd (`crowd.swift`, 80 pt of
room right of the notch with nothing in the overflow, `BLOCKED` otherwise); the overflow reading (no frame and one more
parked group is `FAIL` naming the notch's range; no frame and nothing new is `INCONCLUSIVE`); `seenVerdict`, AC1's
judge (frame wholly inside `auxiliaryTopLeftArea` or `auxiliaryTopRightArea`, the pixels' numbers holding the count the
name holds); `readingOf`; its probe's `access`, `item`, `bar`, `drag` and `key`; ⌘Q then SIGTERM as the quit; every
launch a copy of `deep-app` under a fresh name with no stored position; the defaults reads and the domain clean-up.
AC2's drag target (3 pt inside the right edge of the crowd's rightmost item) and AC3's "there" (where a plain status
item under a fresh name, holding the same value 400, opens on the same crowded bar) follow the first draft's choices,
in this redraft's own code.

## Plants

`DEEP_HUB_PLANT=<name>` in the app's environment, read through `deep_app::plain::planted` in `deep-app` built with
`--features env-plants`. At the base neither exists, so a planted run is the base program.

| Plant | Wrong program | Must fail as |
| --- | --- | --- |
| `menu-bar-stores-position` | at every launch, before making its item, writes `NSStatusItem Preferred Position Item-0` = 0 | "the app stored its own position 0 … the item went to …", with the drag and the return otherwise passing |
| `menu-bar-draws-sentence` | draws the whole sentence as its title | exactly "the item draws "…" (N characters) beside its mark, W pt wide" |

## Disputes and assumptions a redraft may revisit

1. **MenuBarAgent ignores the key.** On this Mac a stored `Item-0` moves nothing, so AC2's twin fails on the value in
   the app's defaults, not on a place, and AC3's "there" is where the OS opens a status item holding the same value.
2. **The count read is 2.** A world whose count Vision can't read (0, 3, 6) would fail AC1 to AC3; the record check
   keeps the world at two.
3. **The drag on the crowded bar** must move the item at least one item's width, else `INCONCLUSIVE`.

## Files

`helpers.ts`, `probe.swift`, `seen.test.ts` (AC1), `dragged.test.ts` (AC2), `kept.test.ts` (AC3), `unseen.test.ts`
(AC4), `narrow.test.ts` (AC5), `twins.json`, `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`. Imports
`../1538/helpers.ts`, `../1809/helpers.ts` and `../1531/helpers.ts`.
