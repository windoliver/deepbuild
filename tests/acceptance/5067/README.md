# Acceptance tests for #5067: the list's ask rows at launch, and a title cut to one clipped character

Written first and blind, at base commit `ee28b7f5b` (origin/main), from issue #5067 (its body; it has no comments), the
design and the base, before any implementation. The implementing agent does not edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

The issue has no `### Acceptance criteria` list. Its two "Expected" lines are the criteria, as the coordinating session
set them. The third point, how many characters of its question an ask row keeps at the default list width, is left to
#1808/#3282's owner as a design call; nothing here tests it.

| Criterion | ID | Text | Tests |
| --- | --- | --- | --- |
| C1 | `#5067.d6e4bf84` | The rows a window first draws already have their kind and time, as they do after a reopen. | `first.test.ts` (three tests) |
| C2 | `#5067.500e89bc` | A title cut to its room ends in an ellipsis and is never clipped mid-letter. | `cut.test.ts` (two tests) |

IDs are `#5067.` and the first 8 hex digits of SHA-256 of the criterion's text (`criterionId` in
`scripts/proof-change.mjs`), as the coordinating session gave them. Each test's name carries its ID literally.

## What was read

- Issue #5067 (body). Its links (#1808, #1809, #3282, PR #5041) only through the words it quotes; no PR, branch or
  session note for #5067 was read.
- `AGENTS.md`; `docs/technical-design.md` (How we know version 0 works: Wrong programs, Dogfooding, Tests written first;
  Replica).
- At the base, for surfaces only: `crates/deep-app/src/rows.rs` (`RowDrawn::of`, `Shape.width`, `fitted`, `fit`,
  `row_element`'s slots `<row>:title`, `:word`, `:time`), `crates/deep-app/src/views.rs` (`list_room`, `ListKey.area`,
  `row_in_view`), `crates/deep-app/src/chrome.rs` (`list_width`), `crates/deep-app/src/states.rs` (`moment`, "tomorrow"),
  `crates/deep-replica/src/drive/{mod,see,glyphs}.rs` (`launch` and its `frames` mode, `see`'s `runs`, what `cut` and a
  run's `bounds` mean); the suites `3282`, `1808` (helpers, `kept.test.ts`, `probe.swift`), `1809` (helpers, README),
  `1461`, `16` and `26` helpers as imported.

## How to run

On macOS, Node 24 and cargo first on `PATH`, Xcode's command line tools (`swiftc`), in a logged-in, unlocked session whose
runner has Accessibility (for `first.test.ts`'s real-app test):

```sh
npm ci --ignore-scripts && npm run build --workspaces
node node_modules/vitest/vitest.mjs run --root tests/acceptance/5067 --no-file-parallelism --testTimeout=1800000
node node_modules/typescript/bin/tsc -p tests/acceptance/5067/tsconfig.json
```

- **Builds** are #1808's, by import: `driveBins` (`deep-drive` with `deep-app/test-confirm`, plain and with
  `env-plants`) and `appBins` (`deep-app` plain and with `env-plants`), copied to `$TMPDIR/dd1808-bin-<uid>-<hash of the
  checkout path>/`; #1808's `probe.swift` is compiled there too. `deep-hook` is built when missing (#1461's
  `needBuilds`); the CLI and hub must be built.
