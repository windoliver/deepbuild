# #380's plug-in scene, redrafted blind

The criterion, `#380.32634ba0`: "A test plug-in draws a 3D scene of a box on the ground grid with glow and a shadow by
describing it, matching that scene's golden, blessed by your decision, through the perceptual oracle; a part of its
scene placed past the panel's edge is clipped there, and its call to open a GPU device is refused, naming the call; a
planted host that lets the scene draw past the panel's bounds fails, naming the panel".

Base commit: `7ad09163a6`. `BASE-RUN.txt` holds what the base's `deep-gpu` answered.

## What was read

- Issue #380's body, `AGENTS.md`, and `docs/parallel-proof.md` on lane files.
- `tests/acceptance/380/`: `helpers.ts`, `fixtures/look.json`, `fixtures/plugin/box-grid/`, the README's `plugin`,
  `view3d`, `golden` and `decide` calls. A search of that README for those words also printed its row for this
  criterion, which says in prose what the first draft checks. The first draft's test was not read.
- `crates/deep-gpu-layer/src/`: `plugin.rs`, `view3d_args.rs`, and `golden.rs`'s `decide` and `golden`.

## Tests

All in `plugin-scene.test.ts`, through `deep-gpu run`'s `plugin`, `golden` and `decide` calls.

| Part of the criterion | Test |
|---|---|
| a box on the ground grid with glow and a shadow, by describing it | the panel shows the described box on the ground grid, with its glow around it and its shadow beside it |
| its golden, blessed by your decision, through the perceptual oracle | a fresh run matches the golden your decision blessed, through the perceptual oracle, and the scene without its glow, its shadow or its grid does not |
| clipped at the panel's edge; the call refused, naming it | the bar running past the panel's edge is clipped there, and the plug-in's call to open a GPU device is refused, naming the call |
| the planted host | a planted host that lets the scene draw past the panel's bounds fails, naming the panel |

## Readings

- **The scene is judged in the plug-in's own panel.** Every picture is the window's capture from the `plugin` call,
  cut to the canvas view. No `view3d` frame stands beside it, so the test doesn't depend on what a view without a
  window shows where nothing is drawn, nor on the document ID that seeds a shadow's soft edge.
- **"Shows" is read at points the scene's description fixes.** The fixture's camera projects five points of the scene
  into the panel: open floor, the box's lid, the grid's line at x = -1, the floor behind the box away from the sun,
  and 5 px left of the box's left edge. Each is compared with the open floor in the same picture (a lid 0.2 brighter
  in luma, a line 0.05, a glow 0.02, a shadow under 0.8 of the floor). `BASE-RUN.txt` shows that the scene without
  one of the three effects fails exactly that effect's comparison.
- **"That scene's golden"** is the plug-in's drawing in the panel, recorded by `decide` with `via: "you"`, which
  stands in for your connection. The blessed picture and the one it judges come from two processes. A golden is bound
  to the machine's fingerprint, so the test blesses its own and none is checked in.
- **"Clipped there"** is two facts: the bar is red in the panel's last column, at the row where the projection puts
  it, and every window pixel outside the panel is exactly the page's color, the bar's glow included.
- **"Its call to open a GPU device"** is the request on the plug-in's writer connection, refused with a reason that
  names `gpu.request_device`. The panel script's own try, `navigator.gpu.requestAdapter`, must fail too.

## Wrong programs

- `--planted host_unclipped`: the clip check gives one sentence, which names the panel `test.box-grid`.
- The scene without its glow, its shadow or its grid, drawn by the same host: FAIL against the golden.
