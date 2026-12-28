# #1498's AC5, redrafted blind (1498-redraft-5593b)

Written blind from issue #1498, the design and the base commit `2f4303fcdd`, where #1498 is closed and built. This job
didn't see the work that asked for it or why. It edits no file of the first suite, `tests/acceptance/1498/`.

## What was read

- `AGENTS.md`; issue #1498's body (Scope, acceptance criteria, Proof).
- `docs/canvas-primitives.md`: Selection (session state), Text `text@1`, Cell grid `cells@1`, Input router, focus and
  gesture serial, Replica `deep_drive`. `docs/technical-design.md`: Dogfooding, and "One way to interact".
- From the first suite, only `helpers.ts`, `fixtures/`, `tsconfig.json`, `BASE-FAILURE.txt`, and its README's "How to
  run", "The contract", "Fixtures" and "Readings a redraft may revisit". Nothing is imported from it.
- At the base, for surfaces only: `crates/deep-replica/src/drive/{mod.rs,locate.rs,glyphs.rs,plant.rs}` (the calls
  `open`, `probe` with `{text}`, `act` with `point`, `to_point` and `source: "hid"`, `press`, `clipboard`, `wait_for`),
  `crates/deep-app/src/views.rs` and `views/read.rs` (what a session's page and the list draw), `states.rs` (a failed
  run's `actual` is the page's failure, a line each), `rows.rs`, `lines.rs`, `select.rs`,
  `crates/deep-shell/src/ui/text_selection.rs` (where a drag's ends fall in a line), `scripts/proof-runs.mjs` (twins),
  `scripts/lanes-lists.mjs` (`lane.json`), `scripts/lease`, and `tests/acceptance/1141-redraft-3149/` for a redraft's shape.

## How to run

macOS, the default `node` (v26), cargo on `PATH` (`/opt/homebrew/opt/rustup/bin`):

```sh
npx tsc -p tests/acceptance/1498-redraft-5593b/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1498-redraft-5593b --no-file-parallelism --testTimeout=600000
```

- The file builds `deep-drive` once in `beforeAll`, through `sh scripts/lease cargo build --locked -q -p deep-replica
  --bin deep-drive --features env-plants` with `CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`, and copies it to
  `/tmp/dd1498r5593b-bin-<uid>/deep-drive`. Build it first the same way to keep the test's wait short.
- The replica gets `HOME` and `TMPDIR` in its own `/tmp/dd1498r5593b-*` folder, removed after the file, and is stopped by
  its own PID. It never touches the system pasteboard, your hub or the network; no `DEEP_*` setting reaches it.
- Off macOS the test fails `INCONCLUSIVE:` and never passes. `BLOCKED:` means the build or the replica gave no answer.
- Delete `node_modules/.vite/` under this folder after a run.

## The criterion

AC5, `#1498.0cea7471`: "A drag over a failure line on a session's page then ⌘C gives its text. A drag over a row's
title selects nothing."

## The world

`fixtures/record.events.jsonl`, this job's own: two working sessions of one work run, every event on a whole minute 49 to
60 minutes before the replica's clock. "Invoice rounding" made a claim whose check run failed: its `actual` is two lines,
`expected subtotal 42.50 EUR, received 42.05 EUR` then `at invoice.test.ts line 17`, so its page draws the failure as two
content lines. "Stock sync" is the other session, whose title the list draws once, whole, while the first one's page
shows. The title is short because a row keeps only what fits beside its state word: a first draft's "Warehouse export"
drew as "Warehouse exp…", which no `{text}` locator of the title finds.

## The test

`ac5-failure-line-and-row-title.test.ts`, one test for both sentences, in one replica launched on the fixture record:

1. Opens "Invoice rounding"'s page (`open session/<id>`), puts a known text on the replica's own clipboard as another
   app's copy would, drags across "Stock sync"'s drawn title in the list (`probe {text}`, then a drag from one
   device px inside its first glyph to one inside its last, on its middle), presses ⌘C, and reads the clipboard for up to
   a second of the replica's clock.
2. Opens the page again, puts the known text back, drags across the failure's first line the same way, presses ⌘C and
   reads the clipboard the same way.
3. Passes only when the clipboard still holds the known text after step 1 and holds exactly the failure's first line
   after step 2. Both readings are reported together.

Every drag and ⌘C is `source: "hid"`, your input, which gets a gesture serial (design: Input router; Replica). The row is
dragged first on a fresh replica, so nothing is selected before it and its reading can only come from that drag.

It fails on these wrong programs:

| Wrong program | Where it fails |
| --- | --- |
| Rows select: the list draws a row's title with the kit's selection on, as it draws content | step 1 reads `Stock sync` |
| Content doesn't select: the failure lines are drawn as labels the kit's selection skips (the app before #1498) | step 2 reads the known text |
| The copy takes the failure whole, or every content line of the page, for a drag over one line | step 2 reads both lines |
| The failure line selects, but ⌘C doesn't copy the kit's selection | step 2 reads the known text |

## Contract: planted programs for the implementer

The base has none of these wrong programs, so this job names the two smallest, for this folder's `twins.json` (each a
`twins/<name>/` the implementer lays, under `#1498.0cea7471`); this job adds no file for them:

- `rows-select`: the list's row title is drawn with the kit's text selection on, as `lines.rs` draws a content line.
  The test must fail at step 1.
- `failure-line-unselectable`: a session page's content lines are drawn as plain labels, with no kit selection. The test
  must fail at step 2.

## Readings

- **"A failure line"** is one line of a check's failure as a session's page draws it, a line each (the base draws a
  failed run's failure whole, split at its line breaks), and **"its text"** is that line's text exactly, not the whole
  failure.
- **"A drag"** on a session's page is a plain drag: the page's content is kit text in a view with no pan (Scope: "In a
  view with no pan, such as ... a panel, a press on text starts a selection").
- **"A row's title"** is a session row's title in the list. A drag over it also clicks the row, which opens that row's
  session as a row's click does; that is the row's own ("A press that a control ... takes stays theirs"), so the test
  then opens the first session's page again.
- **"Selects nothing"** is judged by the clipboard: the ⌘C after it leaves the known text. No pixel of an outline is
  judged.
