# Acceptance test for #6297, criterion 3, drafted again: the canvas kit draws the same pixels as before

It proves that each of the canvas kit's 217 documents draws, at five times over its span, the pixels it drew at commit
`fcc6b33961`. A blind job drafted it from the issue, the design and that commit's tree. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft (design: Dogfooding).

| Criterion | Test file |
| --- | --- |
| `#6297.812b10af`: "Every document of the canvas kit draws the same pixels as before." | `kit-pixels.test.ts`: the criterion and its planted twin |

## What was read

- The brief of this redraft, issue #6297, `AGENTS.md`, `GLOSSARY.md`.
- `docs/technical-design.md`: Dogfooding; Criteria to tests; Wrong programs; the canvas conformance kit.
  `docs/canvas-primitives.md`: a document's `seed`. `docs/adr/0155`.
- At the base commit, for call shapes only: `crates/deep-show/src`, the 3D renderer's `rays.rs`,
  `scripts/canvas-kit.mjs`, `scripts/lanes-lists.mjs`, and the suites 467, 535, 1051, 1986, 2386-redraft-ac6-hashes,
  3083 and 4372.

The first draft (`tests/acceptance/6297`), `reports/`, the git history, other branches, worktrees, pull requests and
sessions were not opened.

## What "before" is

"Before" is what commit `fcc6b33961fa672f84db010527e2a74d659bf8bb` draws. That commit holds #6297's own change and
`docs/adr/0155` (every picture draws what the check expanded). The ADR changed on purpose what some of these documents
draw, so a record from an older commit doesn't hold.

`base-pixels.json` is the record: the commit, the machine, and one document a line. Without it both tests fail with
`BLOCKED: …`. A document's line says:

- `by`: how the document is drawn. `session`: a session shows it with `deep_show`, then `eval` reads its pictures.
  `hub`: a session couldn't show it at the base, so the hub holds it from the start and `eval` reads its pictures there.
- `refused`: the codes that kept a session from showing it. They are for the reader; the test doesn't compare them.
- `draws`: the pictures at 0, ¼, ½, ¾ and the whole of the span, or one entry when all five are the same. A picture is
  its size and the SHA-256 of its pixels, its size and color when it holds one flat color, or `nothing` when none came.

The record holds 217 documents. 195 of them draw 975 pictures, and 22 draw nothing. 19 documents move over their span.

The canvas kit lists 221 fixtures: 209 are a document, 8 are a script of calls that holds one, and 4 hold none, so
there is nothing to draw: `clean-rebuild-fuzz.scene`, `patch-fuzz.scene`, `repair-loop.scene`, `agent-decision.scene`.

## What fails

- A document whose picture differs at any of the five times.
- A document the canvas kit no longer holds.
- A document that drew through a session at the base and that a session now refuses, since it then draws nothing.

The failure names every such document, with what the base drew, what this program draws and, for a refusal, its codes.
A document the canvas kit gains later isn't judged.

## Documents whose picture proves little

101 documents draw content. The other 116 are held to what the base drew too, but that says little about them.

**One flat color, though a session shows them (14).** Twelve are a white page. In `loop-exposure-clean.figure` a lit
plate fills the view in one gray (`#777777`), and in `loop-exposure-clipped.figure` the same plate burns out to white.

- logic: `counter.board`, `logic-tuning.figure`, `logic-provenance-hash-mismatch.figure`,
  `logic-provenance-old-key.figure`, `logic-provenance-carried-receipt.figure`
- look: `finish.board`
- scene3d: `loop-exposure-clipped.figure`, `loop-exposure-clean.figure`, `lights.figure`
- motion: `sound-lock-off-palette.film`, `score-check-unread.film`
- framework: `code-unknown-kind.board`, `code-migrated.board`, `code-pack-missing.board`

**One flat color, and refused by a session (80).** The canvas kit keeps most of them for a code the check must report.
Drawn from the hub's copy, each is a white page.

