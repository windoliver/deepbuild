# Blind redraft of #1809's AC4: the pictures are of notifications off and two asks open, in fact

Written blind, at base commit `2787cb642`, from issue #1809, the design, the base and the dispute on the first draft's
`../shown.test.ts`, without reading any implementation. It replaces AC4's test only; `../count.test.ts`,
`../doors.test.ts` and `../closed.test.ts` stand. The first draft's files are not edited.

## The dispute

Against an implementation, the first draft's AC4 failed with "light: the status item's title reads "5 asks need you",
which doesn't hold the count 2" and "dark: … "6 asks need you" …", while AC1, AC2 and AC3 passed. The first draft seeded two
asks into a home with no setup and pictured the item minutes later. By then the hub had raised asks of its own. The base
does this on its own: `packages/hub/src/core.ts` runs the doctor every 60 s
(`every('doctor', 60_000, …)`). `packages/hub/src/doctor-tasks.ts` raises an `unblock` ask, `data.proves` `doctor
<item>`, for each failing item it has words for: `claude.hooks` and `claude.mcp` (no setup in that home), `hub.program`,
and `app.notifications` once the app reports notifications denied, the last only while another ask is open (`stops`).
Those asks count, so the item rightly read 5 and 6. `BASE-FAILURE.txt` records the base's `ask.created` events over time
in the first draft's world.

## What changed

- **The world holds two open asks in fact.** `#1531`'s `openWorld` (imported, not edited) runs a real `deep setup` in a
  temp home, with its login service stand-in starting a real hub, so the doctor's setup items pass. Its
  `takeOutOurHooks` takes DeepBuild's hook entries out of Claude Code's settings there, and the hub raises the
  `claude.hooks` task: one open ask, checked on the record. The real app then starts with notifications denied
  (`DEEP_APP_NOTIFICATION_SETTING=denied`), reports it, and the hub raises the `app.notifications` task. That makes two
  open asks, and nothing else in that world fails. This is the world the issue's Scope describes: "With notifications
  off the item still shows the count, and the notice is in the window (#1531)". The notice is an ask, and it counts.
- **The count is read against the record.** Before each picture of the item, the test waits, up to 4 minutes, until
  the hub's record holds exactly two open asks (`ask.created` with no closing event, as #1531's `openAsks` reads it) and
  the title holds that count. Before the window's picture it reads the record again. A failure names the record's open
  asks, or the title.
- **The item's picture holds only the app's own item.** It is the screen region at the item's own accessibility frame,
  with no margin, so no other app's item falls in it.
- **Kept as the first draft had it.** Light then dark (`DEEP_APP_APPEARANCE`), on one world and one built app. The
  window is closed with ⌘W and reopened by a click on the count: the screen reader's press on the item
  (`../helpers.ts` `doorFailure`), checked to be on the first open ask, the older of the two. The window is pictured
  by its window ID. `run.json` holds the app binary's SHA-256. The taste call is recorded in this folder's `TASTE.json`;
  without one on exactly this run's files the test reads `INCONCLUSIVE`, never passes. No criterion reads a picture.

## How to run

As `../README.md`, with this folder as the root:

```sh
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1809/redraft-ac4 --testTimeout=2400000
node node_modules/typescript/bin/tsc -p tests/acceptance/1809/redraft-ac4/tsconfig.json
```

The pictures go to `<screens>/redraft-ac4/`, where `<screens>` is `$DA1809_SCREENS`, else `$TMPDIR/dd1809-screens-<uid>`
(`../helpers.ts` `SCREENS`). No cleanup removes them. A run of `--root tests/acceptance/1809` also finds this file, so run
the first draft's files by name there when only they are wanted.

## Disputes and assumptions a redraft may revisit

1. **Which two asks.** Two asks the hub raised, `claude.hooks` and `app.notifications`, stand for "two asks open". An
   agent's ask is not used, because with notifications denied and any ask open the hub always adds the notifications
   ask, so no world with an agent's two asks and notifications off stays at two.
2. **The menu bar's look** follows the system's appearance, not the app's forced one, so the item's two pictures differ
   only if the system's does.
3. **The status item on this Mac.** As `../README.md`, Disputes 5: if no assistive client finds the item, the test fails
   naming it, never passes.

## Files

`shown.test.ts` (AC4, `#1809.dda23169`), `TASTE.json`, `tsconfig.json`, `lane.json`, `BASE-FAILURE.txt`. Imports
`../helpers.ts` and `../../1531/helpers.ts`.
