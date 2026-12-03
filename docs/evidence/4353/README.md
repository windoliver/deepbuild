# #4353 evidence: a dynamic body with no shapes keeps its written mass

Recorded on 2026-12-02 on this Mac, from debug builds of `deep-physics` and `deep-gpu` at the merge base 8d10937f7 and at this
change. `deep-gpu run`'s `view3d` bakes each 3D world itself and draws its `final` target at 480 × 360, 60 fps, with the
look of #182 (`docs/evidence/182/look.json`). The 2D world has no `view3d` path: its outputs aren't run in 2D yet (#2098's
follow-up), so its two pictures pose the body at the state `deep-physics` baked. No test reads these files. The numbers
below are in `check.json` and come from the same runs.

## Pictures and clips

In each file the merge base is on the left and this change on the right.

| File | What it shows |
|---|---|
| `fall.png`, `fall.mp4` (1 s at half speed) | Three shapeless 3D bodies, 2 kg each, at 120 Hz with 4 substeps and gravity −9.81. Sand is `faller` with `inertia` 0.5. Teal is a point mass with no `inertia`. The stone bar is `spinner`, with `inertia` 0.5, turned by a hinge motor about Z that is capped at 1 N·m. The lines are y = 10 m and y = 5.095 m. In the stills, the top row is 0 s and the bottom row 1 s. |
| `chain.png`, `chain.mp4` (1 s at half speed) | The suite's `gimbal-chain.urdf` imported as is. Its `gimbal` link (teal) has `<inertial>` and only a `<visual>`. The pale chain behind it is the same file with that link's `<visual>` written as `<collision>`. |
| `flat.png` | The same 2 kg shapeless body in a 2D world, at 0 s (top) and 1 s (bottom). |

## Readings

| | Merge base | This change |
|---|---|---|
| `faller` mass output | 0 kg | 2 kg |
| `faller` and the point mass at 1 s | y = 10 m, never moves | y = 5.0848 m (5.095 m within 1%) |
| Point mass angular velocity | 0 | 0 at every step |
| `spinner` at 1 s | 114.59°/s | 114.59°/s (2.0 rad/s) |
| `gimbal` most off the shaped chain over 1 s | 356.7 mm | 0 mm |
| 2D body at 1 s | y = 10 m | y = 5.0848 m |
| A shapeless dynamic body with no `mass`, 3D and 2D | built at 0 kg, no issue | `physics.missing_field` at `bodies/faller/mass` |

The `spinner` reads the same on both sides. A hinge on a shapeless body reached its written inertia at the base too. The
blind suite's torque test fails at the base on its mass and fall halves, not on the turn.

## How the pictures are held to the bakes

`shoot.mjs` reads every frame's pixels. It finds each body by its colour and compares where it is drawn with where that
side's own bake puts it at that frame's step. It also compares the spinner's drawn angle with its baked turn.

- **Each side against its own bake:** within 0.83 px for the falling bodies, 0.29° for the spinner, and 0.38 px (base)
  and 0.1 px (change) for `gimbal`.
- **Each side's frames against the other side's bake:** they read 295 px off for the falling bodies and 78 px off for
  `gimbal`. So the check can tell the two programs apart.

The script also fails when this change misses one of the issue's numbers.

Run it from the repository root, after building `deep-gpu` and `deep-physics` at both commits:

```sh
BASE_TARGET_DIR=<target folder of the merge-base build> node docs/evidence/4353/shoot.mjs
```

It needs ffmpeg with libx264, and macOS for the GPU layer's Metal device. It rewrites the files here and prints their
SHA-256s.