- geo: `geo-flat-cone.figure`, `geo-torn-shapes.figure`
- logic: `logic-determinism.figure`, `logic-budget.figure`, `world-cells_camera_anchor.figure`,
  `world-cells_hysteresis.figure`, `world-cells_cap.figure`
- motion: `score-pad-too-low.film`, `score-note-too-long.film`, `score-unknown-source.film`,
  `score-unknown-preset.film`, `score-unknown-instrument.film`, `score-bad-pitch.film`, `score-time-unresolved.film`,
  `score-bad-duration.film`, `score-bad-loop.film`
- net: `net-rollback.figure`, `net-desync.figure`, `net-budget.figure`, `net-feel.figure`
- framework: `code-unknown-field.board`, `code-kind-too-new.board`, `code-module-missing.board`,
  `code-out-of-range.board`, `code-ref-unresolved.board`, `code-cycle.board`, `code-bad-unit.board`,
  `code-bad-path.board`, `code-bad-handle.board`, `code-bad-id.board`, `code-bad-time.board`,
  `code-status-color-unbound.board`, `code-not-your-layer.scene`, `code-stale-base.scene`, `code-undo-conflict.scene`,
  `code-over-quota.scene`, `code-too-large.scene`, `code-record-view.scene`, `code-over-budget.scene`,
  `text-bad-format.board`, `text-format-notation.board`, `marks2d-bad-paint.board`, `marks2d-role-unresolved.board`,
  `marks2d-gradient-kind.board`, `marks2d-gradient-stops.board`, `marks2d-bad-path-data.board`,
  `marks2d-mask-r2.board`, `marks2d-mask-depth.board`, `marks2d-mask-writer.board`, `marks2d-bad-asset.board`,
  `marks2d-alt-missing.board`, `marks2d-bad-column.board`, `marks2d-asset-missing.board`,
  `marks2d-bad-transform.board`, `marks2d-log-domain.board`, `marks2d-scale-type.board`, `marks2d-bad-scale.board`,
  `marks2d-bad-encode.board`, `marks2d-key-not-unique.board`, `marks2d-bad-axis.board`, `marks2d-bad-doc.board`,
  `marks2d-relation-cycle.board`, `motion-bad-interp.board`, `motion-bad-space.board`, `motion-bad-type.board`,
  `code-bad-rate.board`, `motion-bad-marker-kind.board`, `motion-marker-order.board`, `motion-waits-for-class.board`,
  `motion-too-many-paths.board`, `motion-time-unresolved.board`, `motion-placement-cycle.board`,
  `motion-transition-kind.board`, `motion-transition-gap.board`, `motion-occurrence-undeclared.board`,
  `motion-film-motion-missed.board`, `motion-cue-overlap.board`, `record-salience-duplicate-id.board`,
  `sheet-sheet-does-not-fit.board`, `sheet-sheet-highlight-outside.board`

**Nothing at all (22).** Twelve are 3D documents that name no camera. The other ten hold a fault the drawing itself
refuses, such as a mesh that can't be read or a brush of no density.

- effects: `paint-onto-a-camera.figure`, `paint-density-zero.figure`, `paint-size-1024.figure`,
  `paint-stamps-no-list.figure`, `paint-shape-unknown.figure`, `paint-shape-shrinking.figure`
- scene3d: `shading-unreadable.figure`, `shading-quad-ratio.figure`, `shading-uv.figure`, `arrangement.figure`,
  `slabs-too-deep.figure`
- media: `mix-loud.board`, `mix-rowless.board`, `reverb.board`
- physics: `late-joint.board`, `character-course.board`, `vehicle-lap.board`
- popup: `popup-tent.figure`, `popup-one-page.figure`
- framework: `motion-arrange-unsatisfied.figure`, `motion-relation-missed.figure`, `motion-relation-count.figure`

A flat picture is recorded by its color, not by a hash, so that a reader sees it. The test fails when its color or size
changes, when a mark appears on it, or when it is no longer drawn. It can't tell that a white page lacks what it should
show. A document that draws nothing must go on drawing nothing.

