# Acceptance tests for #1562: tie ranks from where the solids stand, in play, seek and render-back

Written first, blind, from issue #1562 (both of its "Acceptance criteria" lists, four criteria) and base commit
`01c5af53e` ("Merge pull request #5019 …"), by a job that never saw an implementation: no other branch, worktree,
pull request or session was read. The issue links no design section (`node scripts/design-section.mjs --issue 1562`
prints none). The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- Issue #1562, live with `gh issue view 1562 --repo windoliver/deepbuild`. AGENTS.md.
- At the base, only to find the surfaces that exist: `crates/deep-scene3d-render/src/lib.rs` (`Renderer::prepare`, the
  ranking call in it, `prepare_moved`), `src/ties.rs` (`Ties::rank`), `src/planted.rs` (`Planted`, its
  `ties_by_submission`); `crates/deep-gpu/src/alloc.rs` (the core's allocation count, `note`, `start`, `stop`,
  `core_thread`, `outside`); `crates/deep-gpu-layer/src/main.rs` (`enum Planted`, the `--planted` names),
  `view3d_args.rs` (`from`, `frames`, `fps`, `capture`, `targets`), `view3d_reply.rs` (`final`, `write_named`);
  `crates/deep-show/src/main.rs` (`render_back`'s fields, the scenario's `planted`), `src/scene3d.rs` (`Gpu3`, one
  `Renderer` per process); `crates/deep-canvas-scene3d/src/look.rs` (`basis`, Drawing by default) and `frames.rs`
  (`Frames::new`, `at`).
- Suites, for shapes only: `tests/acceptance/449/` (its look, copied into `fixtures/look.json`), `450/` and `420/`
  (seek against play through `view3d`), `1719/` (deep-show render-back of a stored document and its evidence-store
  snapshot), `3016/` and `4427/` (Rust tests counting the heap through a global allocator), and
  `1015-redraft-4609/lane.json`.

## What the base already does, which these tests don't credit

