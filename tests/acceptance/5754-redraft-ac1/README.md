# Blind redraft of #5754's criterion: `film2d` draws the document the export draws

Written blind, from issue #5754 and base commit `85e6785c48`, by a job that never saw an implementation, branch, PR
or session for #5754 other than the first blind draft (`tests/acceptance/5754/`). The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a further blind redraft (design: Dogfooding).

## Why a redraft

The first draft compares each print@1 look's export of the shared scene with `deep-gpu`'s `film2d` of the scene's raw
2D film, whose `id` is `scene-152-2d`. The export draws a different document: the one the hub holds.

- The test presents the film under handle `DOC.a` (`../501/helpers.ts`, `present`), and the hub stamps it with the
  record's ID in lower case (`crates/deep-show/src/hub.rs`, "A doc ID is the record's ULID; the document holds it in
  lower case", the `stamp(` call) through `deep_canvas::show::stamp` (`crates/deep-canvas/src/show.rs`), which sets
  `id` to that ID and drops the payload's own.
- `deep_canvas::document::seed` (`crates/deep-canvas/src/document/mod.rs`) is the document's `seed` member, else
  FNV-1a-64 of its `id`. The scene names no `seed`.
- The export's print finish is seeded by it (`crates/deep-show/src/export/reuse.rs`, `print::frame(&p, seed, …)`),
  and so is `film2d`'s (`crates/deep-gpu-layer/src/film.rs`, `let seed = deep_canvas::document::seed(&doc)`).

So with the raw `id` the two frames place grain, dust, plate jitter and weave differently even where the drawing is
the same, and a grainy look can fail the floor for no fault of the export. The canvas's frame of what the export
draws is `film2d` of the film with `id` set to `DOC.a` lower-cased. This redraft gives `film2d` that document, for the
look frames and the masks alike, and changes nothing else.

The dispute also cited `crates/deep-canvas/src/main.rs` (`value.insert("id", handle.id())`): at the base that line
reports a parsed handle's ID in the grammar checker's reply; it doesn't stamp a document. The stamp is `show.rs`'s.

## What was read

Issue #5754 and its comment; the first draft's files; `tests/acceptance/5661-redraft-ac2/README.md` for the form and
the range's arithmetic; `../5661/helpers.ts`, `../501/helpers.ts` (`DOC`, `present`), `../3890/helpers.ts`
(`film2d`, `SCENE`); at the base, the code named above. `node scripts/design-section.mjs --issue 5754` prints no
section: #5754 links none.

## Run it

The test imports `../5661/helpers.ts` and `../501/helpers.ts`, so it runs in a tree that holds those folders.

```sh
npm ci   # once, under scripts/lease, if node_modules is missing
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5754-redraft-ac1 --no-file-parallelism --testTimeout=3600000
npx tsc -p tests/acceptance/5754-redraft-ac1/tsconfig.json
```

It builds a debug `deep-show` (`--no-default-features --features full`) and a debug `deep-gpu`; both honour
`CARGO_TARGET_DIR`. The folder runs alone by its own `lane.json`: it runs the print pass on the machine's GPU and draws
fourteen 1080p frames each side. A run that finds no GPU for the print pass fails `INCONCLUSIVE:`, never passing.

## Files and criteria

| Criterion | File | Test | Fails at the base on |
|---|---|---|---|
| `#5754.21fde2cb` | `scene-export.test.ts` | each print@1 look's export of the shared scene's frame 30 at 30 fps matches the canvas's `film2d` frame of the document as the hub holds it within the export's standard floor where a shape in an unseparated role lies over an ink | the export draws a path with both a fill and a stroke in its stroke role's color, so the mill's foot shows ink where `film2d` shows paper |

`twins.json` names `fill_in_stroke_color` for the criterion: an export that dresses items by the print look but still
paints a filled and stroked path's fill in its stroke role's color. Its `lines.json` is the implementing session's.

## The surface

The first draft's, unchanged but for `film2d`'s document: frame 30 at 30 fps (`film2d` with `fps: 30, from: 30,
frames: 1, capture: [30]`; the export with `frame_rate: [30, 1]` and `range: ["60f", "62f"]`); the region where an
item of an unseparated role later in z-order than the first ink lies over the inks, less a 3 px edge, at least 2,000
pixels a look; PSNR-Y 40 dB, the export's `standard` floor, over that region only.

## At the base

Not run here: this job may not build. At the base the test should fail as the first draft's does, each look reading
under 40 dB where the mill's foot exports as ink.
