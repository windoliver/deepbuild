# Spike #4284: where a batch of worlds spends its time

Issue #4284 asks where the time goes when many worlds step at once: the pinned backend on every core through the
real step, and a way on the GPU only where that falls short. This spike reads it on main at `c228d141b`, on one
reference Mac, a Mac17,10 (Apple M5 Max, 18 cores), shared with other sessions. Every time here is a reading with
the machine's one-minute load at its start and end; none is a budget. The proof is `tests/acceptance/4284/`, written
blind from the issue before this spike. The programs are in [`spikes/4284/`](../../../spikes/4284/README.md), every
number below is in `record.json`, and each section's raw readings are in `raw/`.

**What it reads.**

- **Every core.** A batch of small worlds on 18 threads steps 1.16 million times a second on the backend, 566,000
  through the wrapper's bake and 438,000 with a piece's logic played beside it, at a load near 50. The figure of 30
  steps 190,000, 65,000 and 52,000 times; 800 boxes 8,755, 6,321 and 4,554 times. 18 threads gave 4.8 to 7.8 times
  one thread's rate, on a machine whose other sessions held a load of 40 to 53.
- **A step's parts.** Rapier's own solve is 61% to 72% of a wrapper step. The step hash is the next largest part,
  16% to 20%, then the ring, 5% to 10%. The occurrences are under 1%. A piece's logic adds 2.9 to 3.7 µs a step,
  whatever the world. Starting one run costs 63 µs to 3.8 ms for the wrapper and 0.4 to 4.4 ms with the logic, most
  of the difference the logic's module.
- **Copies.** In a batch on every core each copy hashes the same as itself stepped alone at all ten checkpoints, in
  all three worlds. The planted batch whose copies share one buffer differs at once: copy 0 at step 60.
- **The kit on the GPU.** Float and integer steps read free fall 4.946 m, the projectile 10.135 m, the bounce
  0.788 m and the slide 3.165 m, inside the kit's tolerances. Float runs repeat and compute as `same_machine`.
  Integer steps hash the same on the GPU, on the CPU natively and in wasm32, and compute as `exact`. At 1/64 µm an
  i32 holds ±33.55 m: the free fall and the projectile leave it after their answers, at steps 358 and 416, and wrap
  alike everywhere. The second machine's GPU is BLOCKED: none on hand can open `deep-gpu`'s Vulkan device.
- **The crossing.** The GPU first steps more a second than every core for the slide in float steps at 64 copies, by
  1.17 times, at a load of 63. Every fixture both ways crosses at 1,024 copies, by 3 to 15 times, and at 4,096 by 22
  to 53 times.

## How the readings were taken

- **The worlds.** `physics.world@1` documents checked by `deep_canvas_physics::check` and built by the wrapper, at the
  design's defaults (120 steps a second, 4 solver iterations, gravity 9.81). The cart with its pole: two bodies, a
  slider and a hinge. The figure: 30 capsules on 29 ball joints on a floor. 800 boxes in a 20 by 40 grid on a
  floor. Every body is kept awake; the backend way counts none asleep after its 600 steps. Each copy starts a little
  apart from the next, so copies hash apart.
- **The three ways.** `backend` loads the world the wrapper built into Rapier's own `PhysicsWorld` and calls its
  `step`. `wrapper` is the bake a fit or a playtest's hub asks for: `deep_physics_rapier::runner::Run::answer` with
  `call: "bake"`. `replica` plays a one-item logic piece (a WebAssembly program counting its steps, at 120 steps a
  second) through `deep_logic::play::play`, then makes the same bake. Today's replica doesn't step a world: it plays
  logic alone and reads a world through its track (`crates/deep-app/Cargo.toml` builds `deep-play` without
  physics). So this way is a replica that would step one, in one process; the process a playtest starts for each run
  isn't in it.
- **A batch.** Copies dealt round the threads, each copy stepped to the end on its thread, steps a second the batch's
  steps over its wall time: 600 steps a copy, sized so each row ran 2 to 10 seconds.
- **The parts.** The bake's step loop is private, so the probe runs the same loop (`motor::step`,
  `occurrence::sorted`, `golden::step_hash`, the ring) with a clock around each part. Its step hashes equal the bake's,
  checkpoint for checkpoint. The backend step is `motor::step`: Rapier's solve, read from the wrapper's own clock,
  and the wrapper around it. The whole is a separate clock around the loop, so the parts' sum is read against it, not
  made from it.
