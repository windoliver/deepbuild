# Blind redraft a of #504's AC7: the color variant set

Criterion `#504.94ba2936`: "A view-class choice bound to a three-option color variant set recolors the case on each
pick while the saved document's hash stays the same, and a document-class one with entries at 2, 4 and 6 s exports a
film that shows each color in turn from those times."

Written by a job that saw only the issue, the design and the base commit `fe2f7046` (main). It never saw an
implementation plan, a diff, a pull request, anyone's notes on this work, or an earlier draft of this suite.

## What was read

- Issue #504, live: its scope, the Variant and `start_on` and `switch` fields, and criterion 7.
- `docs/canvas-primitives.md`: Variant ("with no choice, nothing applies"; "the choice lives in session state, on the
  input track through a document-class choice"), Control (`variant: variant set`, "its class is view unless set"; "in
  class view as the viewer's session choice, which never edits the document, and in class document from the input
  track, so a film can show each option in turn"), Scope and input classes, Paint (fills name roles, never a literal
  color), Look `look@1`.
- `docs/technical-design.md`: Control and input track; Films and figures on the canvas (Interactive figures, Export).
- At the base, only to find the surfaces: `crates/deep-show/src/main.rs` (the scenario and its `clock`, the `input`,
  `view`, `read` and `export` calls), `input.rs` (a `control` event goes to the document's own control), `played.rs`
  and `crates/deep-canvas/src/document/variants.rs` (the shape of `variants` and of a control's `variant`),
  `shared/calls.rs` (`read`'s `hash`), `export.rs` (`png_seq`), and the shipped clean look's role names. Conventions
  (the process table, the evidence store, the PNG reader) follow `tests/acceptance/501/helpers.ts`.

## The surface it drives

`deep-show run`, built by the test with `scripts/lease cargo build --locked --bin deep-show --no-default-features
--features full` and copied out of `target/`. One scenario on stdin per test, on a clock (`refresh_hz` 60, no lead), so
each call arrives at its `at` in flicks:

- `deep show` from your shell presents the document in panel `main`;
- `input` with `{type: "control", control: "paint", value: <option>}` picks an option of the document's own choice;
- `view` draws the panel's view by render-back into the evidence store;
- `read` answers the saved revision with its `hash`;
- `export` with `video: {codec: "png_seq"}` and `frame_rate: [8, 1]` writes the film's frames as PNGs.

## The fixture

A 160 × 90 film, 8 s at 8 fps, drawn by a 2D camera at its own size: a case (`rect@1`, 60 × 60 u) whose written fill
is the role `divider`, and four 25 × 25 u swatches, one each of `divider`, `ink`, `muted` and `focus`. The variant set
`color` has three options and no default, each a patch setting the case's fill role: `dark` → `ink`, `grey` →
`muted`, `blue` → `focus`. The choice `paint` names the set, with `class: view` in the first test and `class:
document` in the second.

The expected color of the case is never written down: it is the color the same frame draws for the picked option's
role, read from that role's swatch, so the look's role colors come from the base at test time.

## What each test asserts

1. `#504.94ba2936 a view-class choice recolors the case on each pick while read gives the saved document's hash
   unchanged`: `read` gives the hash before any pick; after each of the three picks, the panel's `view` shows the case
   in the picked option's swatch color and in a color other than before the pick, and `read` gives the same hash.
2. `#504.94ba2936 a document-class choice with entries at 2, 4 and 6 s exports a film showing each color in turn from
   those times`: picks of `dark`, `grey` and `blue` arrive at 2, 4 and 6 s and each appends one entry at its time; the
   png_seq export has 64 frames; frames 0–15 show the written `divider`, 16–31 `ink`, 32–47 `muted` and 48–63
   `focus`, each read against its swatch in the same frame, and the case changes color at frames 16, 32 and 48.

## Wrong programs it fails

- A view pick that never reaches the drawn frame: the case keeps `divider` (test 1).
- A view pick written into the document as a revision: `read`'s hash changes (test 1).
- An export that ignores the input track, or applies one option over the whole film (the last entry's, say): frames
  16–47 show the wrong color (test 2).
- An export that applies an entry before its time, or the first pick from frame 0: frames 0–15 are not `divider` (test
  2).

The issue names no planted fault for this criterion, so there is no `twins.json`. The base has two planted values
that match the second and third wrong programs, `variant_pick_writes_revision` and `variant_export_final_choice`.
A temporary copy of this suite ran once with each, and each failed its test as listed in `BASE-RUN.txt`.

## Run it

```sh
scripts/lease npm ci   # once in a fresh worktree
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/504-redraft-ac7a
```

`lane.json` runs it alone: it builds deep-show and its export draws each frame on the GPU.