At the base `prepare` already calls `Ties::rank` on every frame (unless `ties_by_submission` is planted), with a note
crediting #450, and `Ties::rank` keeps its buffers and rebuilds its `BTreeMap<String, u32>` of ranks only when a rank
changed: it clears the map and inserts a cloned ID string for every solid, which allocates on the frame where a rank
changes. `deep-show`'s `Gpu3` holds one `Renderer` for the process, so render-backs of different documents share it.
No planted name below exists at the base, so every planted-twin test fails there at its unknown name (deep-gpu and
deep-show refuse an unknown `planted`; the Rust twin doesn't compile without the `Planted` field).

## The fixture

One scene (`helpers.ts` `movingDoc`, `played.rs` `thin_box_beside_moving_box`), 320 × 240, a 4 s transport, camera at
(−2.5, 5, 9) looking at (−2.5, 0.5, 0), fov 55:

- `a_mover`, a 0.6 m box at y 0.3 whose x a channel keys linearly from −1.25 at 0 s to −7.25 at 4 s (1.5 m/s). At 0 s it
  overlaps `b_base` by 0.05 m and touches nothing else; from frame 3 at 60 fps it touches nothing.
- `b_base`, a 2 × 1 × 2 m box at (0, 0.5, 0), its top at y = 1.
- `c_slab`, the thin box, 0.8 × 0.02 × 0.8 m at (0.5, 0.99, 0): its top is coplanar with `b_base`'s top, inside it, and
  it never touches `a_mover`.

Ranked by ID where they stand: at frame 0, `a_mover` 0, `b_base` 1, `c_slab` 0; once the mover has left, `a_mover` 0,
`b_base` 0, `c_slab` 1. The coplanar pair's ranks swap order, so ranks kept from frame 0 draw the shared top otherwise.
`touchingDoc` (document A for render-back) is the same three IDs at other places, every one shifted by (0.3, 0, 0.3),
with the mover held where it overlaps the base: its ranks are frame 0's.

`view3d` draws in `fixtures/look.json`, a copy of #449's look with `basis: physical`, tone map none, no ground. The Rust
test reads `Look3` from a small look with `basis: physical`.

## Planted programs (the implementer adds each; tests reach them only through these switches)

| Name | Where | Criterion | The wrong program |
|---|---|---|---|
| `ties_rank_on_set_change` | `deep-gpu run --planted ties_rank_on_set_change`, and a `Planted` field of the same name in `deep-scene3d-render` | 1, 3 | `prepare` ranks the solids only when the set of solid IDs differs from the last ranked frame's, so a play keeps the ranks of the first frame the process drew |
| `render_back_keeps_first_ranks` | `deep-show run`'s scenario `"planted": "render_back_keeps_first_ranks"` | 2 | the process's 3D renderer keeps the ranks of the first document it rendered back and reuses them for every later render-back whose solids carry those IDs |
| `ties_new_map_each_frame` | `deep_scene3d_render::Planted { ties_new_map_each_frame: true, .. }` | 4 | the ranking builds a new map of ranks every frame instead of reusing its buffers |

`twins.json` maps each criterion's ID to its names.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s rule over each criterion's text. Every title starts `AC<n> #1562.<id>`.

| Criterion | File | What it asserts | Its planted twin |
|---|---|---|---|
| AC1 `#1562.841d089f` frame 40 sought equals played under `basis: physical` | `seek-play.test.ts` | frame 40 sought in a fresh `deep-gpu` (`from: 40, frames: 1`) has the final PNG's pixel hash of frames 0 to 40 played in one process; guards: frames 0 and 40 differ, frame 40 differs without `c_slab` | `ties_rank_on_set_change` fails, naming frame 40 and a pixel count over 0 |
| AC2 `#1562.87a6b61d` render-back of B at 2 s after A | `render-back.test.ts` | in one `deep-show run`, render-back of B (rev 0, t = 2 s) after A's equals B's alone by pixel hash; the same after B at 0 s; guard: A and B at 2 s differ | `render_back_keeps_first_ranks` fails, naming `c_slab` with its differing pixels counted in its box from the reply's `visible` table |
| AC3 `#1562.5ebd8c38` 20 seeded times, seek equals play | `seek-play.test.ts` | 20 frames drawn with mulberry32 seed 1562 from frames 8 to 239 at 60 fps, each sought in a fresh process, equal the frames played 0 to the last, by pixel hash | `ties_rank_on_set_change` fails with lines `frame <n>: … differ at <k> px` |
| AC4 `#1562.3afd8158` no heap allocation in `prepare` after warm-up | `prepare_alloc.rs` (crate test `acceptance_1562_prepare_alloc`) | on the noop backend, after 3 warm-up frames, each of frames 3 to 120 at 60 fps makes 0 core heap allocations in `prepare`, counted by a global allocator that calls `deep_gpu::alloc::note` (wgpu's own calls are outside the count); guards: the first cold `prepare` counts more than 0; the mover moves and the slab is a solid | `prepare_alloc_twin.rs` (crate test `acceptance_1562_prepare_alloc_twin`): `ties_new_map_each_frame` allocates at frame 120 and at more than half the counted frames, each failure naming its frame |

The pixel hash is SHA-256 of the image's width and height (u32 big-endian) and its RGBA bytes, read from the PNG
`view3d` writes for `final` (named `<out>/<final>.png`) or from the evidence-store snapshot a render-back names.

## Run them

```sh
npm ci
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  npx vitest run --root tests/acceptance/1562 --testTimeout=3600000 --no-file-parallelism
npx tsc -p tests/acceptance/1562/tsconfig.json
cargo test --locked -p deep-scene3d-render --test acceptance_1562_prepare_alloc
cargo test --locked -p deep-scene3d-render --test acceptance_1562_prepare_alloc_twin
```

Each vitest file builds its binary once in `beforeAll` (`cargo build --locked --bin deep-gpu` or `--bin deep-show`,
honoring `CARGO_TARGET_DIR`) and copies it to a temporary folder; every test writes into its own temporary folder,
deleted after it. `seek-play.test.ts` needs a GPU wgpu can draw on (Metal on macOS, Vulkan elsewhere); so does
`render-back.test.ts`, through deep-show's 3D render-back. A reply naming `unsupported_platform`, `gpu_unavailable`,
`no_device` or `no_gpu` fails the test `INCONCLUSIVE:`, never passing. No cargo fails `BLOCKED:`. The Rust tests run on
wgpu's noop backend and need no GPU. This suite adds the two `[[test]]` entries to
`crates/deep-scene3d-render/Cargo.toml`. `lane.json` runs the suite alone and lists both vitest files as slow. No test
reads a timing.

## Readings where the issue leaves a choice

- "Reached by playing" is one `view3d` call from frame 0; "sought" is a fresh process's `from: n, frames: 1`.
- The planted twin of AC3 is said to differ "at the thin box's silhouette"; these tests count differing pixels over the
  whole frame and don't place them, since where the fixture's swapped ranks show is the renderer's.
- "Naming the item" for AC2 counts each item's differing pixels inside its box in the render-back reply's `visible`
  table; `c_slab`'s box lies inside `b_base`'s, so both may be named; the twin needs `c_slab` named with a count over 0.
- "After warm-up" is three played frames, drawn whole; the counted call is `Renderer::prepare` alone, then the frame is
  drawn.
