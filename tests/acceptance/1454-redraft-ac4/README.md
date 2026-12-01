# #1454 AC4, blind redraft: a session's canvas in the real app's window

Criterion `#1454.913e347e`: "A session's canvas drawn by `deep_show` appears in the real app's window".

## What the test checks

`canvas.test.ts`, one test:

1. A real hub (`deep hub run`) starts in a temporary home with no world file, so a document lands on the app's one canvas panel, as it does for a person.
2. A live stand-in Claude Code session (#806's `Stand`: hooks from its own children, its own `deep mcp`) starts in a fresh worktree.
3. The real `deep-app`, a plain debug build, starts with no flag and `HOME` set to that home, so it reaches that hub as a person's app does.
4. `deep open session/<id>` opens that session's page in the running app, through the app's own socket, and must answer `opened …`.
5. One reading of the window before the draw: its pixels hold neither the figure's title nor its caption.
6. The session calls `deep_show` through its `deep mcp` with a figure: a backdrop, three bars, the title `QUAY 4217` and the caption `TIDE NORTH`. The reply must say `presented`.
7. Readings of the window until its pixels hold both the title and the caption, for up to 60 s. The pixels come from `screencapture -l` of the app's own window and are read with Vision. The record and the reply are never what it judges.

## Covered, locked or unreadable windows

Before and after every capture, the window is brought forward and checked against the window server. If it is off screen, or another app's window overlaps it, the reading is retried. If no uncovered reading can be made in time, the test fails `BLOCKED`, naming what covers it. A locked screen, a session that isn't on the console, or no Accessibility or Screen Recording permission also fail `BLOCKED`, by name. None of these passes. Off macOS the test fails `BLOCKED`.

## How it runs

```
npm run build --workspaces
npx vitest run --root tests/acceptance/1454-redraft-ac4
```

It runs with vitest on macOS against the real window, on an unlocked screen nobody is using, with Accessibility and Screen Recording granted to the terminal. `window.ts` builds `deep-app` and `deep-show` with cargo, and compiles `probe.swift` with `swiftc`. It runs alone (`lane.json`) because it needs the screen. Every process it starts is stopped by its PID.

## Planted wrong program

`twins/session-page-hides-canvas`: the session's page in `crates/deep-app/src/views.rs` never takes the canvas panel (`.filter(|_| false)` in place of `shows(&session)`). The hub still presents the revision and the app still takes it, but the window doesn't draw it. The test fails at its assertion that the window's pixels hold the title.
