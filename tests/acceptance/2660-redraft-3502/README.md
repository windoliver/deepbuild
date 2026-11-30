# #2660's mesh target, redrafted blind for #3502: the path of a mesh as GPUI 0.3.14 holds it

Redrafted blind at base `84146ee88` (origin/main) from the job's brief (the rule, the criterion and the dispute as
facts), issue #2660's body, the design sections it links, a note of upstream facts (what GPUI's releases hold, and
that `deep_marks_gpui::path` keeps its name and arguments on either pin), AGENTS.md, the first draft in `../2660` (its
README, `mesh.rs`, `shape.rs`, `alloc.rs` and `BASE-FAILURE.txt`), the earlier redraft `../2660-redraft-3447` for its
shape, `crates/deep-marks-render/Cargo.toml` and `tests/no_alloc.rs`, `crates/deep-marks-gpui` and
`crates/deep-canvas-marks/src/path.rs` as the base has them, the base's pin (`.cargo/config.toml`, `Cargo.lock`,
`vendor/gpui-pre`), the lint lane's comment ratchet, what reads criterion tags in `scripts/` and `packages/hub/src/`,
`tests/acceptance/rustfmt.toml`, and two registry releases of GPUI as crates.io serves them, `gpui-pre` 0.3.9 and
0.3.14. No other worktree, branch, pull request, session or implementation was read, nor #3502's own text, gpui-kit's
source or lyon's. The old file is left as it is; this one replaces it as the target's path once the owner swaps it
in.

Release lines below are `src/` of `~/.cache/deepbuild/vendor-releases/gpui-pre-0.3.14/` unless they say 0.3.9.

## Old test, new test, criterion

