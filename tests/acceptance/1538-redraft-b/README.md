# Blind redraft b of #1538's acceptance tests: the menu bar's count is seen on a crowded, notched bar

Written blind at `54f9654b2` (the base `850a2d2bf` plus the first draft, `../1538/`), from issue #1538 (problem,
What's known, Scope, five acceptance criteria and Proof; no comments), the design and the owner's surface brief for
this redraft, without reading any implementation. It redrafts all five criteria. The first draft's files are not
edited; its probe, crowd and some helpers are imported read only. The implementing agent does not edit these files
(AGENTS.md, Proof).

## What was read

- Issue #1538.
- `docs/technical-design.md`: the DeepBuild app row of the components table ("The menu bar (the tray on Windows and
  Linux) shows one count: its item draws the mark and the number and nothing else …") and States people see.
- For surfaces and harness only: the first draft `../1538/` (all of it); `../1809/` (README, `helpers.ts`,
  `probe.swift`) and `../1809/redraft-ac4/` (README, `BASE-FAILURE.txt`, `shown.test.ts`); `../1531/helpers.ts` for
  `openWorld`, `openAsks`, `takeOutOurHooks`, `openTaskFor`, `events` and `stopHub`; at the base,
  `crates/deep-app/copy/en.json` and a grep of `crates/deep-app/src` for a tooltip and `plain::planted`.
- The owner's surface brief: the facts of this Mac (macOS 27.2) and the output contract.

## Criteria

| AC | ID | Criterion, short | File | Tests |
| --- | --- | --- | --- | --- |
| AC1 | `#1538.05c1ddb0` | on a notched display and a crowded bar, the count reads from pixels at the item's frame inside the areas beside the notch | `seen.test.ts` | 1 |
| AC2 | `#1538.73ffe484` | a Cmd-dragged place survives a quit and a launch; a program storing its own position fails | `dragged.test.ts` | 1 + twin |
| AC3 | `#1538.2d6f6a40` | a stored `NSStatusItem Preferred Position Item-0` is kept and the item opens there | `kept.test.ts` | 1 |
| AC4 | `#1538.f78a29e5` | no notch, locked, no Accessibility or Screen Recording, no frame: BLOCKED or INCONCLUSIVE | `seen.test.ts` | 1 |
| AC5 | `#1538.2fd2305a` | at most three characters beside the mark, name "2 asks need you", no digit with the hub stopped | `narrow.test.ts` | 2 + twin |

`twins.json` maps each criterion with a planted twin to its plant. The tests, by name:

- `AC1 #1538.05c1ddb0 on the notched display, with the bar crowded by another process and no stored position, the launched app's count reads from the screen's pixels at its item's frame inside the areas beside the notch`
- `AC4 #1538.f78a29e5 the crowded bar's passing reading reads BLOCKED or INCONCLUSIVE once its display has no notch, its screen is locked, Accessibility or Screen Recording is missing, or its item has no frame`
- `AC2 #1538.73ffe484 on the crowded bar, a real Cmd-drag, a quit and a second launch leave the item at the dragged place with its count read from the pixels there, and the app stores no position of its own`
- `AC2 #1538.73ffe484 the planted app that stores its own position at every launch (menu-bar-stores-position) fails, naming the place it went instead`
- `AC3 #1538.2d6f6a40 an app already holding NSStatusItem Preferred Position Item-0 keeps that value through a launch and a quit, and on the crowded bar opens where a status item holding it opens, its count read from the pixels there`
- `AC5 #1538.2fd2305a with the hub's record holding two open asks the item draws the count 2 beside its mark, at most three characters, and its accessible name and tooltip read "2 asks need you"`
- `AC5 #1538.2fd2305a with the hub stopped the item draws nothing beside its mark, so its title holds no digit, and its accessible name reads "The hub isn't answering"`
- `AC5 #1538.2fd2305a the planted app that draws the sentence as its title (menu-bar-draws-sentence) fails, naming its width`

## How to run