- **Folders and processes.** Every HOME is a temp folder (#16's `makeHome`). Nothing touches the real `~/.deepbuild`,
  `~/.claude` or `~/Library/LaunchAgents`. Only what a test started is stopped, by PID.
- **`--root` cache.** Vitest writes `tests/acceptance/5067/node_modules/.vite/`; delete it before committing.
- **Lane.** `lane.json` is `alone`: the real-app test needs the screen.

## The world

The issue's: two finished sessions in `shop`, each with one open ask raised by the asks core with the hub stopped (#26's
`seed`, its `raise`), a taste call ("Which header colour for the cart page?") and a choice ("Which store keeps the release
notes?"), each with #26's default deadline, a day after it was raised, so its time reads "tomorrow HH:MM", as in the
issue's rows. Then setup finished and a real hub (`deep hub run`), whose first build of the list is the backfill of every
row. Each file builds its own world (`helpers.ts` `makeWorld`, #1461's and #1808's shape with the one-day deadline).

## Surface choices

1. **The replica, merged** (#124, #1461, #1808): `deep-drive --out <dir>` in the world's HOME, `launch {from:
   "record_copy", size: [960, 640]}`, `see` (each node's `id`, `name`, `bounds` in device pixels; `runs`, each string drawn
   with its whole glyphs' `bounds` and `cut`). The list `list` is 260 wide at 960×640. An ask's row is `ask:<ULID>`; its
   slots `ask:<ULID>:title` (named by the whole question), `:word` (named by its kind word) and `:time` (named by its time).
   No new call.
2. **C1 in the replica reads the first frame**, with `launch.frames: "dirty"`: the replica then draws only the frames
   GPUI says the window needs, as the real app does, so a list whose rows don't draw again once its width is measured
   keeps them as first drawn. The default `"every"` mode draws every view each frame and launches with two frames, so it
   may have settled before its first `see`. The test calls `see` straight after `launch`, and then once per frame of the
   replica's clock (17 ms) until a frame holds both ask rows; that first frame is judged, never a later one. No frame with
   the rows in 10 s of the replica's clock is `BLOCKED`.
3. **C1 in the real app** (#1808's `RealApp` and `probe.swift`, by import): the real `deep-app` launched in the world's
   HOME, whose fresh home opens it at 960×640 (checked), read from outside its process through the Accessibility API. Its
   tree is polled until it holds both ask rows; that first tree is judged. The issue's evidence is the real app, and the
   replica may not show the fault (its clock and frames are its own), so this test reads where the issue saw it. #1808's
   launcher nudges a window whose tree stays empty a point wider and back; if that resize alone measures the list, the
   real-app test can pass where a person still saw the fault, and the replica test still holds the criterion. If the tree
   holds the rows but no `<row>:title` node, the app's tree doesn't expose slots, and the test is `BLOCKED`, never a pass.
4. **C2 in the replica only**, at the default launch (frames `"every"`) after 1 s of its clock, when the list's width is
   known: the state the issue reached by a reopen. A glyph clipped mid-letter is visible only in what's drawn, which the
   replica's `runs` give and the Accessibility tree doesn't (a slot's name is the whole question). No narrower or wider
   list is tested: the list's width is a kept width, not the window's, and no merged replica call sets it.
5. **Two plants**, selected by `DEEP_HUB_PLANT=<name>` and read through `crate::plain::planted(<name>)` in an
   `env-plants` build only (the replica's planted build), as #3282's `ask-time-0-wide` is. The implementer adds each name;
   at the base neither exists, so a planted run is the base program.

| Plant | The wrong program | Its failure (each starts with the row's id and question) |
| --- | --- | --- |
| `ask-row-first-unmeasured` | the topmost ask row the list draws draws its kind word slot and its time slot with no width (`w(px(0.))`, nodes kept with their names) at every frame; every other row as shipped | `row ask:<ULID> ("<question>") at the first frame draws its kind word "<word>" in a slot 0 wide (…)`, and the same for its time |
| `ask-title-clips` | the topmost ask row the list draws fits its title (`fitted`) to 24 points more room than its title slot has, so the slot's edge clips a glyph mid-letter and its ellipsis, if any, isn't shown; every other row as shipped | `row ask:<ULID> ("<question>") draws its title "<text>" clipped mid-letter …`, or `draws "<text>" past its title slot's edge …`, or `draws no whole string in its title slot …` |

## Readings

1. **"The rows a window first draws already have their kind and time"** (C1): in the first frame (replica) or first
   tree (real app) that holds each ask row, its `:word` and `:time` slots exist, have width, lie inside the row (2 px
   slack in the replica, 1 pt in the real app) and inside the list on screen; in the replica, the strings drawn wholly
   inside each slot spell its name (white space aside), none `cut`. "As they do after a reopen" is that shape; the
   words and the time are whatever the app draws for the kind and the moment, which these tests don't fix.
2. **"A title cut to its room ends in an ellipsis"** (C2): for each ask row, the strings drawn over its title slot,
   left to right, read either the whole question or a start of it (white space at its end trimmed) followed by "…";
   "…" alone passes, since how many characters a row keeps is the open design call.
3. **"Never clipped mid-letter"** (C2): every string drawn over the title slot has its glyphs' bounds (the replica's run
   `bounds`, the whole glyphs as painted, before the clip) wholly inside the slot, 1 device pixel of slack, and none is
   `cut` (glyphs past the clip dropped). A title slot with width over which no string is drawn fails too: the replica
   reads no string when one to three glyphs show cut by a clip, which is the issue's "W".
4. C2 judges every ask row, cut or not; at least one title must be cut at 260 wide, else the test is `INCONCLUSIVE`, never
   a pass, since nothing then showed how a cut title ends. Session rows aren't judged here (#1808's AC6/AC7 do).

## What the base is expected to do

`BASE-FAILURE.txt` is written by the coordinating session from a run at the base. Expected, from the issue and a reading
of `rows.rs`:

- C1, replica (dirty frames): fails at its assertion, each ask row's kind word and time not drawn in its slot at the
  first frame, if the replica shows the issue's launch; else it passes on the base, and the real-app test carries C1.
- C1, wrong program: fails at its assertion: the planted build knows no such plant, so either no row fails (the base
  replica settles) or every ask row does, not only the topmost.
- C1, real app: fails at its assertion, each ask row's `:word` and `:time` slot with no width or past its row and the
  list (the issue's pictures at 1, 4 and 10 s), or `BLOCKED` if the tree exposes no slots.
- C2: fails at its assertion: once the width is known, each ask row's title is cut mid-letter with no ellipsis ("W",
  "Whicl" in the issue): a run `cut`, glyph bounds past the slot's edge, or no string over the slot.
- C2, wrong program: fails at its assertion: every ask row fails at the base, not only the topmost.

## Files

- `helpers.ts`: the plants' names, the world, the judgements (`firstFailures`, `realFirstFailures`, `titleFailures`).
  Reuses `../1808/helpers.ts` (and through it `../16`, `../26`, `../1461`, `../1463`).
- `first.test.ts` (C1), `cut.test.ts` (C2), `tsconfig.json`, `lane.json`.
