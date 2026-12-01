# Acceptance test for #900, criterion 8: the pictures shown to you (blind redraft)

`AC8 #900.76102d4f`: "Shown to you: screenshots of the find box with the query "chang", its ranked results, and the
card for the picked place, taken by the check run from the app at the reference window, with a recording of typing,
picking and the 0.4 s camera goto, are attached to the PR and shown to you in the session. Whether they look right is
one taste call, recorded; without it the run stays INCONCLUSIVE, never PASS, and no criterion above reads a picture to
judge it".

Written first, from the issue, the design and base commit `f96670c4b` ("Merge pull request #4160"), by a job that
never saw an implementation, another draft of this test, or any `tests/acceptance/900*` folder. No other branch,
worktree, pull request or stash was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to the owner with both drafts (design: Dogfooding).

## What was read

- `AGENTS.md`, `GLOSSARY.md`; the issue's title and body (`gh issue view 900 --repo windoliver/deepbuild`), not its
  comments; `node scripts/design-section.mjs --issue 900` (Films and figures on the canvas; Scale and encode; Mark set
  and columns; Control: text; Control: picks on rows and grid focus; Camera: goto and edge pan); `docs/canvas-primitives.md`
  Control (the kinds, `verb: camera.goto`).
- At the base, only for surfaces and conventions: `scripts/proof-change.mjs` (`criterionId`); `crates/deep-show/src/fields.rs`
  (where the app draws a text control's field, what Enter and a press elsewhere do), `input.rs`, `crates/deep-canvas/src/scope.rs`
  and `scope/picks.rs` (the Tab stops), `crates/deep-canvas/src/draw.rs` and `session.rs` (a goto's control, its pan
  bounds), `crates/deep-canvas-marks/src/story.rs` (the transforms marks@1 lists, standing's 1-based `into`),
  `data.rs` and `scene.rs` (a text row's origin is its baseline's start), `entries.rs`.
- Suites at the base, for form: `539/ac6-taste.test.ts`, `542/ac10-taste.test.ts` and `542/helpers.ts` (used by
  import), `297/ac11-taste.test.ts` and `fixtures.ts`, `902-redraft-ac10/` (a taste redraft's README, `lane.json`),
  `167/helpers.ts` (scales, text sets, `str` columns).

Every expected value comes from the issue, the design and this folder's fixture.

## The surface

`deep-show run` (one scenario on stdin, one answer line) and `deep-show screen` (the same scenario with `out`, `t` and
`scale`, the app's window drawn to a PNG), through `../542/helpers.ts`: `Script`, `scenario`, `runShow`, `runScreen`,
`scopeView`, `appendedOf`, `focusOf`. The panel fills the reference window, 1512 × 982 points; stills are drawn at 2×
(3024 × 1964 px), recording frames at 1×.

## The scenario

`fixtures.ts`'s piece `find-900`, a figure of 1040 × 420 u, its camera at the page's centre (520, 210) with a view
width of 1040 u, so the page shows whole at about 1.45 points a u, with room to pan inside its content.

| Where on the page | What | Why it shows in its picture |
|---|---|---|
| Right half, top: x 536 to 1024, y 16 to 268 | The find box: the text control `find` (one line, 64 bytes), its field drawn by the app where the base draws the field of a page's first text control | `find-chang.png` is drawn after the five commits, and the field keeps showing "chang" |
| Left: the rect `list` [16, 16, 300, 236] | `results`, a text set over the 30 places (`id` key, `name_en`, `name_zh`, `aliases`, `label`), `match {query: find, in: [name_en, name_zh, aliases], mode: contains, fold: fold@1}`, each row's baseline at y 44 + 26 (rank − 1) through the scale `result_y` | With "chang": Changsha (its English name starts with it), Xi'an (its alias Chang'an), Nanchang and Yichang (they contain it); the other 26 match nothing and don't draw |
| Middle: the rect `card` [332, 16, 188, 124] | `card_rows`, a text set over 30 places × 4 periods (120 rows: `row` key, `place`, `period`, `line`), `match {query: place, in: [place], mode: exact, empty: none}`, each row's baseline at y 44 + 26 (period − 1) through `card_y` | Empty before a pick. After the pick, Xi'an's four rows: "Han · Chang'an", "Tang · Chang'an", "Ming · Xi'an", "Today · Xi'an" (`card-picked.png`) |

Controls: `find` (text), `fly` (`press`, class viewer, `verb: camera.goto`, `goto: {to: place, ease: 0.4}`) and
`place` (`press`, class document, `verb: pick`, `rows: [results]`). Neither text set has a reading Tab stop (`results`
is named in `rows`; `card_rows` has no role), so Tab from nothing focuses `find` whether controls are taken in
document order or by ID.

The calls, on the scope's clock, as `Script` paces them: present; Tab; "c", Enter, "h", Enter, "a", Enter, "n",
Enter, "g", Enter (five entries: "c" to "chang"); 0.5 s; `find-chang.png`; 0.5 s; a click on the second result (page
point (56, 64.4): 28 u into the row, 0.4 of the text size above its baseline); 0.4 s, the goto's ease; `scope`; 0.5 s;
`card-picked.png`. After the goto the view is centred on Xi'an's row, so the list and the card are in view and the find
box is cut at the right edge.

Checked by replies before any picture is drawn, and never by a picture: the piece is presented with no error; Tab
focuses `find`; each Enter appends one entry of `find` holding "c", "ch", "cha", "chan", "chang"; the press and release
on the second result append exactly one entry, `place` = `{set: 0, key: [6, 0]}`, Xi'an's; the `scope` after the ease
shows the camera's target moved off (520, 210).

## The pictures

Into `docs/evidence/900-redraft-ac8-2/`:

- `find-chang.png`: the window 0.5 s after the fifth commit: the find box with "chang", the four ranked results, the
  empty card.
- `card-picked.png`: the window 0.5 s after the goto's ease ends: the card with Xi'an's four rows.
- `type-pick-goto.apng`: the window at 1× every 100 ms of the scenario's clock from the present to the last still,
  10 frames a second, so it plays in real time: the typing, the pick, and the 0.4 s goto as four frames.

Each is re-encoded (`pngBytes`, `encodeApng`) so the same pixels give the same bytes, and each SHA-256 is printed.

## The taste call

`tests/acceptance/900-redraft-ac8-2/TASTE.json`, written by whoever makes the call after the pictures are attached to
the PR and shown in the session, the form #539's reads:

```json
{
  "issue": 900,
  "criterion": "#900.76102d4f",
  "verdict": "looks_right",
  "who": "<who made the call, and on whose word>",
  "when": "<ISO 8601 time>",
  "screenshots": {"find-chang.png": "<sha256>", "card-picked.png": "<sha256>", "type-pick-goto.apng": "<sha256>"},
  "note": "<what was looked at>",
  "maker": {"agent": {"model": null, "session": null}}
}
```

- No `TASTE.json`: `INCONCLUSIVE:`, listing the three files and their hashes. Not a pass.
- A call on other bytes: `INCONCLUSIVE:`, naming each file with the hash recorded and the hash drawn.
- `looks_wrong` on these bytes: fails, quoting the note.
- `looks_right` on exactly these bytes: passes.

`maker` is `scripts/taste.mjs`'s; this test doesn't read it. This job recorded no call.

## Choices

The issue and the design leave these open; each is this job's choice.

- **`match` as written:** one entry of `transforms`, `{match: {query, in, mode, fold, empty}}`, beside `periods` and
  `reveal`, as the Fields name it; `top` and `into` left at their defaults (8 and `rank`).
- **`rank` is 1-based**, as `standing`'s `into` is at the base, so the second result's row sits at rank 2's slot; the
  pick reply checks that the click there picked Xi'an.
- **Xi'an is second:** with `in` in the order the issue lists the columns and "chang", the prefix band is Changsha (by
  `name_en`, the first column) then Xi'an (by `aliases`), then the contains band Nanchang and Yichang in key order.
- **`aliases` is one string a place**, its aliases joined by "; ".
- **A pick as a card's query:** the card's `in` is its `place` column, which holds the picked set's key; the pick's
  `key[0]` matches it exactly.
- **The goto's control:** `kind: press`, class viewer, `goto: {to: <the pick control>, ease: 0.4}`, the form a goto to a
  point control has at the base; the pick control's `role` is `listbox`.
- **The find box is the app's own field** for the text control, drawn where the base draws it; no item of the piece
  draws the query.
- **Typing** is five commits, each letter then Enter, so the field's content at each Enter is the next of "c" to
  "chang".
- **The recording** is an animated PNG, as #539's and #542's are, at 10 frames a second.
- **The pick is a click**, not Tab and Enter, so the Tab stops' order doesn't decide which row is picked.
- **The drawn labels are Latin only.** `name_zh` and the Han aliases are matched columns, but a row's `label` and a
  card's `line` hold only the English name and the Latin aliases ("Xi'an  ·  Chang'an"): at the base a text set is set
  with no fallback faces, and a probe drew every Han character as a missing-glyph box. Faces for a text set are no part
  of #900's scope.
- **`requires.modules`** names `input`, `data` and `marks2d`.

## The fixture, probed on the base

Once, outside the repo, with `deep-show` built at the base: the same piece with both `match` transforms taken out, a
fixed `rank` column in their place (Changsha 1, Xi'an 2, Nanchang 3, Yichang 4, the rest 40) and without `fly`. It was
presented with no issue; Tab focused `find`; the five Enters appended "c" to "chang"; the click at (56, 64.4) appended
one entry, `place` = `{set: 0, key: [6, 0]}`; `deep-show screen` drew the list, the card and the field with "chang"
where this README puts them (the card's 120 rows on top of each other, with no `match` to keep four). Nothing of the
probe is in this folder.

## Run it

```sh
npm ci --no-audit --no-fund     # once, if node_modules is missing
PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  npx vitest run --root tests/acceptance/900-redraft-ac8-2 --no-file-parallelism --testTimeout=3600000
npx tsc --noEmit -p tests/acceptance/900-redraft-ac8-2
rm -rf tests/acceptance/900-redraft-ac8-2/node_modules
```

The file builds `deep-show` once (`cargo build --locked --bin deep-show`), runs the scenario once through `deep-show run`
and then about 40 `deep-show screen` processes, one per picture and frame. It runs alone (`lane.json`): it draws the
app's window and builds deep-show.

## Files

- `ac8-taste.test.ts`: the check run.
- `fixtures.ts`: the 30 places, their 120 period rows and the piece.
- `tsconfig.json`, `lane.json`.
- `BASE-FAILURE.txt`: the one run at the base.