- **The GPU.** Each fixture is one compute operator stepped at 120 steps a second (#252), one copy an element, its
  state carried from step to step: x, y and their speeds. Float steps work in metres; integer steps in 1/64 µm with
  each step's speed change rounded once. The state is read every step of a 600-step run, at 64 copies; copy 0's
  path gives the answer. A timed run draws 11 frames a second of document time apart, 1,200 steps a copy, and its
  time is the frames' own wall time from `deep-gpu`'s timings, release build. Every core's rate beside it is the kit's
  world for the same fixture through the bake, on 18 threads, at the same copies and steps.
- **Hashes.** FNV-1a over each checkpoint's state, every 60 steps. For the integer steps, over all 64 copies' words,
  the same on the GPU, natively and in wasm32.

## Steps a second

| world | way | threads | steps a second | machine | load at start | load at end |
|---|---|--:|--:|---|--:|--:|
| cart_pole | backend | 1 | 194,292 | Mac17,10 | 53.20 | 51.18 |
| cart_pole | backend | 18 | 1,158,455 | Mac17,10 | 51.18 | 51.18 |
| cart_pole | wrapper | 1 | 104,696 | Mac17,10 | 51.18 | 49.65 |
| cart_pole | wrapper | 18 | 566,266 | Mac17,10 | 49.65 | 50.56 |
| cart_pole | replica | 1 | 77,746 | Mac17,10 | 50.56 | 47.69 |
| cart_pole | replica | 18 | 438,039 | Mac17,10 | 47.69 | 50.11 |
| figure_30 | backend | 1 | 24,308 | Mac17,10 | 50.11 | 46.98 |
| figure_30 | backend | 18 | 190,204 | Mac17,10 | 46.98 | 46.98 |
| figure_30 | wrapper | 1 | 10,458 | Mac17,10 | 46.98 | 44.26 |
| figure_30 | wrapper | 18 | 65,297 | Mac17,10 | 44.26 | 43.61 |
| figure_30 | replica | 1 | 10,321 | Mac17,10 | 43.61 | 41.88 |
| figure_30 | replica | 18 | 52,387 | Mac17,10 | 41.88 | 42.53 |
| boxes_800 | backend | 1 | 1,593 | Mac17,10 | 42.53 | 41.85 |
| boxes_800 | backend | 18 | 8,755 | Mac17,10 | 41.85 | 42.90 |
| boxes_800 | wrapper | 1 | 904 | Mac17,10 | 42.90 | 40.83 |
| boxes_800 | wrapper | 18 | 6,321 | Mac17,10 | 40.83 | 40.12 |
| boxes_800 | replica | 1 | 947 | Mac17,10 | 40.12 | 40.03 |
| boxes_800 | replica | 18 | 4,554 | Mac17,10 | 40.03 | 40.08 |

The bake does more per step than its loop's parts: one thread steps the cart in 9.6 µs through it against the loop's
6.7, the figure in 96 µs against 72 and 800 boxes in 1.11 ms against 0.93. That difference is the bake call's own
work around the loop, and the parts below don't split it.

## Where a step's time goes

One thread, 600 steps a copy, the mean step. Backend step is `motor::step`; "of it Rapier" is Rapier's solve within
it. The parts sum to the whole within 0.6%. Start a run is building the world (and, for the replica, compiling and
starting the piece's logic and playing its first step).

| world | way | whole step (ns) | backend step | of it Rapier | occurrences | hash | ring | logic | parts sum | start a run (µs) | load at start |
|---|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| cart_pole | wrapper | 6,724 | 5,021 | 4,641 | 32 | 1,314 | 315 | 0 | 6,682 (-0.6%) | 63.2 | 59.54 |
| cart_pole | replica | 10,820 | 5,321 | 4,934 | 36 | 1,344 | 317 | 3,747 | 10,765 (-0.5%) | 396.6 | 59.54 |
| figure_30 | wrapper | 71,577 | 54,422 | 51,346 | 691 | 11,666 | 4,669 | 0 | 71,448 (-0.2%) | 291.5 | 57.86 |
| figure_30 | replica | 74,827 | 54,157 | 51,098 | 834 | 11,426 | 4,805 | 3,522 | 74,744 (-0.1%) | 673.8 | 55.63 |
| boxes_800 | wrapper | 932,582 | 660,181 | 568,450 | 3,854 | 170,765 | 97,314 | 0 | 932,114 (-0.1%) | 3,758.5 | 55.63 |
| boxes_800 | replica | 916,697 | 637,693 | 546,563 | 3,214 | 172,171 | 100,149 | 2,860 | 916,087 (-0.1%) | 4,353.1 | 54.62 |

## Copies side by side

| world | copies | threads | checkpoints | each copy against itself alone | load at start |
|---|--:|--:|---|---|--:|
| cart_pole | 36 | 18 | 60 to 600, every 60 | all equal | 32.52 |
| figure_30 | 36 | 18 | 60 to 600, every 60 | all equal | 31.12 |
| boxes_800 | 18 | 18 | 60 to 600, every 60 | all equal | 31.12 |
| cart_pole, one shared buffer | 36 | 18 | 60 to 600, every 60 | 35 copies differ; the check reads "copy 0 differs from itself stepped alone at step 60" | 28.58 |

The batch and the alone runs are the wrapper's bake; alone is a fresh process stepping one copy on one thread. In the
planted batch every copy is built from one buffer that the last copy's world was written into last, so each copy but
the last steps the last copy's world.

## The kit on the GPU

| fixture | steps | on | machine | measured (m) | class | runs | hash of the ten checkpoints |
|---|---|---|---|--:|---|--:|---|
| free_fall | float | gpu | reference | 4.9459 | same_machine | 2 | `5d93bf0e2b6fcd59` |
| free_fall | integer | gpu | reference | 4.9459 | exact | 1 | `f9a546e87a71d825` |
| free_fall | integer | cpu_native | reference | 4.9459 | exact | 1 | `f9a546e87a71d825` |
| free_fall | integer | cpu_wasm32 | reference | 4.9459 | exact | 1 | `f9a546e87a71d825` |
| projectile | float | gpu | reference | 10.1348 | same_machine | 2 | `eb92d32a7fe4af6c` |
| projectile | integer | gpu | reference | 10.1348 | exact | 1 | `79149594d7a5b825` |
| projectile | integer | cpu_native | reference | 10.1348 | exact | 1 | `79149594d7a5b825` |
| projectile | integer | cpu_wasm32 | reference | 10.1348 | exact | 1 | `79149594d7a5b825` |
| bounce | float | gpu | reference | 0.7881 | same_machine | 2 | `16a5b088947e9525` |
| bounce | integer | gpu | reference | 0.7881 | exact | 1 | `fe649c5d405fb925` |
| bounce | integer | cpu_native | reference | 0.7881 | exact | 1 | `fe649c5d405fb925` |
| bounce | integer | cpu_wasm32 | reference | 0.7881 | exact | 1 | `fe649c5d405fb925` |
| slide | float | gpu | reference | 3.1647 | same_machine | 2 | `18cacbb55227c701` |
| slide | integer | gpu | reference | 3.1647 | exact | 1 | `383982a4270a3aa5` |
| slide | integer | cpu_native | reference | 3.1647 | exact | 1 | `383982a4270a3aa5` |
| slide | integer | cpu_wasm32 | reference | 3.1647 | exact | 1 | `383982a4270a3aa5` |

The kit's answers are 4.905 m (within 1%), 10.19 m (1%), 0.81 m (3%) and 3.186 m (3%). The float and integer paths
read the same metres to four places. Both step speed before place, once a step at 1/120 s, which is the 0.8% the free
fall reads over 4.905 m and the 2.7% the bounce reads under 0.81 m. A float operator declared `exact` is refused at
check, naming its first float step (`not_exact`). The integer rows on a second machine's GPU are BLOCKED, so whether another
GPU gives the same bits is not read. The Spark has no GPU. The one other GPU machine on hand, a Linux x86_64 node with
an NVIDIA data-center GPU, ran `deep-gpu` built from this commit, but its NVIDIA driver loads no Vulkan instance
there: the node has no `/dev/nvidia-modeset`, and `deep-gpu` steps on Vulkan only on Linux (#70). With that device in
place, `measure.mjs second` reads the rows unchanged.

**The integer range.** At 1/64 µm a unit, an i32 holds ±33.55 m. The free fall passes −33.55 m at step 358 and the
projectile at step 416, and from there their integer state wraps. The GPU, native code and wasm32 wrap alike, so the
hashes still agree, but the checkpoints from step 360 of the free fall (5 of 10) and from step 420 of the projectile
(4 of 10) hash wrapped positions. Both answers are read before that, at steps 120 and 172. The bounce and the slide
stay in range. The check accepts these integer operators with no declared range (#4924). Every step read back, drawn against
the float steps and wasm32, is in `docs/evidence/4284`.

**The check's class.** On main the check gave every stepped operator at least `same_machine`, whatever its steps
(#252). The design says integer steps are `exact`. This spike changes `crates/deep-canvas-effects/src/check/inner.rs`
so a stepped operator's carried state takes its steps' class: integer steps `exact`, float steps `same_machine` as
before. #252's flock and #853's particles step floats and keep `same_machine`.

## The GPU against every core

| fixture | steps | copies | GPU steps a second | every core steps a second | GPU over every core | load at start |
|---|---|--:|--:|--:|--:|--:|
| free_fall | float | 64 | 481,102 | 1,148,042 | 0.42× | 67.37 |
| free_fall | float | 1,024 | 8,464,595 | 1,333,244 | 6.35× | 65.09 |
| free_fall | float | 4,096 | 63,234,273 | 1,186,362 | 53.30× | 65.09 |
| free_fall | integer | 64 | 712,468 | 1,148,042 | 0.62× | 65.09 |
| free_fall | integer | 1,024 | 11,460,571 | 1,333,244 | 8.60× | 65.09 |
| free_fall | integer | 4,096 | 25,619,353 | 1,186,362 | 21.59× | 65.09 |
| projectile | float | 64 | 500,471 | 1,388,563 | 0.36× | 65.09 |
| projectile | float | 1,024 | 9,358,022 | 1,524,086 | 6.14× | 65.09 |
| projectile | float | 4,096 | 37,920,562 | 1,366,077 | 27.76× | 65.09 |
| projectile | integer | 64 | 465,403 | 1,388,563 | 0.34× | 65.09 |
| projectile | integer | 1,024 | 6,637,450 | 1,524,086 | 4.36× | 65.09 |
| projectile | integer | 4,096 | 61,752,429 | 1,366,077 | 45.20× | 63.00 |
| bounce | float | 64 | 911,561 | 1,741,251 | 0.52× | 63.00 |
| bounce | float | 1,024 | 15,424,348 | 1,327,068 | 11.62× | 63.00 |
| bounce | float | 4,096 | 30,628,593 | 1,034,786 | 29.60× | 63.00 |
| bounce | integer | 64 | 484,091 | 1,741,251 | 0.28× | 63.00 |
| bounce | integer | 1,024 | 3,937,292 | 1,327,068 | 2.97× | 63.00 |
| bounce | integer | 4,096 | 49,672,254 | 1,034,786 | 48.00× | 63.00 |
| slide | float | 64 | 761,533 | 651,579 | 1.17× | 63.00 |
| slide | float | 1,024 | 13,823,491 | 902,667 | 15.31× | 63.00 |
| slide | float | 4,096 | 25,078,521 | 933,168 | 26.87× | 63.00 |
| slide | integer | 64 | 313,039 | 651,579 | 0.48× | 60.28 |
| slide | integer | 1,024 | 5,166,756 | 902,667 | 5.72× | 60.28 |
| slide | integer | 4,096 | 48,804,713 | 933,168 | 52.30× | 60.28 |

At 64 copies the GPU's time is a dispatch a step, about 8 to 31 ms a frame of 120 steps whatever the copies, so it
steps 0.3 to 0.9 million a second and every core steps 0.65 to 1.74 million. The one 64-copy row past every core is
the slide in float steps, 1.17 times, at a load of 63. On an earlier run with a debug `deep-gpu` at a load of 30 to
46, no 64-copy row crossed. At 1,024 copies every row crosses. The GPU's rows draw a 64 by 64 frame beside the steps
and the every-core rows build each copy's world, so both rates are of a batch as a caller would run it. The GPU
steps only one-body worlds here: joints and a body against a body on the GPU aren't in this task, so the figure and
the boxes have no GPU row.

## What isn't read

- The second machine's GPU, BLOCKED: no second machine on hand opens a Vulkan device.
- The process a playtest starts for each run, and a replica that steps a world, which doesn't exist yet.
- What the bake does per step outside its loop's parts, read only as a difference.
- A quiet machine: the load was 28 to 67 through the readings, and the every-core rates moved by up to 2.6 times
  between runs at different loads.

## Proposed design lines

- A batch steps one world a thread on every core through the wrapper's step, each copy in its own buffers, and its
  check compares each copy's hashes with that copy stepped alone at the ring's checkpoints.
- A batch may skip the ring and the occurrences for a run no reader asks for, and hash only at checkpoints: the hash
  is 16% to 20% of a step and the ring 5% to 10%.
- A batch starts each world and each piece's logic once a run in one process: a run's start is 0.06 to 4.4 ms, and a
  playtest's process a run is not needed for it.
- A way on the GPU is worth building for one-body worlds past about 1,024 copies, where every fixture stepped 3 to 15
  times every core; at 64 copies it is bound by a dispatch a step.
- Such a world takes the class of its steps: `exact` in integer steps, which hash the same on the GPU, natively and
  in wasm32, and `same_machine` in float steps.
- A world on the GPU is refused unless it is `exact` wherever its state feeds a check or a golden read on another
  machine; a `same_machine` world compares only on the machine that recorded it.
- An integer world declares the range its state keeps, and the check refuses a step that can leave it, as it refuses
  a float step that can overflow: at 1/64 µm an i32 holds ±33.55 m, which a body falling from 10 m leaves in 3 s.
