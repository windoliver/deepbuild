# Blind redraft of #1498's AC5 (1498-redraft-5593a)

Written blind from issue #1498, the design and the base commit `2f4303fcdd`, where #1498 is implemented. It redrafts one
criterion; why a redraft was asked for wasn't given to this job.

## The criterion

AC5, tag `#1498.0cea7471` (`scripts/proof-change.mjs`):

> A drag over a failure line on a session's page then ⌘C gives its text. A drag over a row's title selects nothing.

## What was read

- `AGENTS.md`; issue #1498 (Scope, acceptance criteria, Proof).
- `docs/canvas-primitives.md`: Selection (session state), Text `text@1`, Cell grid `cells@1`, Input router, focus and
  gesture serial, Replica `deep_drive`. `docs/technical-design.md`: Dogfooding, One way to interact.
- `tests/acceptance/1498/`: `helpers.ts`, `fixtures/`, and the README's "How to run", "The contract", "Fixtures" and
  "Readings a redraft may revisit". Nothing is imported from it: its replica helper builds bare and copies the binary to
  the first suite's own `/tmp` path, which this suite must not share.
- At the base, for surfaces only: `crates/deep-replica/src/drive/` (`mod.rs`: `act` with `source`, a drag from a point,
  `clipboard`; `locate.rs`: the `{text}` locator; `glyphs.rs`: drawn strings), `crates/deep-app/src/` (`views.rs` and
  `views/read.rs`: a session's page and its lines; `lines.rs`; `select.rs`; `states.rs`: a failed run's failure line;
  `plain.rs`: `planted`; `actions.rs`: what else writes the clipboard), `crates/deep-shell/src/ui/text_selection.rs`
  (how a press and a drag select kit text), `scripts/lease`.

## How to run

macOS, the default `node`, cargo on `PATH` (`/opt/homebrew/opt/rustup/bin`):

```sh
npx tsc -p tests/acceptance/1498-redraft-5593a/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1498-redraft-5593a --no-file-parallelism --testTimeout=600000
```

- `beforeAll` builds `deep-drive` through `sh scripts/lease cargo build --locked -q -p deep-replica --bin deep-drive
  --features env-plants` (`CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`; inside the test's grant the lease passes
  through) and copies it to `/tmp/dd1498r5593a-bin-<uid>/deep-drive`. A cold build takes most of an hour, so the file is
  `slow` in `lane.json`.
- Each replica gets `HOME` and `TMPDIR` in its own `/tmp/dd1498r5593a-*` folder, removed after the file, and is stopped by
  its own PID. Every `DEEP_` setting of the caller is dropped; a planted twin sets `DEEP_HUB_PLANT` alone. Nothing touches
  the system pasteboard (the replica's clipboard is GPUI's test platform's), your hub or the network.
- With `--root`, Vitest may write `node_modules/.vite/` here; delete it before committing.

## The world

- `fixtures/record.events.jsonl`: one work run with two sessions, every event on a whole minute 40 to 29 minutes before
  the replica's `NOW`. Session `01RD5593FA0000000000000001`, "Invoice rounding", made a claim whose check run failed with
  the failure line `Ledger wants 3.51 GBP, rounded tax gave 3.15 GBP` (the run's `actual`), then a FAIL verdict. Session
  `01RD5593WD0000000000000002`, "Weekly digest", only started. The tests read both strings from the record.
- The failure line's first and last graphemes are wide letters, so a drag from one device pixel inside the drawn
  string's left edge to one inside its right edge covers every grapheme's middle under any rule of where a caret falls.
- "A row's title" is the "Weekly digest" row's title in the window's list, drawn once while the other session's page
  shows.

## The tests (`ac5-failure-line.test.ts`)

Every drag and ⌘C is `act.source: "hid"` (your hardware input, which carries a gesture serial); a drag goes from a point to
a point (`act.kind: "drag"`, `point`, `to_point`), as the first suite's contract defines. Before each ⌘C the test puts a
marker on the replica's own clipboard, then reads it for up to one second of the replica's clock until it changes.

1. **Your drag across the failure line on a session's page then your ⌘C puts exactly that line on the clipboard.** Opens
   `session/01RD5593FA…`, drags across the drawn failure line (`{text}` locator), ⌘C, and expects the clipboard to hold
   the line exactly. Fails on: a page that draws its failure line unselectable, as a label (the clipboard keeps the
   marker; planted `failure-line-unselectable`); a ⌘C that writes nothing, or only without a serial; a copy of more or
   less than the line (another of the page's lines with it, a dropped first or last grapheme).
2. **Your drag across a list row's title then your ⌘C leaves the clipboard as it was, while the same ⌘C after a drag
   across the failure line copies the line.** In a fresh replica on the same page, drags across "Weekly digest" in the
   list, ⌘C, and expects the marker still there; then opens the failed session's page again, drags across its failure
   line, ⌘C, and expects the line, so the ⌘C that left the marker is one that copies. The row drag comes first so no
   earlier selection is held when it starts. Fails on: a list whose row titles select as content does (the clipboard
   holds the title; planted `row-title-selects`); and, by its second half, on every program test 1 fails on.
3. **The first test fails on a page that draws its failure line as a label (planted `failure-line-unselectable`).** Test 1's
   journey under that plant must not give the line.
4. **The second test fails on a list whose row titles select as content does (planted `row-title-selects`).** Test 2's row
   drag and ⌘C under that plant must not leave the marker.

## The contract: two planted programs the implementer adds

Both are `DEEP_HUB_PLANT` values read by `crate::plain::planted` in `deep-app`, in an `env-plants` build only (the
`deep-drive` build above has it); everything else about a planted app is the honest one's.

| Name | The wrong program | Caught by |
| --- | --- | --- |
| `failure-line-unselectable` | A session's page draws its content lines (`lines.rs`, `content`) as a label draws text, through no selection, as before #1498 | test 1, test 2's second half; twin test 3 |
| `row-title-selects` | The window's list draws each row's title through the kit's selectable text, as a session page's content lines are drawn (`select::Outlined`) | test 2; twin test 4 |

Until they exist, tests 3 and 4 fail on the base: an unknown `DEEP_HUB_PLANT` value plants nothing, so the honest program
runs and the twin's assertion fails.