| | |
|---|---|
| Old test | `../2660/mesh.rs`: counts the allocations of `deep_marks_gpui::path(&mesh, offset)`, takes what it answers as `Path<Pixels>`, reads its `vertices` (3,000, the mesh's corners moved by the offset, in order), and for the reading that shows the counter counts fills a `Path::new` with `push_triangle`. That is GPUI's path at 0.3.9. At 0.3.14 the file doesn't compile (`BASE-FAILURE.txt`), nor from 0.3.11 on by the note of upstream facts |
| New test | `mesh.rs`: the same mesh, offset, counter and count owed. It takes what `path` answers as the pin's `Path`, paints it as `Window::paint_path` does and reads the lines the painted path's tiles list: each triangle's three edges, moved by the offset, 3,000 in all. The reading that shows the counter counts builds the same triangles through `PathBuilder` |
| Criterion | `#2660.732be9a5` (AC5), unchanged, its mesh half: "A warm `shape` of a text that fits builds its key once, and a painted 1,000-triangle mesh allocates its vertices once, each counted by the test". `shape.rs` stands as it is |
| Wrong program | On a tree pinned at 0.3.14: a `path` that builds its path as the pin's builder does, started empty, three points a triangle, which is what the first draft's merge base did with a `Path::new`. The test builds that path itself, requires more than one allocation of it, and fails such a `path` at its last assertion. At this base: the target with this file as its path doesn't compile, so the test never runs (`BASE-FAILURE.txt`) |
| Run | `cargo test --locked -p deep-marks-render --test acceptance_2660_mesh -- --nocapture`, once the path is swapped on a tree pinned at 0.3.14. Before it asserts it prints `AC5 #2660.732be9a5: path of 1000 triangles: … allocations, … bytes; its tiles show … lines (a builder started empty, three points a triangle: … allocations, … bytes)` |

## What changed

- **The path's type.** `let path: Path`, not `Path<Pixels>`: at 0.3.14 `Path` takes no type argument
  (`path_builder.rs:387`). The surface is the first draft's as the pin types it,
  `deep_marks_gpui::path(mesh: &Mesh, offset: [f32; 2]) -> Option<gpui_kit::Path>`.
- **What is read of the path.** The first draft compared `path.vertices` with the mesh's corners. The pin's `Path`
  has no public field or method, so the test reads what the renderer is handed (next section) and holds it to the
  mesh's edges.
- **The reading that shows the counter counts.** A `PathBuilder::fill()` started empty, each triangle moved to, lined
  to twice and closed, then built, in place of `Path::new` and `push_triangle`. The same path is the reader's control:
  its lines, read by the function that reads the path under test, must be the mesh's edges first.
- **`mod alloc;`** carries `#[path = "../2660/alloc.rs"]`, so the counter is the first draft's file, not a copy.
- **No comments.** The header's words are in this file, the mesh's doc comment is its helper's name, and the tag is
  the string `CRITERION` (last section).
- **Messages** name lines and the builder where they named vertices and the merge base.

Everything else is the first draft's: the 502 vertices and 3,000 indices of the mesh, the offset `[4.0, 6.0]`,
`alloc::counted` around the one call to `path`, the `expect` and its message, `the counter counts`,
`assert_eq!(counted.count, 1, …)` and the test's name.

## What the pin's path shows a test, and what it doesn't

`Path` (`path_builder.rs:386-391`) keeps its curves and its fill rule private, and `from_curves`, `even_odd` and `bin`
are `pub(crate)` (`:393-410`). What is public is what the renderer is handed. `PaintedPath::new(path, scale_factor,
content_mask, color)` (`scene.rs:1262`) is the call `Window::paint_path` makes (`window.rs:5224-5237`), and
`PaintedPath::append_to` (`scene.rs:1290`) writes out the paint, every tile's curves and the tiles. A curve
(`PathCurve`, `scene.rs:1214`) has public ends, `p0` and `p1`; a tile (`PathTile`, `scene.rs:1238`) names its curves
by `curve_start` and `curve_count`. At a scale of 1 a curve's ends are the path's own, bit for bit
(`path_winding.rs:626-636`).

Read, of what the first draft read from `vertices`:

- **The mesh's own corners, moved by the offset.** Every line a tile lists joins two corners of one of the mesh's
  triangles, each `vertex + offset` in f32 and compared by its bits, and the tiles list no other line.
- **Three a triangle.** Each triangle's three edges are there, as many times as the mesh's triangles have them: 3,000
  lines over 1,251 edges for this mesh. A path one triangle short, or with one triangle twice, fails, though every
  line of it is an edge.

Not read, and why:

- **The order.** A tile lists its curves by leftmost x, and only curves that share one keep the path's order among
  themselves (`path_winding.rs:247-249`, `:299-306`); `Path` shows its own order nowhere public. A test holding the
  path to that tie-break would hold GPUI's binning, so none of the order is read.
- **Which way a line runs, and where a triangle starts.** A curve's `sign` is public (`scene.rs:1219`) and the test
  doesn't hold it to the mesh's: a line counts from either end. On this pin a path fills by winding, so a path may
  turn a triangle's corners the other way and still hold that triangle.
- **Which triangle a line belongs to.** A path holds lines, not corners or triangles; an edge two triangles share is
  two curves that differ by `sign` at most.
- **`Path`'s `Debug` print** (derived, `path_builder.rs:386`) shows the private fields in the path's order. The test
  doesn't parse it: a derived print is the fields' names and layout, not an API the pin offers.
- **What the path fills.** The fill is the renderer's shader over the tiles, which is not in `gpui-pre`, and the
  criterion counts allocations. This mesh covers its band twice, the second 500 triangles being the first 500's quads
  split the other way with their corners turned the other way. So a reader of a pass should not take it that the
  band is filled: with each triangle's corners as the mesh gives them the windings add to 0 under either fill rule.

## Proof at this base

`BASE-FAILURE.txt` says what stops this file at the base, from the base's sources and the two releases. Nothing was
built for it: the job runs no cargo, and the base's pin can't compile the file. That it compiles on a tree pinned at
0.3.14, what it reads there and that it fails on the wrong program above is the caller's run after the swap.

What the job did run, none of it proof for the pin:

- rustfmt 1.10.0 with its defaults, on a copy outside `tests/acceptance/` (whose `rustfmt.toml` turns formatting
  off): no change asked.
- The comment count of `mesh.rs` by the ratchet's own Rust reader (`scripts/rust-source.mjs`): 0. The ratchet itself
  wasn't run, since the checkout has no `node_modules`.
- A probe in the job's scratch folder, outside the checkout, with rustc and clippy's driver 1.99.1 and no cargo. The
  file compiled under `-D warnings`, clippy's default lints included, and ran against stand-ins of the job's own for
  the three crates it names: GPUI's items transcribed from the 0.3.14 release (`path_winding.rs`, the outline and
  `PaintedPath` copied; lyon's builder stood in for by two growing vectors). It passed on stand-in `path`s that hold
  their curves in one allocation: corners as the mesh gives them, every triangle turned one way or the other, each
  triangle begun at another corner, the triangles in reverse order, under either fill rule. It failed on one built
  through the stand-in builder (35 allocations), one that allocates twice, one not moved by the offset, one a
  triangle short, one with a triangle twice, one of half the mesh, and `None`. The stand-ins are the job's reading of
  the release, so this shows the file's own logic and nothing of the pin.

## Registration

Change only the `path` of the existing `acceptance_2660_mesh` `[[test]]` entry in
`crates/deep-marks-render/Cargo.toml`:

```toml
[[test]]
name = "acceptance_2660_mesh"
path = "../../tests/acceptance/2660-redraft-3502/mesh.rs"
```

`../2660/mesh.rs` then has no caller and is not edited; `../2660/alloc.rs` keeps its callers, this file among them.
The folder holds no vitest file and nothing that runs alone, so it has no `lane.json`.

## Readings a reviewer may revisit

- **"Once" is still exactly one.** `assert_eq!(counted.count, 1, …)` is the first draft's. Counting only the
  allocations of the vertices' own size, as `shape.rs` counts key builds, would assert less and isn't taken.
- **What "once" asks of a `path` on this pin.** The release's one public way to a `Path` is `PathBuilder::build`
  (`path_builder.rs:284-287`). It collects the outline in a `Vec` that starts empty (`:413-419`, `:440-445`) and
  copies it into the path's `Arc<[PathCurve]>` (`:394-399`), after lyon's builder has filled its own storage
  (`:113-122`, `:290-295`; lyon's source wasn't read). That is two allocations at least for any path with a line, and
  12 for this mesh's 3,000 curves before lyon's (the job's count of a `Vec` of 40-byte curves grown from empty and
  made an `Arc`). So a `path` that passes doesn't get its `Path` from the release's builder alone. The tree's GPUI is
  a vendored copy that carries DeepBuild's patch (`.cargo/config.toml`); at this base the patch adds nothing to
  paths, and what it holds at 0.3.14 the job can't see. The count is kept as the criterion words it; whether the pin
  lets a `path` meet it is for the caller's run to show.
- **The tag is code, not a comment.** The first draft carries `// AC5 #2660.732be9a5` above the test. A file new
  under `tests/acceptance/` has a comment ceiling of 0, and a `//` line that is no license notice and no lint marker
  counts (`scripts/comment-ratchet.mjs`: `BLIND`, `MARKERS`). So the tag is the string `CRITERION`, above the test
  and in its reading and its last assertion's message, as a suite may keep its tags in named constants
  (`packages/hub/src/ask-tasks.ts:366-368`). What reads a Rust test's tag matches `#2660.732be9a5`, and `AC5`, in the
  file's text, code or comment alike: the closed-issue sweep (`scripts/closed-sweep.mjs:53-62`) and the hub's check
  that a redraft drops no tag its file holds (`packages/hub/src/acceptance.ts:389-392`). So the lanes read it as they
  read the first draft's and the earlier redraft's.
- **The window.** Scale 1, a mask of 1024 × 768 px at the origin, the default color. Any mask that holds the mesh
  reads the same. One that shows none of it drops every tile (`scene.rs:1270`, `path_winding.rs:90-98`), and the
  reader would read no line.
- **A line's count is the most one tile lists.** A cell lists a curve once, by its index in the path
  (`path_winding.rs:249`), and which cells list it follows from its shape alone (`:250-257`), so curves along one
  line fall in the same cells and every tile that lists the line lists all of them. A curve that crosses tiles is
  listed in each, which is why the counts aren't summed.
- **The builder's path is the control.** If the pin's builder or its tiles read otherwise than this file takes them
  to, the test fails at the builder's path and says so, before the path under test is held to its lines or its count.
- **The sum in f32.** As in the first draft, a corner is `vertex + offset` in f32 and compared exactly. The mesh's
  numbers and the offset are small whole numbers, exact however a `path` adds them.
- **`PathBuilder::fill()`** is an even-odd fill (`path_builder.rs:54-60`, `:136-139`). The rule doesn't change which
  lines the builder's path holds, and the test reads no rule.
