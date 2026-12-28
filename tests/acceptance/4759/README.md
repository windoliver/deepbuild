# Acceptance tests for #4759: a fed instancer keeps its units and solids across frames

Written first, blind, from issue #4759 (its body, both acceptance criteria and the owner's two comments) and base commit
`0c4a8e6a2` (origin/main), by a job that never saw an implementation. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

Only the first criterion is open. The second is ticked and proved by `tests/acceptance/4372-redraft-budgets/`, which this
suite doesn't touch.

## What was read

AGENTS.md; `node scripts/design-section.mjs --issue 4759` (the issue links no design section). The model suite
`tests/acceptance/4372-redraft-budgets/` (README, lane.json, `game-state.test.mjs`, `helpers.mjs`) for the swarm's
document, look and logic program, and `tests/acceptance/4454/` for how a probe crate is laid and built. At the base, for
surfaces only: `crates/deep-canvas-scene3d` (`scene::evaluate_sourced`, `scene::Labels`, `look::Look3::read`,
`contributed::{Fills, Memo}`, `scene::{Scene, Layer3, Solid}`, `slots.rs`'s header, `units`, `place` and `reading`),
`crates/deep-canvas/src/columns/baked.rs` (`Arrays`, `Baked`, `BakedStep`, `Elem`), `crates/deep-gpu-layer/src/view3d.rs`
(how a frame calls `evaluate_sourced` with the run's memo and logic columns) and `fed.rs` (`Baked::settle`: the one-step
form each array reaches scene3d in), `crates/deep-logic/src/bake/read.rs` (array names `<item>.<name>`), and
`scripts/proof-change.mjs` (`criterionId`).

## Criterion

| ID | Criterion | Test |
| --- | --- | --- |
| `#4759.af460316` | A frame of a fed instancer after warm-up makes no allocation that grows with the slot count: its units and solids are kept across frames and rewritten in place. A counting allocator over 30 frames of canvas-game-state's swarm shows it. | `kept-slots.test.mjs` |

## Run it

```sh
node --test tests/acceptance/4759/kept-slots.test.mjs
```

It lays a copy of `probe/` at `$CARGO_TARGET_DIR/acceptance-4759/probe` (default `target/`) with this checkout's
`Cargo.lock`, so the lockfile beside the probe is never rewritten, and builds it at release into
`target/acceptance-4759/build`. A cold build takes minutes; the run takes about 30 s. A probe that doesn't build fails
as `BLOCKED:`, never a pass. A checkout under a parent folder whose `.cargo/config.toml` patches crates may see cargo
note unused patches; that is the machine's, not this suite's.

## The surface

The probe (`probe/src/main.rs`) reaches scene3d only through its public entry, the way deep-gpu's view3d frame does:
`deep_canvas_scene3d::scene::evaluate_sourced(doc, t, &look, &mut labels, assets, fills)` with one `Labels` and one
`RefCell<Memo>` kept for the whole run (`Fills { memo: Some(&memo), logic: Some(&arrays), .. }`; the memo is "what the
host keeps between a run's frames"). That is where a kept instancer can live without the probe naming a new type. If the
change gives `evaluate_sourced`, `Fills`, `Memo::default`, `Labels::new`, `Look3::read`, `Layer3::fed` or
`Solid::{id, model}` another shape, the probe stops building and the test reads `BLOCKED`: a dispute for the redraft.

The document is canvas-game-state's swarm as `tests/acceptance/4372-redraft-budgets/helpers.mjs` builds it (an
orthographic camera, a black sky, an unlit material, a hidden `mark.box@1` pebble, the `crowd` `logic@1` item and the
`swarm` `instance@1` reading `crowd.live`, `crowd.gen` and `crowd.pos`), with the slot count as a parameter. The look
is that suite's `gameStateLook()`.

The logic columns are the crowd program's writes at each step, in the form deep-gpu's `fed::Baked::settle` hands scene3d
(one step holding every row; `every` one 60 Hz step in flicks), written in place by the probe before each frame:
every slot `live` 1 and `gen` 1, and slot i at `[(i mod 400) - 200, y, floor(i / 400) - 125]`, where y is 0.25 once
step k reaches floor(i / 1000) and 0 before. Running the wasm program itself would take deep-logic and wasmtime into the
probe; its output is what scene3d reads, and the instancer is what this criterion is about.

The counting `#[global_allocator]` counts every allocation, zeroed allocation and reallocation (at its new size), with
their bytes and the largest block, between the moment a frame's `evaluate_sourced` is called and the moment it returns.
Frame n is at t = n steps; frames 0 and 1 are the warm-up and frames 2 to 31 are the 30 counted.

## What passes

The swarm runs at 100,000 slots (canvas-game-state's) and at 10,000. For each of the 30 counted frames:

- The frame at 100,000 slots allocates, in all, fewer than 90,000 bytes more than the same frame at 10,000 slots: less
  than one byte per extra slot. A frame that builds a unit, a solid, an ID or a record per slot fails.
- Its largest block is fewer than 90,000 bytes larger than the 10,000-slot frame's. A vector sized by the slot count
  fails.

And, so that a frame that draws nothing or keeps stale solids can't pass:

- Each counted frame's scene lays out all its slots: the layers' `fed` slot counts sum to 100,000 (and 10,000).
- Slot 5000's solid (`swarm#5000.1`) is drawn at the height the step's logic gives: 0 in frames 2 to 4 and 0.25 from
  frame 5, so it is rewritten as it moves.

## On the base

It fails for the expected reason (`BASE-FAILURE.txt`). Each counted frame at 100,000 slots makes 978,046 allocations of
104,890,492 bytes, the largest 43,200,000 bytes; at 10,000 slots, 98,491 allocations of 10,699,372 bytes, the largest
4,320,000. Every frame reads 94,191,120 extra bytes and a 38,880,000-byte larger largest block. The slot counts and slot
5000's heights already hold. The base is the wrong program this criterion names, so no planted twin is added.