**Refused by a session, with content (33).** They draw content from the hub's copy and count like any other document.
Seventeen of the eighteen from effects draw the same plain box, so their pictures say nothing about the effect itself.

- building: `opening-crosses-junction.figure`, `opening-near-end.figure`, `zone-open.figure`,
  `stair-riser-too-tall.figure`
- effects: `group-cycle.figure`, `group-depth.figure`, `group-socket.figure`, `same-machine-check.figure`,
  `composed-in-core-view.figure`, `live-only-material.figure`, `scattered-write.figure`,
  `tint-operator-status-color.figure`, `tint-cost-understated.figure`, `tint-operator-cycle.figure`,
  `tint-operator-limit.figure`, `tint-operator-source.figure`, `tint-operator-type.figure`,
  `tint-operator-unbounded.figure`, `tint-operator-unknown-op.figure`, `tint-op-octaves-cap.figure`,
  `tint-op-ramp-stops-cap.figure`, `tint-operator-value.figure`
- export: `export-glow.film`, `export-spring.film`, `export-status.film`
- scene3d: `rest-no-support.figure`
- vector: `formula.figure`, `paint.figure`
- framework: `code-number-unsourced.board`, `code-bound-typed-over.board`, `text-status-slot-kind.board`,
  `text-status-too-small.board`, `graph-layout-relayout-needed.board`

## The planted twin

`stuck-show.ts` stands in front of `deep-show`. It asks the real program for the first frame whatever time the test
names, and takes one document off the canvas kit's list. #6297 reads a run's arrays in place where they were copied for
every step, and the likely wrong program there draws another step than the one asked for. The same comparison must name
the 19 documents that move and the lost one, and no other.

Checked once, outside the suite: one item moved by 1 px on `board.board` (marks2d), and one by 0.02 in `stack.figure`
(scene3d) and in the refused `opening-near-end.figure` (building). Each time the comparison named that document alone.

## Run

```sh
export PATH="/opt/homebrew/opt/rustup/bin:$PATH" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1
node scripts/throttle.mjs test --wait 60 -- scripts/lease node node_modules/vitest/vitest.mjs run \
  --root tests/acceptance/6297-redraft-ac3 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/6297-redraft-ac3/tsconfig.json
```

The suite builds `deep-show` once with 535's `prebuild(['full'])`. Each test then takes 15 to 20 seconds.
`BASE-RUN.txt` is the run at the base commit: both tests pass.

`record-base.ts` wrote the record, in a checkout of the base commit with its `deep-show` built:

```sh
node tests/acceptance/6297-redraft-ac3/record-base.ts target/debug/deep-show
```

## What this job chose, and why

- **Five times over the span.** At time 0 a program that reads another step than the one asked for still looks right. A
  document that names no span is drawn over one second.
- **A session first, the hub's copy second.** A session fills in what the hub's copy lacks: `readers.board` (logic) and
  `stored-paint.figure` (vector) draw something else from the hub's copy. A document a session refuses can only be drawn
  from the hub's copy, and 33 of those 122 show content there. The test draws each document the recorded way.
- **The hash of the pixels, not of the file.** The same pixels can be packed into another PNG.
- **Each document's ID comes from its name.** A document that names no seed gets a hash of its ID, and the seed moves
  the grain in four pictures: `shadowed-box`, `audit-bounds`, `audit-count-peak` and `audit-gpu-ms` (effects). IDs that
  follow the document's place in the list would change those as soon as the canvas kit gains a document.
- **The documents are the ones the tested program holds.** A fixture changed on purpose therefore reads as changed
  pixels, and needs a new record.

## What it doesn't show

- The 3D pictures come from the GPU of the machine in the record (Apple M5 Max, macOS 27.2). Another GPU or system may
  round differently; the failure names both machines. There, take the record at the base commit first.
- Moments between the five times, and views other than the document's own.
- What a document should draw. It only shows that the document draws what it drew before.
