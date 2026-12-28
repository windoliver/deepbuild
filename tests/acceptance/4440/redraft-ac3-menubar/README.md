# Blind redraft of #4440's AC3: the menu bar's count is judged against the hub's record

Written blind at base commit `d80cb4477` plus the first draft's commit (`e81aece20`) and the AC4 redraft (`2107bd687`),
from issue #4440, the design (`node scripts/design-section.mjs --issue 4440`), the first draft's `../README.md` and
`../menubar.test.ts`, and the dispute below. No implementation was read. It replaces `../menubar.test.ts` only; the
first draft's other files stand and none of them is edited.

## The dispute

The first draft seeded two asks and required the status item's title to hold exactly `2`. Run on this Mac, the title
read "5 asks need you", and rightly: in a temp home the hub's doctor raises asks of its own over a few minutes (#1531:
`claude.hooks`, `claude.mcp`, `codex.hooks`, `app.notifications`), each an open ask in the record, so a world seeded with
two asks drifts upward. #1809's `redraft-ac4/shown.test.ts` met the same drift by reading the record's open asks at the
moment of the read.

## What changed

- **The world.** #1531's `openWorld` (imported) runs a real `deep setup` in a temp home whose login service stand-in
  starts a real hub; `takeOutOurHooks` takes DeepBuild's hooks out there, and the test waits for the hub's
  `claude.hooks` task, one open ask. The real app then starts with notifications denied
  (`DEEP_APP_NOTIFICATION_SETTING=denied`, the debug build's stand-in for the OS setting), and the hub adds the
  `app.notifications` task. Both tests share this world.
- **The count is the record's.** The test reads the record's open asks (`ask.created` with no closing event, #1531's
  `openAsks`) just before and just after reading the status item's title through the accessibility tree. With two or
  more open both times, the title's numbers must be exactly one of those two counts. It waits up to 4 minutes for that.
- **The click.** ⌘W closes the window, the item is pressed (`AXPress`, #1809's door), and the window must come back
  within 20 s on `ask/<ULID>` of the record's first open ask at the press.
- **No status item is BLOCKED.** macOS on this Mac sometimes hides a renamed binary's status item for a while. A run in
  which no assistive client finds the item, or the press finds none, fails `BLOCKED: …`, never FAIL and never PASS.

## The tests (`menubar.test.ts`, AC3 `#4440.c24edb5d`)

| Test | App | Judge |
| --- | --- | --- |
| `with notifications denied and at least two asks open, the status item's title holds the number of asks the hub's record holds open, and pressing it with the window closed opens the window on the first open ask` | plain | count against the record, then the click |
| twin: `wrong program: a menu bar whose notifications notice takes the count's place (count-gives-way-to-notice) fails the count judge` | `env-plants`, `DEEP_HUB_PLANT=count-gives-way-to-notice` (#1809's plant) | the count judge refuses its title |

AC3 holds at the base: #1809 (merged) kept the count with notifications off and made the press open the window. These
tests guard the criterion rather than fail first.

## How to run

As `../README.md`, with this folder as the root:

```sh
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run \
  --root tests/acceptance/4440/redraft-ac3-menubar --testTimeout=1800000
node node_modules/typescript/bin/tsc -p tests/acceptance/4440/redraft-ac3-menubar/tsconfig.json
```

#1531's world runs `deep setup`, which takes deep-hook from the checkout's own `target/debug/` whatever
`CARGO_TARGET_DIR` says, so with another target folder copy `deep-hook` there first. A run of
`--root tests/acceptance/4440` also finds this file, so name the first draft's files there when only they are
wanted. `BASE-RUN.txt` records the run at the base.
