# Acceptance tests for #1593: status marks, the accent and the focus ring hold up in dark

Written first and blind, at base commit `1c55869618` (main), from issue #1593 (its problem, Scope, six acceptance
criteria, Proof), #1003 (which it depends on and names), the design (`docs/technical-design.md`: Look, States people see,
Dogfooding; `docs/canvas-primitives.md`: Look `look@1`) and the base, before any implementation. The implementing agent
does not edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).
`TASTE.json` is the one file here a person's call changes.

**Read this first.** No test here ran at the base: `look` (twice) and `replica` (once) each waited 30 minutes for a
throttle grant and got none, so they are INCONCLUSIVE, and `shown.test.ts` is by hand and wasn't run. `BASE-FAILURE.txt`
holds what the base gives instead: the base guard's answers to `look.test.ts`'s input lines, judged by the same
functions in `helpers.ts` (each of AC1, AC2, AC3 and AC5 fails for its criterion's reason), and what the base code
draws for AC4 and AC6. Run the suite at the base once a grant comes.

## What was read at the base

- `crates/deep-canvas-marks/src/look.rs` (`resolve_in`, `status_map`, `chrome`, `surfaces`, `clash`, the refusals and
  their JSON) and `looks/*.json` (clean, notebook_pencil, chalk, dark_math).
- `crates/deep-marks-render/src/lib.rs` (`deep-canvas-render look`: `{"list": "shipped"}`, `look_answer`, the
  `planted` input line field the guard already reads).
- `crates/deep-app/src/rows.rs` (`row_element`: the ring as an absolute 2 pt border over the row), `views.rs`
  (`click_row` sets the keyboard's row on a click, `list_focused`), `lib.rs` (Reduce Motion read from macOS; Tab with
  nothing focused), `chrome.rs`, `contact_sheet.rs` and `main.rs` (#1592's `--contact-sheet`).
- `crates/deep-replica/src/drive/mod.rs` (`launch`, `act` with `press` and `click`, `see`, `screenshot`) and
  `snapshot.rs` (`focus`).
- The suites `1003` (and `redraft-1458`), `1458`, `1592`, `1461`, `1462` (F6 to the list).

## How to run

On macOS, in a logged-in session, from the repo root:

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1
npm ci --ignore-scripts
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1593 --testTimeout=600000 look       # AC1-AC3, AC5
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1593 --testTimeout=600000 replica    # AC4
DA1593_SCREENS=<dir> node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1593 --testTimeout=600000 shown   # AC6, by hand
node node_modules/typescript/bin/tsc -p tests/acceptance/1593/tsconfig.json
```

- **Builds.** `look.test.ts` builds `deep-canvas-render` through #1003's `realGuard`, or asks the build
  `DA1593_GUARD` names, so the same tests read the merge base's guard for the Proof's table (the base run here did); `replica.test.ts` builds
  `deep-drive` with `env-plants` and plain through #1592's `driveBinaries`; `shown.test.ts` builds `deep-app` with
  `contact-sheet` through #1592's `contactSheetApp`. `CARGO_TARGET_DIR` is honored.
- **By hand.** `shown.test.ts` needs Screen Recording and Accessibility for the process running it and an unlocked,
  awake screen; without them it stops `BLOCKED`, never passes. A lane file has no by-hand list, so
  `scripts/lanes-lists.mjs` needs `byHand.push('tests/acceptance/1593/shown.test.ts')`, as #1592's has; this job edits
  nothing outside this folder.
- **Folders and processes.** Every replica and app runs with a temp HOME under `/tmp`; only processes a test started are
  stopped, by PID. Vitest writes `node_modules/.vite/` under `--root`; delete it before committing.

## Surface choices

The issue names #1003's guard, the shipped looks, `min_distance`, the fills #1003 lists, keyboard and pointer focus,
the system's Increase Contrast and the real app, but no field, input or plant name. Where it leaves one open, this suite
pins the smallest addition to what the base has. The implementation must provide these.

1. **The guard** is `deep-canvas-render look` as #1003's suite asks it: one JSON line in, one out; `{"list":
   "shipped"}` lists the shipped looks; `{"look": <id | look@1 definition>}` answers `{"ok": true, "look": <definition>,
   "roles": {"light": {...}, "dark": {...}}}` or a refusal `{"ok": false, "code", ...}`. Fills are #1003's six, in its
   order: `ground`, `raised`, `hover over ground`, `hover over raised`, `selected over ground`, `selected over raised`.
   Contrast is WCAG 2.x, an alpha role blended over its fill, as #1003's `common.mjs` computes it.
2. **A light and a dark status value.** A theme may set the status map as it sets palette and roles:
   `themes.<light|dark>.status: {state → "#rrggbb"}` over the look's `status`. A state's value in a theme is that
   theme's entry, else the look's. (The design line the issue says is updated next round.) Every test reads a state's
   two values this way from the answer's `look`.
3. **AC1's judge** is computed here, not taken from the guard's word: each shipped look is answered `ok`, has no
   `status_treatment.outline`, and in each theme each state's color keeps 3:1 by its own color on every fill of that
   theme's resolved roles. Each failing state is named with its theme, color and ratios.
4. **AC2's judge** is computed here: in each theme, every two states keep `min_distance` (the look's, 0.10 when unset)
   in OKLab, and each state keeps it from every resolved role but the ground, an alpha role over the ground and the
   raised ground, as the base guard's `clash` reads data colors. **The plant** starts from the shipped clean look as
   answered and moves one state's dark value to about 0.05 from another's, written where the dark theme takes it from
   (`themes.dark.status` when that holds the state, else `status`), picked so it keeps `min_distance` from every other
   state and role and 3:1 on every fill in each theme it shows in. It must be refused `{"ok": false, "theme": <a theme
   where the pair is under min_distance>, "pair": [<a>, <b>]}`, the two states in either order (as
   `status_glyph_shared` and `status_mark_shared` name a pair); `code` is the implementer's.
5. **AC3's plant** starts from the shipped clean look and sets the light accent (`themes.light.roles.accent`, a palette
   entry `planted_accent_1593`) to a color 4.40:1 on the light raised ground, at least 4.55:1 on the ground and 0.12
   from every light status color. It must be refused `{"ok": false, "theme": "light", "role": "accent", "on":
   "raised", "ratio": 4.40 ± 0.05}`; `code` is the implementer's. The test first holds the shipped clean look's accent
   to 4.5:1 on every fill in light and dark (the issue: the accent is ink in the shipped look).
6. **Increase Contrast (AC5)** is told to the guard on the input line: `{"look": <id | definition>, "contrast":
   "more"}` answers the look as the app draws it with macOS's Increase Contrast on: `roles` resolved under it. Text
   roles are `ink` and every `ink_*` role but `ink_disabled` (#1458's reading). The judge is computed here: each text
   role 7:1 on every fill, in light and dark. Because the base clean look's text already clears 7:1, the test also
   asks it of **the clean look with a weak secondary ink**: the shipped clean look with one theme's `ink_secondary` set
   to its ink at an alpha that keeps 4.6:1 to 6.5:1 on every fill (4.5:1 holds without the setting, 7:1 doesn't) and
   0.11 from every status color over the ground and raised.
7. **AC5's plant** is a guard input, as the base guard already takes `"planted": "status_distance_0_03"`: `{"look":
   <the weak-secondary look>, "contrast": "more", "planted": "ignores_increase_contrast"}` resolves the look as one that
   ignores the setting. It must be refused `{"ok": false, "theme": <that theme>, "role": "ink_secondary", "on": <a fill
   where it is under 7:1>}`; `code` is the implementer's.
8. **The focus ring (AC4)** is read in the replica, `deep-drive`, over #1592's fixture (`fixtures/marks.events.jsonl`,
   nine rows) on Needs you at 1512 × 982 in light. Focus by keyboard is `act` `press` `f6`, up to three times, until
   the snapshot's `focus` is a row of the list (`session:`, `ask:` or `project:`), as #1462 reaches the list, then
   `down`, up to three times, until it is a session's or an ask's row; focus by pointer is `act` `click`
   on `session:01QMSESS000000000000000002`. Each is read after 500 ms of the replica's clock. The ring is read from the
   replica's `screenshot`: at the middle of each of the row's four edges, the pixels from 2 px outside to 8 px inside
   that are within 0.06 OKLab of the light `focus` role (from the guard) count as ring. Keyboard: each edge 2 pt × scale
   ± 1 px. Pointer: none on any edge. "Moves nothing" is every node with an id and every drawn string (#1458's `runs`)
   keeping its exact bounds from before F6 to after; a failure names the smallest of #1458's `views` that holds it.
9. **AC4's plant** is `DEEP_HUB_PLANT=focus-ring-takes-room`, read through `deep_app::plain::planted` in an `env-plants`
   build: keyboard focus draws the row's ring as a border that takes room, so the row's content moves by its width.
   Its run must fail the same judge naming the view that holds the focused row. The clean run is held to the judge
   first.
10. **The pictures (AC6)** come from #1592's contact sheet, `deep-app --contact-sheet` in a `contact-sheet` build, in
    `DEEP_APP_APPEARANCE` light and dark, with one more tile: `contact-sheet:focused-row`, a list row drawn by the list's
    own row builder with its keyboard focus ring shown. The run waits until the window's tree holds every
    `contact-sheet:mark:<entry>` tile and that one, then captures it: `contact-sheet-light.png`,
    `contact-sheet-dark.png` and `run.json` (`{issue, criterion, app: the binary's SHA-256, tiles}`) to
    `$DA1593_SCREENS` (a temp folder without it). `TASTE.json`'s `verdict` is `null` until a person calls it: no call,
    an anonymous one or one on other files is `INCONCLUSIVE`; `looks_wrong` fails quoting its note; `looks_right` on
    exactly these files passes. A kept folder holding exactly a recorded call's files, from the same app binary, stands.
    "Attached to the PR and shown to you" is the implementing agent's; no test can see it.

## Criterion to tests

IDs are `#1593.` and the first 8 hex of SHA-256 of each criterion's text, trimmed, white space collapsed
(`scripts/proof-change.mjs`, `criterionId`).

| Criterion | ID | Test | Wrong programs it fails on |
|---|---|---|---|
| AC1 every shipped look passes in light and dark, no outline fallback; the base's dark marks fail, naming each | `#1593.f3dc4ec8` | `look.test.ts`: each listed shipped look answered `ok`, no outline, each state 3:1 on every fill by its own color in each theme | the base (chalk's nine states lean on the outline at 2.2:1, in light and dark) |
| AC2 two values hold `min_distance`; a planted pair under it fails, naming them | `#1593.ee1522ef` | `look.test.ts`: every pair of states and every state and role in each theme of each shipped look; the plant refused naming a theme it is under in and the pair | the base (its one value per state: five pairs under 0.10, stale and idle 0.060 the closest; it accepts the plant, holding no distance between states) |
| AC3 a planted accent at 4.4:1 on raised fails, naming the pair | `#1593.02f512e3` | `look.test.ts`: the shipped clean accent 4.5:1 on every fill; the plant refused naming light, accent, raised, 4.4 | the base (lagoon 2.95:1 on the ground; the plant accepted) |
| AC4 keyboard shows a 2 pt ring and moves nothing; pointer shows none; a planted border that shifts content fails, naming the view | `#1593.d57c49ff` | `replica.test.ts`: the ring and the bounds, keyboard and pointer; the plant fails naming the row's view | the base (a click draws the ring); `focus-ring-takes-room` |
| AC5 with Increase Contrast on, every text role 7:1 on every fill; a planted look that ignores it fails, naming the pair | `#1593.0044f5a5` | `look.test.ts`: every shipped look and the weak-secondary look under `contrast: "more"`; the plant refused naming the role and a fill | the base (ignores `contrast`, so the weak dark secondary stays 6.41:1 to 6.61:1; accepts the plant) |
| AC6 every mark and a focused row in light and dark from the real app; one taste call, else INCONCLUSIVE | `#1593.f8c673ec` | `shown.test.ts`: the contact sheet with every mark and the focused row, light and dark, then `TASTE.json` | the base (no focused-row tile); no call recorded (INCONCLUSIVE) |

No criterion but AC6 is judged by a person, and AC6's test judges no picture. AC4 reads pixels as a measurement made the
same way every time.

## Disputes and assumptions a redraft may revisit

1. **"The merge base's dark status marks fail."** The issue measured `#0063b8` on `#16171a` and `#2c2d30`; since #1003
   the base clean look's dark fills are `#040405` and `#0d0e10`, darker, and its nine status colors keep 3.02:1 to
   3.45:1 on all six dark fills, so the base guard passes it. At the base AC1 fails on chalk, whose nine states keep
   3:1 only through the outline fallback (2.20:1 to 2.24:1 on its ground, in light and dark), each named. The base's
   clean dark marks fail #1593's AC1 only if this branch's dark fills move lighter; the suite does not require that.
2. **Where a dark value lives** (Pinned 2) is this job's choice; a look that writes `status.<state>: {light, dark}`
   would fail these tests though it might meet the criterion.
3. **Data roles** are every resolved role but the ground, as the base guard's distance check reads them; chrome roles
   and terminal colors among them. A guard narrowed to chart roles would still be held to the wider set here.
4. **Increase Contrast** reaches the guard as an input field, and its plant as a guard input, because the issue says it
   is the system's setting, not a look's field, so a look definition can't by itself ignore it. Whether the app reads
   macOS's setting is not a criterion here; nothing pictures it.
5. **AC4 in light only.** The ring's width and the bounds don't change with the appearance; AC6 pictures both.
6. **Not a criterion, so not tested:** the 3 pt ring and full-ink list edge under Increase Contrast, "nothing else
   changes", the design line's update, the 4.5:1 accent floor on looks other than clean.

## Files

- `helpers.ts`: the criterion IDs, the guard calls (through #1003's `realGuard`, or `DA1593_GUARD`), every look judge
  and the planted looks.
- `look.test.ts` (AC1, AC2, AC3, AC5), `replica.test.ts` (AC4), `shown.test.ts` (AC6).
- `TASTE.json`: AC6's taste call, unrecorded. `lane.json`, `tsconfig.json` (as #1592's, with `allowJs` for #1003's
  helpers). `BASE-FAILURE.txt`: the run at the base.
