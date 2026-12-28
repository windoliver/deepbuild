# Acceptance test for #900, criterion 8: the pictures shown to you (blind redraft)

`AC8 #900.76102d4f`: "Shown to you: screenshots of the find box with the query "chang", its ranked results, and the
card for the picked place, taken by the check run from the app at the reference window, with a recording of typing,
picking and the 0.4 s camera goto, are attached to the PR and shown to you in the session. Whether they look right is
one taste call, recorded; without it the run stays INCONCLUSIVE, never PASS, and no criterion above reads a picture to
judge it".

Written first, blind, by a job that saw only the issue, the design and base commit `f96670c4b` ("Merge pull request
#4160"). No implementation existed; no other branch, worktree, pull request, stash or `tests/acceptance/900*` folder
was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to this job's blind
redraft (design: Dogfooding). This folder covers criterion 8 alone.

## What was read

- The issue's title and body (`gh issue view 900`), its comments not; the bodies of #543 (the goto's fields) and,
  through their suites, #539, #542 and #297. The criterion's ID is `scripts/proof-change.mjs`'s `criterionId` of its
  text.
- `node scripts/design-section.mjs --issue 900`: Films and figures on the canvas; Scale and encode (the `match`
  transform); Mark set and columns (`rows_of`, `<id>#<key>`); Control: text; Control: picks on rows and grid focus;
  Camera `camera@1`: goto and edge pan.
- AGENTS.md, GLOSSARY.md, `docs/adr/0001`.
- At the base, for surfaces only: `crates/deep-show/src/fields.rs` (where a text control's field draws: the page's
  right half, `[w/2 + 16, 16, w/2 − 32, 0.6 h]`; a commit by Enter; leaving a committed field writes nothing),
  `picks.rs` (a pick on rows, integer keys, `{set, key}`), `window.rs` (`deep-show screen`), `main.rs`;
  `crates/deep-canvas/src/draw.rs` and `session.rs` (`camera.goto`, its ease, the pan bounds);
  `crates/deep-canvas-marks/src/data.rs` and `story.rs` (columns, `str` columns, scales, encode constants, `rows_of`,
  the closed transform list); `crates/deep-canvas-input/src/text.rs`; the taste suites `539/`, `542/`, `297/` and
  `902-redraft-ac10/`, and `1184/`'s `lane.json`.

## The surface

