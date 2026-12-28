# #1938.f19b61dd, blind redraft a: text under 4.5:1

Criterion `#1938.f19b61dd` (issue #1938, criterion 1): "Each loop check fires on its planted fault with its code and a fix
as patch ops, and its clean twin passes", over nine planted faults. This redraft covers only **text under 4.5:1**, the
`render.contrast` check, held to the WCAG 2 contrast ratio as the oracle.

## What was read

- Issue #1938, live (`gh issue view 1938`): its Scope, the `render.contrast {text: wcag | apca = wcag, min: 4.5,
  subject_ratio: f32 = 1.5}` field and the two criteria. The criterion ID is the first eight hex digits of the SHA-256 of
  the criterion's text, whitespace folded.
- The design sections it links, printed one by one with `node scripts/design-section.mjs docs/<doc>#<anchor>` because the
  issue is closed and `--issue 1938` reads only open issues: Document check, Check input: loop kinds, Render-back and
  Patch. From them: each code kind returns numbers, the IDs that fail and a fix as patch ops; contrast reads pixels on
  one machine; a `set` op is `{id, path, value}` and the ops are a closed list.
- `AGENTS.md`.
- Base code, only to find the surfaces: `crates/deep-show/src/pixels.rs` (a 2D revision's frames are drawn by the CPU
  raster in the document's own look, its ground from the look's `ground` role), `crates/deep-show/src/verdict.rs` (a
  requirement row's `result`, `issues` with `check`, `code`, `ids` and `fix_ops`, and `results`), the loop module's
  registration and `render.contrast` in `crates/deep-canvas-loop/src/` (the check's readings name the text `item` and
  its `ratio`; the base's planted wrong program `contrast_min_3`), and the `planted` path in `crates/deep-show/src/main.rs`.
- For conventions only: `tests/acceptance/466-redraft-ac6/` (the `deep-show run` scenario, a look@1 in the evidence store)
  and `tests/acceptance/1941/helpers.ts` (a board document with a text@1 in a role).

## The surface

`deep-show run`, built by the test with `cargo build --locked --bin deep-show --no-default-features --features full` and
copied out of `target/`. One scenario per test: the board stored as revision 0, one claim of an agent's with one
requirement `{kind: 'render.contrast'}` (the design's defaults, `text: wcag`, `min: 4.5`), and one `verdict` call. The
test reads that requirement's row. A 2D board draws on the CPU, so no GPU is needed.

## The fixture

A look@1 written by the test into the evidence store (`signage-look`), so no expected value depends on a look the base
ships: a white `ground` (`#ffffff`), `ink` `#1b1d22`, `muted` `#888888` and `quiet` `#707070`. One 480 x 160 board in that
look holding one text@1, the sign line `platform-sign` ("Trains leave from here", body font at 36 u, no number or number word, so honest numbers raises
nothing), on the ground.

- The planted fault: the line's fill in `muted`. By WCAG 2 on white: 3.54:1, under 4.5:1 and over 3:1.
- Its clean twin: the same board with the line in `quiet`. By WCAG 2 on white: 4.95:1, over 4.5:1 and under 7:1.

The test works out each ratio itself, by WCAG 2's relative luminance (sRGB decoded, BT.709 weights) and
`(L1 + 0.05) / (L2 + 0.05)`, from the look's colors.

## What each test asserts

1. `#1938.f19b61dd a sign line at 3.54:1 on its ground fails render.contrast, naming it with a code and a fix as patch ops to a role past 4.5:1`:
   the row is `FAIL`; the check's reading for the line has the WCAG 2 ratio of its fill on the ground (to 2 decimals);
   one error from `render.contrast` names `platform-sign` in its `ids`, carries a code, and carries `fix_ops`, each an op
   of the design's closed list, at least one a `set` on `platform-sign` whose value is a role of the look that reads at
   least 4.5:1 on the ground by WCAG 2.
2. `#1938.f19b61dd the sign line's clean twin at 4.95:1 on the same ground passes render.contrast at its WCAG 2 ratio`:
   no error or warning, the row is `PASS`, and the reading for the line has its WCAG 2 ratio.

## Wrong programs it fails

- `contrast_min_3` (in `twins.json`): the base's own planted wrong program, text held to 3:1. The twin's `lines.json`
  switches on the branch the base takes when the proof surface plants that name. The 3.54:1 line then passes: test 1
  fails.
- A check that never fires, or fires with no fix as patch ops, or with a fix to a role under 4.5:1: test 1 fails.
- A check that fires past 4.5:1, or holds text to 7:1: test 2 fails.
- A ratio read other than by WCAG 2: with no sRGB decode (1.80:1 for the fault), a 2.2 power (3.49:1 and 4.91:1) or no
  0.05 flare (4.06:1): the ratio assertions fail.