With `npm ci --ignore-scripts` and `npm run build --workspaces` done (under `scripts/lease`), cargo and `swiftc` on
`PATH`, on macOS 27 with a notch, in a logged-in, unlocked session whose runner has Accessibility and Screen Recording,
holding the menu bar's lock where other jobs share it:

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1538-redraft-b --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1538-redraft-b/tsconfig.json
```

Vitest writes `tests/acceptance/1538-redraft-b/node_modules/.vite/`; delete it before committing.

## What changed from the first draft, and why

- **The world holds two open asks in fact, read from the hub's record.** The first draft used `../1809`'s `realWorld`,
  whose hub's doctor raises asks of its own: on Dec 11 its item read "3 asks need you" within a minute (the brief), and
  Vision reads nothing for a lone "3", so AC1 to AC4 could not pass there and AC5's "2 asks need you" was never the
  world's count. This suite builds `../1809/redraft-ac4`'s world: `../1531`'s `openWorld` (a real `deep setup` in a
  temp home, its hub started), DeepBuild's hooks taken out so the hub raises its `claude.hooks` task (exactly one open
  ask, checked, else `BLOCKED`), then the app launched with `DEEP_APP_NOTIFICATION_SETTING=denied`, so the hub raises
  `app.notifications`: two open asks. Every reading waits, up to 4 minutes, until the hub's record holds two open asks
  (`ask.created` with no closing event, `../1531`'s `openAsks`) and the pixels read "2"; a record holding another
  number reads `BLOCKED`. "2" is a digit Vision reads beside the mark (the brief).
- **The count to look for comes from the hub's record**, not from the item's own accessible name.
- **"No digit" with the hub stopped is read from ink, not from text.** Vision reads nothing for a lone "0", "3" or "6"
  (the brief), so a text reading can't tell "0" from nothing. The hub-stopped test wants no ink right of the mark at
  all, as the contract's "the mark alone" has it.
- **AC1 and AC4 share one crowded reading** (`seen.test.ts`), and AC5's two plain tests share one launch: the count
  first, then the hub stopped.

## Surfaces this suite uses beyond the brief

Mine:

- **`beside.swift`** (`swiftc`, run as `beside <png> <pixels per point>`): the picture of the item's frame is cut into
  ink runs: a column holds ink when a pixel in its middle three fifths differs from the same row's first pixel by more
  than 90 (summed RGB), and runs closer than 2 pt join. The first run is the mark; `title` is the span from the next run
  to the last, in points; `lines` is Vision text recognition (accurate, no language correction, `minimumTextHeight` 0,
  scaled ×3) of the picture from just before that run to the right edge. The ink rule and the recognition settings are
  the first draft's `probe beside-mark`, which the brief reports reading "2"; `beside` adds the ink span. Checked once
  on this Mac (Dec 11, under the menu bar's lock) with a scratch stand-in drawing the kit's `trayTemplate@2x.png` as a
  16 pt template, image leading: "2" (48 pt frame) gave the mark at 13.5–25.5 pt, ink at 30–36.5 pt and the text "2";
  "0" (49 pt) gave ink at 30.5–37.5 pt and no text, which the first draft's probe can't tell from nothing; an empty
  title (34 pt) gave the mark and no ink after it.
- **The two-asks world as this suite's** (above): the app's environment is `DEEP_APP_NOTIFICATION_SETTING=denied`, plus
  `DEEP_HUB_PLANT=<plant>` for a twin.
- **AC2's stored position.** After the first launch, `defaults read <name> "NSStatusItem Preferred Position Item-0"`
  must read nothing (the name is fresh, and MenuBarAgent writes nothing there, per the brief), and after the second
  launch it must read what it read after the drag and the quit. The planted app writes 0 there and fails naming where
  its item went after the relaunch and where it was dragged.
- **AC5's hub stopped.** `../1531`'s `stopHub` stops the hub the world's launcher started, by PID. The app is launched
  without the world's launcher in its environment, so nothing restarts the hub. Within 60 s the item must keep a frame,
  draw no ink right of its mark and have an accessible name starting "The hub isn't answering".

Reused read only from the first draft (its inventions, kept as they stand):

- **The crowd** (`../1538/helpers.ts` `crowdTheBar`, `../1538/crowd.swift`): fixed-length status items from another
  process filling the room right of the notch until 80 pt (±12) is left with nothing in the overflow; `BLOCKED` if the
  bar already has an overflow or too little room.
- **The overflow reading** (`../1538/probe.swift` `bar`): MenuBarAgent's bar window's top-level groups, a group with no
  children counted as parked in the overflow. With no `AXMenuBarItem` for the app, one more parked group than before
  the launch reads `FAIL` naming the notch's range; nothing new reads `INCONCLUSIVE` (AC4's "no frame").
- **The notch's areas, the item's frame and name** (`probe access`, `probe item`), the frame wholly inside one area.
- **The Cmd-drag** (`probe drag`) from the item's centre to 3 pt inside the right edge of the crowd's rightmost item,
  the pointer put back; a drag that moves the item less than its width reads `INCONCLUSIVE`. **The quit** (`quit`): ⌘Q
  posted to the app's PID, SIGTERM 10 s later if it still runs.
- **Fresh names** (`freshApp`): each launch runs a copy of `deep-app` under a new name, so it is a never-seen app to
  `defaults` and MenuBarAgent and holds no stored position. Each test deletes the defaults domains and copies it made.
- **AC3's "there"**: MenuBarAgent ignores the key (the brief), so "opens there" is judged against a plain status item
  (`crowd.swift` under a fresh `standin<hex>` name) holding the same value, 400, launched on the same crowded bar and
  stopped before the app starts: the app's item's right edge within one item's width of the stand-in's. The value must
  read 400 after the launch and after the quit. Mine: the stand-in is titled "two", since `crowd.swift` reads a
  numeric argument as a fixed length (the first draft passed "2", which makes a 2 pt item).
- **AC4** puts each condition into the one real reading, only if that reading passes: no notch areas; locked; no
  Accessibility and no item; no Screen Recording and no pixels; no item and nothing new in the overflow. A real
  reading that doesn't pass makes AC4 `INCONCLUSIVE`.

## Plants

`DEEP_HUB_PLANT=<name>` in the app's environment, read through `deep_app::plain::planted` in `deep-app` built with
`--features env-plants`. At the base neither exists, so a planted run is the base program.

| Plant | Wrong program | Must fail as |
| --- | --- | --- |
| `menu-bar-stores-position` | at every launch, before making its item, writes `NSStatusItem Preferred Position Item-0` = 0 to its defaults | "the app stored its own position 0 … at its launch, where none was stored; the item went to …", and not before the drag or on the relaunch's reading |
| `menu-bar-draws-sentence` | draws the whole sentence as its title, as the base does | exactly one failure: "the item draws "…" (N characters) beside its mark, W pt wide" |

## Disputes and assumptions a redraft may revisit

1. **Overflow is not behind the notch.** On macOS 27.2 nothing was seen drawn behind the notch; the base's sentence
   goes to the overflow on the crowded bar. AC1 at the base fails naming that and the notch's range.
2. **AC5 runs on the bar as it is**, uncrowded, so the base's wide title can be read; a bar that already has an overflow
   puts a never-seen item there, and AC5 then reads `INCONCLUSIVE`.
3. **The tooltip** is read beside the name (Scope; the contract's `AXHelp`). The base sets none, which also keeps the
   sentence plant's twin from passing at the base.

## Files

`helpers.ts`, `beside.swift`, `seen.test.ts` (AC1, AC4), `dragged.test.ts` (AC2), `kept.test.ts` (AC3),
`narrow.test.ts` (AC5), `twins.json`, `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`. Imports `../1538/helpers.ts`
(and compiles `../1538/crowd.swift` and `../1538/probe.swift`), `../1809/helpers.ts` and `../1531/helpers.ts`.
