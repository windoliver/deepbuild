# Blind redraft b of #1938.f19b61dd: text under 4.5:1

Criterion `#1938.f19b61dd`: "Each loop check fires on its planted fault with its code and a fix as patch ops, and its
clean twin passes: …, text under 4.5:1, …". This redraft covers only the text-under-4.5:1 check, render.contrast, held
against the WCAG 2 contrast ratio as the criterion's oracle. It was written blind, from the issue, the design and the
base commit `fe2f7046` (main), by a job that saw no plan, diff, pull request or notes on this work.

## What was read

- Issue #1938, live: its scope, its Fields (`render.contrast {text: wcag | apca = wcag, min: 4.5, subject_ratio: f32 =
  1.5}`), both criteria, the Proof line and the Oracle line. Its one comment points at a pull request, which was not
  opened.
- The design sections it links: canvas primitives' Check input: loop kinds (each code kind returns numbers, the pixels
  or item IDs that fail, and a fix as patch ops; contrast reads pixels on one machine), Render-back (snapshots kept by
  hash; a 3D frame draws in the look its document names, or in the session's roles when it names none), Patch (the
  closed op list), and the opening of The closed function list; the technical design's Document check.
- `AGENTS.md`.
- At the base, only to find the surfaces: `crates/deep-canvas-loop/src/contrast.rs` and `lib.rs` (the kind, and its
  planted `contrast_min_3`, read from the check input's `planted`), `crates/deep-canvas-loop/src/fixtures.rs` (the
  kit's own label fixtures, a `muted` label and an `ink` twin; the fixture here is the same idea, written here),
  `crates/deep-show/src/main.rs` (the scenario's `planted`), `verdict.rs` (where the hub puts it in the check's input,
  and a pixel row's BLOCKED and INCONCLUSIVE), `pixels.rs`, `ask.rs` and `probe.rs` (render-back's snapshot PNG in the
  evidence store), `scene3d/look.rs` and `hub/shipped_look.rs` (a 3D document naming no look draws in the session's
  roles, the shipped clean look), and `crates/deep-canvas-scene3d/src/scene/rest.rs` (`mark.text@1`'s params).
- Conventions only: `tests/acceptance/1941/helpers.ts` (the scenario's process table, sessions, calls and verdict
  rows), `466-redraft-ac6/helpers.ts`, `464/helpers.ts` (PNG decoding), `424/tsconfig.json`, and `1447-redraft-a`
  (a twins.json naming a planted program).
- Not read: any `tests/acceptance/1938*` folder, issues #5472 and #5664, PR #5648, any other branch, any commit after
  the base.

## The oracle

The WCAG 2 contrast ratio: each sRGB channel `c = C / 255` is made linear as `c / 12.92` when `c ≤ 0.03928`, else
`((c + 0.055) / 1.055)^2.4`; the relative luminance is `L = 0.2126 R + 0.7152 G + 0.0722 B`; the ratio is
`(L_lighter + 0.05) / (L_darker + 0.05)`. It is read off render-back's snapshot of the same revision, drawn on the same
machine: the ground is the frame's most common color, and the ink is the most common color among the pixels that are
not the ground (a glyph's interior, at least 50 px), so the edge pixels blended toward the ground never count. That
reading decides what the check must say: under 4.5:1 it fails, at 4.5:1 or more it passes.

## Surfaces

`deep-show run`, built by the test with `cargo build --locked --bin deep-show --no-default-features --features full`
and copied out of `target/`: one scenario line in, one answer line out. A scenario holds the stored documents (each
opened as revision 0), agent alpha's session, the process table, a claim of alpha's per document with one requirement
`{kind: "render.contrast"}` (the design's defaults: wcag, min 4.5), and the calls:

- `render_back` of a revision: `{outcome: presented, rev, snapshots: [{sha256, w, h}]}`, the PNG in the evidence store;
- `verdict` of a claim: the requirement's row, its `result` and its `issues` (`code`, `severity`, `ids`, `path`, and
  the fix as patch ops in `fix_ops`, or in `fix` as a list or `{ops}`);
- `deep_show` with a `patch` from alpha's session, on revision 0;
- the scenario's `planted`, which the hub puts in the check's input, for the base's wrong program `contrast_min_3`.

## The fixture

A 3D `figure` document of 320 × 240 px in alpha's writer layer: a perspective camera at (0, 0, 5) looking at the origin,
and one `mark.text@1` label, "Lens 35 mm" at 32 px. The planted fault fills it with the role `muted`; its clean twin
with `ink`. It names no look, so it draws in the session's roles, the clean look the base ships; their colors are read
from the drawn pixels at test time, never written down here.

## The tests

`contrast.test.ts`:

| Test | Asserts |
| --- | --- |
| `#1938.f19b61dd a label the WCAG 2 ratio reads under 4.5:1 fails render.contrast with a code, naming it, and a fix as patch ops that brings it to 4.5:1 or more, and its clean twin at 4.5:1 or more passes` | The muted label reads under 4.5:1 and the ink label 4.5:1 or more by the oracle. The muted label's row is FAIL with an error that has a code, names the label (in `ids` or its `path`) and carries a fix of patch ops from the closed list, one of them on the label; the ink label's row is PASS raising no error or warning. The fix, sent as alpha's patch on revision 0, is applied, and render-back of revision 1 reads 4.5:1 or more by the oracle. |
| `#1938.f19b61dd the planted contrast_min_3, which holds text to 3:1, passes a label the WCAG 2 ratio reads between 3:1 and 4.5:1, so render.contrast misses text under 4.5:1` | With `planted: contrast_min_3`, the muted label reads between 3:1 and 4.5:1 by the oracle, and the first test's judge of the fault (FAIL, a coded error naming the label, a fix as patch ops) finds something wrong with the row. |

A row BLOCKED or INCONCLUSIVE for want of a GPU (`gpu_unavailable`, `unsupported_platform`, `software_adapter`), a
render-back refused for it, or a machine other than macOS, fails the test as INCONCLUSIVE, never passes it.

The second test needs the session's `muted` role to read between 3:1 and 4.5:1 on its ground, where `contrast_min_3`
and the criterion disagree; it measures that and fails saying so if the shipped look moves it.

## Wrong programs it fails

- a check that passes the muted label, or fails the ink label;
- one that fails the muted label with no code, without naming the label, or with no fix as patch ops;
- one whose fix leaves the label under 4.5:1 by the WCAG 2 ratio, or isn't a patch alpha can apply;
- `contrast_min_3` (`twins.json`), the base's planted program, which holds text to 3:1.

## Run

```sh
scripts/lease npm ci   # once, in a fresh worktree
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1938-redraft-contrast-b
```

`BASE-RUN.txt` holds one run at the base.
