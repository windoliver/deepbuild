# #1592 AC3, redrafted blind for #4382: a status mark is drawn, never set in a font

A blind redraft (design: Dogfooding) of AC3 of #1592, after #4382 moved the chrome's text to `deep_shell`'s bundled
faces. `DISPUTE.md` says why. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

- Issue #1592's body: its opening ("the status mark today is a square, a Unicode glyph and a word, three things with
  metrics from font fallback"), the Scope ("one drawn glyph per state in a 16 slot ... The state word stays beside it"),
  AC3 and the Proof.
- The design: `docs/canvas-primitives.md`, Look `look@1` ("The status mark is one drawn glyph per state in a fixed slot",
  "Status never rests on color alone") and `crates/deep-canvas-marks/looks/clean.json`'s `status_treatment` (`slot: 16`,
  the `glyph` set).
- The first draft: `tests/acceptance/1592/README.md`, `replica.test.ts` and `helpers.ts` (`explore`, `fallbackFailures`,
  `runsOf`, `viewsOf`, `viewAt`), and `tests/acceptance/1592-redraft-ac4/` for the folder's shape.
- What the plant does: `crates/deep-app/src/icons.rs`, `mark_at` only (under `mark-as-font-glyph` the slot holds
  `states::glyph(entry)` as text in the chrome's face).
- What the snapshot holds today: `crates/deep-replica/src/drive/see.rs`'s `live_tree` (`runs` with `face`, `views`,
  `icons` without marks), and one throwaway dump of the snapshots through the first draft's `explore`, not kept.

## What the criterion asks

"A status mark draws with no font fallback. A planted glyph fails." The issue names the fault it fixes: a mark that is
"a Unicode glyph", whose metrics come from whatever font has the character. Its Scope and the look ask for a mark that is
drawn, one shape per state in a 16 slot. So the wrong program is a mark set as a font glyph, whether or not the face asked
for happens to carry the character. The first draft judged only the case where it didn't (an empty `face`), and under
`deep_shell` the bundled face carries every glyph of the look's set. This redraft judges both:

1. **Not set as text.** No string is drawn in a status mark's slot. Any run there, in any face, is the mark set as a font
   glyph.
2. **No fallback.** No string inside a node valued with a status-map entry comes from a font no text asked for (an empty
   `face`). This is the first draft's rule, unchanged.

## Old test → new test → criterion

| Criterion | ID | Old test | New test | Wrong programs it fails on |
|---|---|---|---|---|
| AC3: "A status mark draws with no font fallback. A planted glyph fails" | `#1592.edcecbf6` | `tests/acceptance/1592/replica.test.ts`, third test, judged by `fallbackFailures` (empty `face` only) | `fallback.test.ts`, one test, judged by `markTextFailures`: rules 1 and 2 on every shipped page and the card, at rest and with the pointer over each node with an id, plus a mark for each of the nine entries; then the plant's Needs you must fail rule 1 for every entry | `mark-as-font-glyph` (each mark set as the look's glyph in the chrome's face, caught whatever the face holds); a mark drawn from a fallback font (rule 2) |

The clean half runs first with `expect.soft`, so a program that already fails can't make its plant look caught. A plant
the build ignores fails as "weren't caught".

## A status mark's slot

Read from the snapshot as it is, no new field:

- A node valued with an entry whose id ends `:mark` is a mark slot itself (a row's `<row id>:mark`, #1461). Its bounds
  are the slot.
- A node valued with an entry that holds no such slot (a session page's `line-status` and `return-card`) has its mark in
  its leading 16 pt: the slot is `[x, y, 16 × scale, h]` of its bounds, `scale` the snapshot's `window.scale`.
- A run belongs to a slot when its middle lies inside the slot's node and its bounds overlap the slot. Runs are the
  snapshot's `runs` (#1458), in device pixels as the tree's bounds are.

A failure names the smallest of #1458's `views` holding the slot, the entry, the node, the text and its face, e.g.
`<view>: the invalid mark "session:…:mark" is set as text, "⊘" in the face ".SystemUIFont", not drawn: a font
glyph (deepbuild/needs-you)`.

## The surface the implementer provides

Nothing new. The test reads what the replica gives today: `deep-drive`'s `see` (`tree` with entry values and `:mark`
ids, `runs` with `face`, `views`, `window.scale`), its `launch.center` refusal listing the shipped pages, `act` with
`hover` and `click`, and the plant `mark-as-font-glyph` through `DEEP_HUB_PLANT` in the `env-plants` build. These stay
as they are:

- every node a status mark is drawn in carries its entry as its value, and a row's mark slot keeps the id
  `<row id>:mark`;
- a mark drawn as a shape (an SVG or a path) draws no run; a mark without its own slot node sits in the leading 16 pt of
  its node, the state word after it;
- `mark-as-font-glyph` keeps drawing each mark as the look's glyph as text in the chrome's face.

## How to run

On macOS, with cargo 1.99.1 and Node 24 first on `PATH`, from the checkout:

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1
node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/1592-redraft-ac3-4382 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1592-redraft-ac3-4382/tsconfig.json
```

The builds, folders, HOMEs and processes are the first draft's (`tests/acceptance/1592/README.md`, How to run):
`deep-drive` with `--features env-plants`, then plain, copied to `$TMPDIR/da1592-bin-*`; each replica in a temp HOME,
stopped by its PID. The replica runs headless, so a locked screen changes nothing. `lane.json` runs the folder alone.
Vitest writes `node_modules/.vite/` under `--root`; delete it before committing.

## Ambiguities a redraft may revisit

1. **"No font fallback" and "a planted glyph".** Read together with the issue's opening, the fault is a mark whose shape
   and metrics come from a font. A mark set as text in a bundled face that has the character is still that mark: it
   changes with the face and its metrics are the font's. So any run in a mark's slot fails, not only a fallback run.
2. **The leading 16 pt.** A node valued with an entry and no slot node of its own is read as mark then words, as a
   row's is (#1461) and as the look's `slot: 16` sizes it. A node that draws its state word at its leading edge with no
   mark would fail rule 1; the design says every status mark carries its glyph or word in the same item, and #1592 puts
   the mark first.
3. **The state word beside the mark** sits 8 pt after the slot and is never in it, so it passes. Accessible names that
   carry the glyph (`states::glyph`) are spoken, not drawn, and aren't read.
4. **One appearance.** Light at 1512 × 982, as the first draft: a mark set in a font is so in both appearances.

## Files

- `fallback.test.ts`: the test and its judge, importing the first draft's `helpers.ts`.
- `DISPUTE.md`, `README.md`, `tsconfig.json`, `lane.json`.