`deep-show run` (one scenario on stdin, one answer line) and `deep-show screen` (the same scenario with `out`, `t` and
`scale`; the app's window drawn to a PNG), driven through `../542/helpers.ts` (read only): `Script`, `scenario`,
`runShow`, `runScreen`, `scopeView`, `toPanel`, `pngBytes`, `encodeApng`. The scenario is #542's: one panel filling the
reference window, 1512 × 982 points, the scope's virtual clock.

## The scenario

`places.ts` writes one figure, `find-a-place`, a 960 × 600 u page:

| Thing | Where on the page | What it is |
|---|---|---|
| the find box | the page's right half, top: `[496, 16, 448, 360]` | the text control `find` (`max_bytes` 64, one line); deep-show draws its field there at the base, outlined while focused |
| the ranked results | the left half: rows `[32, 72 + 40 (r − 1), 432, 32]` for rank r, on a muted panel `[16, 56, 464, 344]` | `results`, a `rect` mark set over 30 places (`id`, `name_en`, `name_zh`, `aliases`, `label`), with `match {query: find, in: [name_en, name_zh, aliases], mode: contains}`; `labels`, a text set `rows_of: results`, writes each row's `label` over it |
| the card | the right half, bottom: `[496, 392, 448, 192]`, four lines from y 404, 44 u apart | `card`, a text set over 30 places × 4 periods (120 rows: `id`, `place`, `y`, `text`), with `match {query: choose, in: [place], mode: exact}` |
| the pick | | `choose`: `{kind: press, class: document, verb: pick, rows: [results]}` |
| the goto | | `fly`: `{kind: press, class: viewer, verb: camera.goto, goto: {to: choose, ease: 0.4}}` |

The camera is 2D, its target the page's centre (480, 300), `view_width` 1500 u: the page shows whole with margins, and
after the goto to Xi'an's row centre (248, 248) the whole page still shows (the view's half-width is 750 u, its
half-height 487 u).

"chang" folds into `changan长安` for Xi'an's alias "Chang'an · 长安", and the ranking the issue gives (exact, then prefix,
then contains; within a band by the first column of `in` that matched, then the set's order key, then the key) gives,
from this fixture: 1 Changsha, 2 Changchun, 3 Changzhou, 4 Changde (`name_en` starts with it), 5 Xi'an (an alias starts
with it), 6 Nanchang, 7 Yichang (`name_en` contains it). No other place's folded name or alias holds "chang".

The run: present; Tab (the focus in the find box); "c", Enter, "h", Enter, "a", Enter, "n", Enter, "g", Enter, 300 ms a
letter and its commit; 400 ms later a click on rank 5's centre, Xi'an; the 0.4 s goto; a scope read 660 ms after the
click. What each picture shows, and why:

- `find-chang.png` (2×, 300 ms after the fifth commit): the find box holding "chang" and the seven ranked rows; the card
  is empty, since an unpicked pick is an empty query and `empty` is `none`.
- `card-xian.png` (2×, 300 ms after the last scope read, the ease long over): the view centred on Xi'an's row, and the
  card's four Xi'an lines: "Chang'an · Han, 206 BC – AD 220", "Chang'an · Tang, 618–907", "Xi'an · Ming, 1368–1644",
  "Xi'an · Today".
- `type-pick-goto.apng` (1×, 10 frames a second): the window every 100 ms of the scenario's clock, from the first scope
  read to 300 ms after the last; each frame drawn after the calls stamped at or before it.

Before drawing, the run checks by replies, never by a picture: the deep_show is presented with no error; Tab focuses
`find`; each Enter writes exactly one entry, `find` with "c", "ch", "cha", "chan", "chang"; the press and release
together write exactly one, `choose` with `{set: 0, key: [2, 0]}` (Xi'an's id); the scope after the ease has the camera's
target within 0.5 px of Xi'an's row centre.

## Choices

These are this job's, the smallest the criterion needs, where the issue and the design leave them open:

- **The find box** is the text control's own field, drawn where deep-show draws one; the issue names no item for it.
- **Typing is five commits**: a letter and Enter, five times, as criterion 3's "five entries" reads; a text control
  writes an entry only on a commit (Control: text).
- **`rank` counts from 1**: the first result has rank 1. The rows' places come from `rank` through linear scales
  (`row_top`, `row_bottom`, `label_top`; domain [1, 2], `nice: false`), so a rank from 0 puts every row 40 u lower and
  the click misses Xi'an.
- **The query from a pick is its key's first integer**, matched exactly against the folded text of the card's `place`
  column (an `i32`).
- **The goto to a pick** starts on each new entry of that pick control, as a goto to a point control does on a new
  entry, and goes to the picked row's evaluated centre, a `rect` row's box centre.
- **The window draws the panel through the scope's camera**, its target easing as the goto eases at the screen's `t`.
  At the base the window draws a 2D page fitted from the panel's top left and no input moves it; without this the
  recording shows no goto.
- **Drawn text is Latin.** `name_zh` and the Han aliases are matched, never drawn: a result's label is its English
  name with its Latin aliases ("Xi'an (Chang'an)"). At the base a mark set's text rows set in the body face with no
  fallback, and the probe below drew every Han character as a missing-glyph box; that is no part of #900.
- **The session's name** on the agent layer's tab is "Claude Code: find a place", set over `../542/helpers.ts`'s.
- **Columns are inline** (`str`, `i32`, `f32`), not a table asset: the issue's "table" names the data, not its storage.
- **`requires.modules`** is `input` and `data`: the match is the data module's.
- **The pictures' names** and the recording's form (an animated PNG, as #539's and #542's) are this job's.

## Proven on the base

A probe, run once at the base through this folder's `places.ts` (a scratch test file, deleted after): the same
document with the parts the base lacks taken out (no `match` transforms and no `fly`; the results cut to the seven
rows above with a static `rank` 1 to 7, the card to Xi'an's four lines), and the same calls. It was presented with no
issue; Tab focused `find`; the five Enters wrote `find` "c" to "chang", one entry each; the click on rank 5's centre
wrote one `choose` entry `{set: 0, key: [2, 0]}`; the camera didn't move (the base has no goto in `deep-show`); and
`screen` drew a 3024 × 1964 window showing the field holding "chang", the seven rows in rank order with their labels
inside them, and the card's four lines. Looked at: the window drew the page fitted from the panel's top left, not
through the camera's 1500 u view, as the base draws every 2D panel. The click also put the label row under it in
`state.selection`, which nothing here reads.

## The taste call

`tests/acceptance/900-redraft-ac8/TASTE.json`, written by whoever records the call after the pictures are attached to
the PR and shown in the session:

```json
{"issue": 900, "criterion": "#900.76102d4f", "verdict": "looks_right", "who": "…", "when": "<ISO 8601>",
 "screenshots": {"find-chang.png": "<sha256>", "card-xian.png": "<sha256>", "type-pick-goto.apng": "<sha256>"},
 "note": "…", "maker": {"agent": {"model": null, "session": null}}}
```

No record: `INCONCLUSIVE:`, listing the files and their hashes. A record naming other hashes: `INCONCLUSIVE:`, naming
each file. `looks_wrong` on these hashes: fails, quoting the note. `looks_right` on exactly these hashes: passes. Every
picture is re-encoded so the same pixels give the same bytes. No agent records a call it wasn't given; this job wrote
none.

## Run it

```sh
npm ci --no-audit --no-fund    # once, if node_modules is missing
PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  npx vitest run --root tests/acceptance/900-redraft-ac8 --no-file-parallelism --testTimeout=3600000
npx tsc --noEmit -p tests/acceptance/900-redraft-ac8
rm -rf tests/acceptance/900-redraft-ac8/node_modules
```

The file builds `deep-show` once (`cargo build --locked --bin deep-show`, honoring `CARGO_TARGET_DIR`) and copies it
out; it starts no process but cargo and `deep-show`, each waited for. Off macOS `screen` answers
`unsupported_platform`, which is `INCONCLUSIVE:`. Evidence stores are temporary; the run writes only
`docs/evidence/900-redraft-ac8/`. The folder runs alone (`lane.json`).

## Files

- `ac8-shown.test.ts`: the check run.
- `places.ts`: the 30 places, the 120 card lines and the document.
- `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt` (the run at the base).

`BASE-FAILURE.txt`: the one test fails at its first reply, the presentation, refused with `bad_transform` at
`items/card/params/transforms/0`: the base's transform list is closed to periods, standing, reveal and emphasis. It
fails because `match` is missing, before any picture is drawn.
