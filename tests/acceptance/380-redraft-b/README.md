# #380, criterion 1 and criterion 8's first half, redrafted (b)

Written blind at `7ad09163a6` from the issue, the brief, the design and the base's surfaces. Read: technical design (Films and figures on the
canvas: Canvas; The canvas core), canvas primitives (The trusted compositor; Draw path: GPUI or the GPU layer; GPU operator; Shipped operators),
`../380/helpers.ts`, and of `../380/README.md` only `deep-gpu run`, `operators` and `reference`. Not read: `../380/lines.test.ts` and
`../380/reference.test.ts`.

| Criterion | Test | Twin |
|---|---|---|
| `#380.3893743e` no view-specific GPU code | `lines.test.ts`, the first test | A view with a `.wgsl` file, shader text in a string and a render pipeline: each named by file and line |
| `#380.3893743e` drawn with the canvas's primitives | `lines.test.ts`, the second test | The session page's line drawn as one quad per point; a view that paints a path of its own |
| `#380.639458be`, first half | `reference.test.ts` | None: the comparison is `../380/helpers.ts`'s `code10Problems`, whose twin is `pass_off_by_two` |

Run: `npx vitest run tests/acceptance/380-redraft-b/lines.test.ts` needs no build; `reference.test.ts` builds `deep-gpu` and needs a Metal device.
Types: `npx tsc -p tests/acceptance/380-redraft-b`.

## Readings the issue doesn't settle

1. **View-specific GPU code is a program or a draw of the app's own**: a shader (file or text), a shader module, a render, compute or mesh
   pipeline, in `crates/deep-app`, where every view lives. Nothing can shade a shape without one. So the app may name `wgpu`: the color seam
   (#140) and the extended-range surface (#177) configure the surface every view is presented through, clear it and copy finished bytes into it,
   and `wgpu-profiler` only times. Those serve no one view and hold no program.
2. **The toolkit's shaders are not a view's.** The app draws its windows on `crates/deep-shell`, which draws every element's quads, paths, glyphs
   and surfaces with one set of programs (the design's draw path `gpui`). A shader added there for one line would need its own paint call, which
   the second test names on the line's way to the window.
3. **DeepBuild's lines** are the two places the app draws a line through readings: the session page's, the canvas item `session-line` that a
   replica's snapshot lists, and a panel's `Canvas`, the name the design gives a panel script. Each is followed through the functions it calls to
   `deep_canvas_marks::path`, the canvas's path primitive, and no function of the app on that way may call a window's paint itself. A line that
   can't be found is BLOCKED, not a pass.
4. **Any other line has to be a path**, so no view may build or paint one (`PathBuilder`, `paint_path` and the like) anywhere in the app's Rust.
5. **Quads are not lines.** The canvas's 2D marks are quads, paths and glyphs (Draw path), and the app's own quads are grounds and outlines of
   boxes: a table's rows, a terminal's cells, a selection, a find mark, a tab's hover. They are allowed, except on the way of reading 3.
6. **Every shipped pass operator** is every entry the `operators` call gives with origin `shipped` and kind `pass`. Each runs on the document its
   entry names, or on the suite's scene for its effect (`effectScene`), with the suite's look, at the document's size. A pass with neither is
   BLOCKED.
7. **A match needs a picture.** A pixel is drawn when its 10-bit color in the CPU reference is neither the input's at that pixel nor the
   picture's commonest. An operator that draws no more pixels than the 0.1% allowance could vanish unnoticed, so its comparison is BLOCKED and the
   test fails, naming it.
8. **The tolerance** is `TOLERANCE10`: one code on 99.9% of pixels, with the first draft's ceiling of 4 codes and its 16 × 16 window, and the
   owner's exception of 2026-12-14 for a tied shadow sample (`SHADOW_TIE`, in `380/helpers.ts`).
