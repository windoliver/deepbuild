# Blind redraft of two #1482 twins, for a hover that repaints only two rows (#4382 criterion 3)

Written blind at base `8a0374cf7` ("Merge pull request #5029 …"), by a job that saw issue #1482, issue #4382, the design
and the base, never an implementation of #4382 or its diff. The first draft, `tests/acceptance/1482/`, is not edited;
this folder redrafts two of its tests whose premise conflicts with #4382 criterion 3: "Moving the pointer across a
1,000-row session list repaints only the two changed rows (proven by replica views-repainted counter and damage
rects); a planted shell that invalidates the root on hover fails."

## What was read

- `AGENTS.md`; issues #1482 and #4382 (`gh issue view`); the design: `docs/technical-design.md`'s Numbers version 0
  has to hold (the Chrome frames row) and How we know version 0 works (Wrong programs, Criteria to tests, Dogfooding),
  through `node scripts/design-section.mjs`, and `--issue 4382`'s three sections. `--issue 1482` reads BLOCKED (the
  issue is closed), so its two linked sections were read by anchor.
- The first draft: `tests/acceptance/1482/README.md`, `helpers.ts`, `hover.test.ts`, `counts.test.ts`; #124's helpers
  it imports; `tests/acceptance/4382/hover.test.mjs` and `lane.json` for #4382's own hover criterion.
- At the base, for surfaces and plant names only: `crates/deep-replica/src/drive/plant.rs` (`notifies-root-per-move`),
  `counts.rs` (what `close`'s frames report counts), `mod.rs`'s `wheel` act, `crates/deep-replica/Cargo.toml`'s
  `env-plants`, and `crates/deep-app/src/views.rs`'s registered view names and its `hover-notifies-root` and
  `builds-row-out-of-view` plants.

## Why each first-draft twin no longer holds

1. `hover.test.ts` "AC5 a reader that only counts repainted views passes that plant, and fails AC5's test" asserts the
   counting reader reads PASS on `notifies-root-per-move`. That held while a clean hover frame repainted several views,
   so a root notify added none a count could see. Once a clean move repaints only the row left and the row entered,
   a root notify repaints more than two views and the counting reader reads FAIL: the twin can't hold on a right
   program. What criterion 5 asks of a reader is unchanged: it must fail the plant naming the notified entity's view.
   A count names no view, so the counting reader still fails that, whether its claim is PASS or FAIL.
2. `counts.test.ts` "AC11 a planted list that builds a row out of view fails, naming the count" reads rows built in
   hover frames. When a move repaints only the two row views, the list isn't built in a hover frame (its frames build
   0 rows), so `builds-row-out-of-view`, which builds one row more whenever the list is built, is never seen there.
   Criterion 11's "a planted list that builds a row out of view fails, naming the count" is judged here on frames that
   build the list: the wheel down the list (#1808's scrolling, `act wheel`) and a row's title changing (#1482's AC13
   journey, a `row.set` with a new title), as the first draft's other journeys do.

## Surfaces

The first draft's, unchanged, through its `helpers.ts` (imported, not copied): the debug `deep-drive` built with
`--features env-plants` (#124's `buildDrive`), `launch` in #1546's `frames: "dirty"` mode on the fixture list at
968 × 792 points, scale 2; `act hover` at a point, `act wheel` with a locator, `feed`, `see`, `close`'s frames report
(`notified`, `rendered`, `rows`, `elements`, `entities` with `parent`); the judges `judgeHover`, `countsOnly`,
`rootNamedProblems`, `rowsOverScreen`; the plants `DEEP_DRIVE_PLANT=notifies-root-per-move` and
`DEEP_HUB_PLANT=builds-row-out-of-view`. Two small readers are this folder's own: the rows a snapshot shows partly or
wholly inside the window (the first draft's is private), and whether an entity was rendered inside the list's view.

## Criteria → tests → planted twin

| Criterion | Test (right program) | Planted twin |
|---|---|---|
| #1482 AC5: a planted extra `notify` on the window root per pointer move fails, naming the notified entity's view; a reader that only counts repainted views fails its own test | `hover.test.ts` "AC5 on the shipped app each pointer move repaints only the row left and the row entered, and each drawn frame names the view whose notify drew it": per move, the views rendered over its drawn frames are exactly two, each rendered inside `deepbuild/sidebar`; every drawn frame names the view notified; `judgeHover` finds nothing | `hover.test.ts` "AC5 a reader that only counts repainted views tells the root-notify plant apart by a count alone, naming no view, so it fails AC5's test where the judge names the root view": on `notifies-root-per-move` every move notifies the root, `judgeHover` FAILs naming it, and `countsOnly` (against the clean run) names no view, so `rootNamedProblems` rejects it |
| #1482 AC11: no frame builds more rows than the window shows, the same at 10,000 rows as at 1,000; a planted list that builds a row out of view fails, naming the count | `counts.test.ts` "AC11 wheeling down the list and a row's title changing build rows in their frames, the same rows and elements at 10,000 rows as at 1,000, and no frame builds more rows than the window shows": six wheel events of one row's height, each its own step, then one row's title changes; each wheel step draws and builds rows (more than 0); per drawn frame, rows and elements are equal at both lengths; no frame builds more rows than the `see` after its step shows | `counts.test.ts` "AC11 a planted list that builds a row out of view fails on wheeling down the list and a title changing, naming the count": `builds-row-out-of-view` on the same journey, `rowsOverScreen` names `built N rows; M are on screen` |

## Ambiguities resolved

1. "The row left and the row entered" is judged by views rendered (`rendered`, the first draft's views repainted) over
   each move's drawn frames: two distinct views, each with `deepbuild/sidebar` among the views it was rendered in.
   Damage rects are #4382's own suite's surface (`tests/acceptance/4382/hover.test.mjs`) and aren't read here.
2. The counting reader is the first draft's `countsOnly`, unchanged. Its claim on the plant is printed, not asserted:
   criterion 5's "passes that plant" was a fact of the program it was written on, and what proves the criterion is that
   such a reader, PASS or FAIL, names no view.
3. "The window shows", for a step of the wheel or title journey, is the session rows the `see` after that step finds
   meeting the window, partly or wholly, as the first draft counts them at launch. It is read after every step, since
   a scrolled list can show one row more, partly, than at launch (23, then 24, at the base). Each wheel event moves
   one row's height (the middle row's, in points), aimed at the middle row on screen, so the target stays in view.
4. Criterion 11's CPU comparison and its hover-frame equality at the two lengths stay in the first draft's tests,
   which this redraft doesn't touch.

## Run

```sh
npm ci && npm run build --workspaces
CARGO_TARGET_DIR=<this worktree>/target node scripts/throttle.mjs build --wait 30 -- node packages/cli/dist/main.js lease -- cargo build --locked -p deep-replica --bin deep-drive --features env-plants
CARGO_TARGET_DIR=<this worktree>/target node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1482-redraft-4382-hover --no-file-parallelism --testTimeout=600000
```

macOS only (the replica draws through a real offscreen GPU window); elsewhere each test fails at `requireMacos`.
`BASE-RUN.txt` and `TWINS-RUN.txt` record the run at the base.
