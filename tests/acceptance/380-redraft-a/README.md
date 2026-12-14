# Blind redraft of three #380 tests

Written from issue #380, the sections it links (the canvas core; the trusted compositor), the Canvas bullet of the
technical design, AGENTS.md and the code at 7ad09163a6. From `../380/` it uses `helpers.ts` and read the `operators` and
`reference` surfaces of `README.md`; a search of that README for "reference" also showed its lists of sources and of what
the October base did. `../380/lines.test.ts` and `../380/reference.test.ts` weren't read.

| Criterion | Test |
|---|---|
| `#380.3893743e`, no view-specific GPU code | `lines.test.ts`, first test |
| `#380.3893743e`, only the canvas's primitives and effects | `lines.test.ts`, second test |
| `#380.639458be`, each shipped pass operator beside its CPU reference | `reference.test.ts` |

The glow's and the grid's formulas, the planted pass two codes off and the two-GPU half stay with `../380/`.

## Readings

- **DeepBuild's lines** are every session's line and its parts. In the app each is drawn in the look's `session_line`
  color, so a place where a view reads that color is a line: the session's page and a panel's `Canvas` at the base.
- **GPU code** is a program the GPU runs: shader text or a shader file, a shader module, a pipeline, or a draw or dispatch
  of one. **View-specific** is any the app's crate holds, since its views live there. So the color seam (#140), the
  extended-range surface (#177) and the timer beside it are not: they configure the surfaces every view presents through,
  clear and copy textures, and run no program. An operator graph held as data is an effect of the canvas, and so is the
  text the canvas compiles from one.
- **The canvas's primitives** for a line are its stroke: the geometry of `deep_canvas_marks::path`, painted as a mesh by the
  shell's `marks`. The test follows the line's color from the view through the app's functions to that stroke.
- **Rectangles the shell fills or outlines** (a table's ground and rows, a terminal's cells, selections, find outlines, a
  tab's hover) are controls, not a session's line, and the shell draws them for every view with one program. They pass.
  The same quads under a session's line fail, and so does any path a view paints itself, whatever its color.
- A line the test can't follow to the canvas's stroke fails; it never passes as unknown.
- **Shipped pass operators** are those the `operators` call lists as `shipped` and `pass`. Glow, shadow, outline and grid run
  on `helpers.ts`'s scene for them, and any other on the fixture document the call names, under the suite's look; one that
  names none is BLOCKED.
- **A comparison proves a match** only where the operator drew: its reference must be lit, and differ from its input by more
  than one code, on more pixels than the 0.1% the share forgives. Otherwise it's BLOCKED, and the test fails naming it.
- **A tied shadow sample** may pass the ceiling, by the owner's word of 2026-12-14 (`SHADOW_TIE`, in `380/helpers.ts`).

## Twins

- `lines.test.ts`, first: a view with an inline shader, a shader file, a module and a pipeline, each named.
- `lines.test.ts`, second: a view that paints a path of its own, and one that draws its session's line from quads through a
  function of its own, both named.
- `reference.test.ts`: the outline with nothing selected, whose output is its input, reads BLOCKED. The comparison is
  `helpers.ts`'s, whose own twin is in `../380/`.

## Run

`npx vitest run tests/acceptance/380-redraft-a/lines.test.ts` builds nothing. `reference.test.ts` builds `deep-gpu` and draws
on macOS's Metal device, so `lane.json` runs the folder alone. `BASE-RUN.txt` says what ran at the base and what didn't.

## Expected at the base

`reference.test.ts` should fail at the base, by reading and not yet by a run. The `reference` call hands `wave_field@1` and
`arc@1` neither their item's params nor its role (`crates/deep-gpu-layer/src/effects.rs`, the `_ => {}` arm), and a role no one
gives is black (`interp::inputs`). Both pictures are then black on the GPU and the CPU, so the test reads both BLOCKED.
