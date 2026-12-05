# #4355 evidence: a body's inertia as a full tensor

`node docs/evidence/4355/shoot.mjs` draws three runs through `deep-gpu`'s `view3d` and checks every frame against `deep-physics`'s own bake of the same world. Run it from the repository root after `cargo build --locked --bin deep-gpu --bin deep-physics`. It needs ffmpeg and macOS (the GPU layer's Metal device). It writes `stills.png`, `tilted.apng` and `check.json` beside itself, and exits 1 when a frame is off its bake, the two real runs part, or a planted bake reads as the real frames.

## The runs

Each is a 1 kg plank, 0.7 × 0.3 × 0.04 m, in zero gravity at 120 Hz and 4 substeps. A couple of two opposite pokes at step 0 gives it an angular impulse of 0.025 N·m·s about world x. The teal line is the axis the bake says it spins about after the first step.

| Column | World | Drawn by |
|---|---|---|
| 1 | `inertia: [0.055, 0.055, 0.1, -0.045, 0, 0]`, the issue's tensor: principal moments `[0.01, 0.1, 0.1]` turned 45° about Z. The body is unturned, and the plank's shape use is turned 45° so it lies along the small moment's axis | `view3d`, which bakes the world itself with the poke track |
| 2 | `inertia: [0.01, 0.1, 0.1]` on a body turned 45° about Z in its `pose`: the same body written the other way (AC2) | `view3d`, as column 1 |
| 3 | Column 1's world under `deep-physics --planted inertia_off_diagonal_dropped`, which keeps only the tensor's diagonal | `view3d`, posing the plank from the planted bake frame by frame (a planted program can't run inside `view3d`) |

`stills.png` shows the three columns at 0, 1, 2 and 4 s, top to bottom. `tilted.apng` plays the 4 s at 30 fps.

## Readings (`check.json`)

| | ω after the couple, deg/s |
|---|---|
| Worked: `I⁻¹ · 0.025 (1, 0, 0)` | (78.7817, 64.4578, 0) |
| Column 1, tensor | (78.7809, 64.4571, 0.1343) |
| Column 2, turned body | (78.7808, 64.4569, 0.1343) |
| Column 3, planted | (26.0435, 0, 0) |

The backend's ω_z of 0.13 °/s, where the worked answer has 0, is 0.13% of |ω|, inside the 1% the kit's fixture and AC1 allow.

- Columns 1 and 2: their planks are at most 0.08° apart at any step over 4 s.
- Columns 1 and 3: their planks are at most 179.82° apart over 4 s. The planted body spins about x alone, at about a quarter of the speed (26.04 against 101.80 °/s).
- Every frame of every column is on its own bake within 0.41 px in place, 0.19° in turn and 1.36 px in size (room: 1 px, 0.5°, 1.5 px).
- Held to the planted bake, column 1's frames read 35.04° and 81.56 px off it; column 3's frames held to the real bake read 35.08° and 81.79 px off.
