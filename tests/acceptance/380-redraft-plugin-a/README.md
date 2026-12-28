# #380, the plug-in scene: redraft

A blind redraft of one criterion of #380, written from the issue, the design and the base commit
`7ad09163a64d90e3558b127e459dc37e302cd9a1`, without reading the first draft's `plugin-scene.test.ts`.

Read: `AGENTS.md`; the issue; `tests/acceptance/380/README.md` (the `view3d`, `plugin`, `golden` and `decide` calls,
the fixtures and the planted programs) and `380/helpers.ts`; the `380/fixtures/plugin/box-grid` fixture;
`crates/deep-gpu-layer/src/plugin.rs`, `golden.rs`, and the `window` parts of `view3d_args.rs` and `view3d.rs`;
`stamp` in `crates/deep-canvas/src/show.rs`; section 7 of `docs/parallel-proof.md` on lane files.

Run: `npx vitest run tests/acceptance/380-redraft-plugin-a/plugin-scene.test.ts`, on macOS. It builds `deep-gpu` once
with the suite's helper and draws on the GPU, so it runs alone.

## The criterion

`#380.32634ba0`, all in `plugin-scene.test.ts`:

| Clause | Test | What fails it |
|---|---|---|
| Draws a box on the ground grid with glow and a shadow by describing it, matching its golden, blessed by your decision, through the perceptual oracle | the plug-in's described scene matches the golden your decision blessed, and a scene without its box, grid, glow or shadow fails that golden | A host that draws another scene or none, or leaves one of the four out; a golden an agent blessed, or none, that passes |
| A part placed past the panel's edge is clipped there | the bar placed past the panel's right edge is drawn up to that edge and clipped there | A host that draws past the panel, or drops the bar whole |
| Its call to open a GPU device is refused, naming the call | the plug-in's call to open a GPU device is refused, naming the call, and its panel script finds no device either | An accepted request, a refusal that doesn't name the call, a script that gets an adapter |
| A planted host that lets the scene draw past the panel's bounds fails, naming the panel | a planted host that lets the scene draw past the panel's bounds fails, naming the panel | The twin: `--planted host_unclipped` through the clip test's own check |

## Readings the issue doesn't settle

- **Its golden** is the same description drawn by the canvas itself: `view3d` with the plug-in's document at the panel's
  canvas view, in a window of the same size over the same page. It is blessed in the test's own store through `decide`,
  where `via: "you"` stands for your connection. No picture is kept in the tree.
- **What is compared** is the panel's canvas view, cut from each window's picture. The header strip holds the script's
  text, which is no part of the scene.
- **The description** is given the ID `plugin-box-grid` and the plug-in's writer, as the host presents it, since the soft
  edge of the shadow is seeded from the document.
- **Each part is there** when the golden fails the same scene without it: without the box, the look's grid, the look's
  bloom, or the sun's shadow.
- **Past the panel** is any pixel outside the panel's rect that isn't the window's flat page color. The failure is one
  sentence that starts with the panel's ID. The planted host draws the scene at its document's 640 × 360 in a panel
  480 px wide, and the window is large enough to show it.
- **Its call** is the request on the writer connection. The panel script's own try, `navigator.gpu.requestAdapter()`, is
  read from the text the panel drew.
