# #504 AC7, blind redraft b: the three-option color variant set

Criterion `#504.94ba2936`, as issue #504 states it:

> A view-class choice bound to a three-option color variant set recolors the case on each pick while the saved
> document's hash stays the same, and a document-class one with entries at 2, 4 and 6 s exports a film that shows each
> color in turn from those times

## What was read

- Issue #504, live (`gh issue view 504 --repo windoliver/deepbuild`).
- The design sections it links, by anchor (the issue is closed, so `--issue 504` is BLOCKED; each was printed with
  `node scripts/design-section.mjs <doc>#<anchor>`): Variant, Control, `start_on` and `switch`, Scope and input classes
  (docs/canvas-primitives.md), and Control and input track, Films and figures on the canvas (docs/technical-design.md).
- `AGENTS.md`.
- At the base `fe2f7046074b4aa8edf7c5f282db5f744ea97037`, only to find the surfaces: `deep-show run`'s scenario and
  its `deep_show`, `input`, `view`, `revisions` and `export` calls, the shape of a document's `variants` and a
  control's `variant` and `class`, and the clean look the hub draws with. Conventions (the process table, the
  evidence store, PNG decoding) come from suites 506, 1042, 1184 and 501; `decodePng` is imported from suite 424.

The expected values come from the issue and the design: a choice with a `variant` set applies the option picked, in
class view as the viewer's session choice, which never edits the document, and in class document from the input
track, so a film shows each option in turn; with no choice, nothing applies (Variant, Control). A control's value is
the last input-track entry at or before `t`.

## The surfaces driven

One `deep-show run` scenario per test (`cargo build --locked --bin deep-show --no-default-features --features full`,
built once per file and copied out of `target/`), on the hub's virtual clock, with one agent session and one panel
`main` of 320 x 240 showing the document:

- `deep_show` from the agent's session: the document, presented with no error.
- `input` with `{type: "control", control: "color", value}`: a pick of one option through the choice's own value.
- `view` on the panel: the view drawn by render-back, a PNG in the evidence store.
- `revisions` of the document: each saved revision and its hash.
- `export` with `video: {codec: "png_seq"}` and `frame_rate: [10, 1]`: the whole 8 s film, one PNG per frame.

## The fixture

`caseDoc(class)` in `helpers.ts`: a 320 x 240 2D figure with an orthographic camera and one `rect@1` item, `case`,
at (80, 60) of 160 x 120, filled in the look role `muted`. Its variant set `color` has three options, `red`, `green`
and `blue`, each one `set` op on `items/case/params/paint/fill/role` to `term_bright_red`, `term_bright_green` or
`term_bright_blue`, and no default. Its one control `color` is a `choice` with `variant: "color"` and the class the
test names. The colors expected are those roles' colors in the light theme of the shipped clean look, read at test time
from `crates/deep-canvas-marks/looks/clean.json`, the file the hub's look is built from. A picture's case is judged on
every pixel at least 8 u inside its edges, within 2 codes of the expected color.

## What each test asserts

`color-variant-set.test.ts`:

1. `#504.94ba2936 a view-class choice bound to a three-option color variant set recolors the case on each pick while
   the saved document's hash stays the same`: the case is presented; before any pick the view shows the case in
   `muted` (the fixture's guard); then for `red`, `green` and `blue` in turn, the pick is taken, the next view shows the
   case in that option's color, and `revisions` lists the same revision hashes as before any pick.
2. `#504.94ba2936 a document-class choice with entries at 2, 4 and 6 s exports a film that shows each color in turn
   from those times`: picks of `red`, `green` and `blue` at 2, 4 and 6 s on the clock each append one entry at that
   time (the fixture's guard), and the export holds 80 frames: frames 0 to 19 show the case in `muted`, 20 to 39 in red,
   40 to 59 in green and 60 to 79 in blue.

## Wrong programs they fail

- A view-class pick that doesn't recolor the view, or applies another option's patch: test 1's view check.
- A view-class pick written into the document as a revision (a new revision or a changed hash): test 1's revisions
  check.
- An export that ignores the input track (the case stays `muted`), draws every frame with the last entry's choice,
  applies a pick before its entry's time, or reads session state in place of the track: test 2's frame checks.

The issue names no planted fault for this criterion, so the suite has no `twins.json`. The base does ship two wrong
programs a `deep-show run` scenario's `planted` turns on, `variant_pick_writes_revision` and
`variant_export_final_choice`; a one-off copy of this suite that passed each as `planted` (not kept; see
`BASE-RUN.txt`) failed test 1 on the first (each pick added a revision, and the view kept the case `muted`) and test 2
on the second (frames 20 to 59 showed blue), and passed the other test each time.

## How it runs

`lane.json`: alone, since the file builds deep-show with cargo and runs it from a copy out of `target/`; the file is
slow (the build). Run it as `node scripts/throttle.mjs test --wait 60 -- npx vitest run --root
tests/acceptance/504-redraft-ac7b`, after `scripts/lease npm ci` in a fresh worktree. `BASE-RUN.txt` holds one run at
the base.
