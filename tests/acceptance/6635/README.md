# Acceptance test for #6635: a second thread on the app's one graphics device takes no finished picture away

Written first and blind, at base commit `1965ab4fbd` (main), from the body of issue #6635, the design section it links
(canvas primitives: GPU surface, `device: one per app`) and the base. This job saw no implementation, pull request,
issue comment or other branch. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding).

**Nothing was run.** This job built, ran, linted and formatted nothing. Every signature, import and borrow was checked
by reading. The failure at the merge base and the pass on the change are still to be shown.

## How to run

From the repo root, on a machine with a GPU:

```sh
node scripts/throttle.mjs test --wait 30 -- cargo test --locked -p deep-scene3d-render --test acceptance_6635_shared_device
```

## The criterion

| Criterion | Test (`shared_device.rs`) |
|---|---|
| AC1 `#6635.6885d61b` | `criterion_6885d61b_pictures_drawn_beside_a_second_thread_equal_the_one_drawn_before_it` |

- **Surface:** `deep_gpu::device::Gpu::open(Backend::Gpu)` and its `device()`;
  `deep_scene3d_render::draw_offscreen(device, renderer, scene, look, None)`; `deep_gpu::wait::poll(device, name)`.
- **Expected value:** 200 pictures, none of them `None`, each with the same bytes as the picture the same renderer drew
  of the same scene before the second thread started.
- **Wrong program:** the merge base, whose `read_back` looks once at whether its callback has run, and answers `None`
  while the second thread holds that callback behind its own. No planted program: the merge base is the one the
  criterion names.

The second thread makes a 16-byte buffer, asks to map it, waits with `poll`, and starts over. Inside its callback it
stays until the drawing thread begins another wait on the device, which the device's own count of waits
(`device.counts().read().waits`, which `poll` raises as it begins) shows. So:

1. The drawing thread submits a picture's read-back, asks for its bytes and begins to wait. That releases the second
   thread, which asks for its buffer and waits for the same submission.
2. Where the second thread's wait returns first, it holds both callbacks and runs its own first, which doesn't end
   before the drawing thread's next wait. The drawing thread's wait has ended meanwhile, and its callback can't have
   run when it looks: the merge base answers `None` every time this happens.

No step waits for time to pass. Drawing starts once the second thread has begun its first wait. A guard on each thread
tells the other to go on when it ends, by a failed assertion too, so neither stays held. Each wait has `poll`'s own
limit of 60 s, and after one passes its limit every later wait answers at once, so the test ends. A second thread whose
wait passes its limit fails the test. The draws are all made before the assertion, so a failure names every picture
that was lost or differs.

With no GPU the test fails with a message starting `BLOCKED:`.

## Readings a redraft may revisit

1. **"One unchanging scene"** is a box on a floor under a sun without shadows, 1280 × 720, evaluated once at t = 0. The
   scene is this test's choice; the issue names none. The size keeps the GPU at work while the second thread asks.
2. **"The picture drawn before the second thread started"** is the renderer's first picture, and the same renderer
   draws the 200. That a renderer's later pictures of an unchanged scene equal its first is taken from the base, where
   `tests/acceptance/3024/fixtures/lake-hashes.json` holds one hash for the first and second frames of one scene.
3. **"Asking that same device for a small buffer of its own"** is a new buffer each time, mapped for reading, with no
   submission of its own. wgpu then has the second thread's request in its list before the picture's, so its slow
   callback runs first.
4. **"Takes 0.2 ms or more inside each of its own callbacks"** is read as: the second thread is slow enough inside its
   callback that the drawing thread looks before it is done. A test never waits for time to pass
   (`scripts/wait-ratchet.mjs`; `docs/technical-design.md`, Repo guards), so the callback ends on an event: the drawing
   thread's next wait. From one wait to the next the drawing thread finishes one picture and prepares, records and submits another, which is expected to take
   well over 0.2 ms; the test doesn't measure or assert it. wgpu may hand the callback to the drawing thread, where it
   returns at once: the second thread isn't inside it, and holding there could hold both threads.
5. **How often the merge base fails** is chance: which of two waits on one submission returns first. The issue read 626
   to 945 of 4,000 counts lost beside a slow second thread; no rate was read for this test.

## What was read

AGENTS.md; GLOSSARY.md; `scripts/wait-ratchet.mjs`; `docs/technical-design.md` (Repo guards); the issue's body; the design
section above. At the base:
`crates/deep-gpu/src/` (`device.rs`, `wait.rs`, `counted.rs`, `readback.rs`, `side.rs`),
`crates/deep-scene3d-render/` (`Cargo.toml`, `README.md`, `src/module.rs`'s `draw_offscreen`, `src/readback.rs`,
`src/lib.rs`'s exports), `crates/deep-canvas-scene3d/src/frames.rs` and `look.rs`.
For how a scene is built and drawn: `crates/deep-scene3d-render/tests/` (`cut_glass.rs`, `mirror_foot_6291.rs`,
`held_memory.rs`, `many_lights_248.rs`, `every_light_alike.rs`) and `tests/acceptance/` (2657, 3024, 4388, 4390, 4402,
5788). In wgpu 30.0.1: `wgpu-core` `device/life.rs`, `device/resource.rs`, `device/queue.rs`, `device/mod.rs`,
and `wgpu` `api/buffer.rs`.

## Files

- `shared_device.rs`: the criterion's test. `lane.json`.
