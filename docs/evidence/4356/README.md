# #4356 evidence: speeds read as outputs

To make these files, run `node docs/evidence/4356/shoot.mjs` from the repository root. Build first with `cargo build --locked --bin deep-gpu --bin deep-physics`. The script needs ffmpeg and macOS, because the GPU layer uses a Metal device.

The script draws one scene through `deep-gpu`'s `view3d`, 2 s at 30 fps. It writes `after-stills.png` (frames at 0, 0.5, 1 and 2 s, left to right, then top to bottom), `after.mp4` and `after-check.json`. It exits 1 when the scene isn't drawn or when a reading behind a readout is more than 1% off its worked value.

## The scene

The world has zero gravity and runs at 120 Hz with 4 substeps. Four outputs write to readouts at the top left:

| Readout | Output | Moving part |
|---|---|---|
| `ω_z = {value/2} °/s` | `read: angular_velocity` from the free plank | Inertia 0.5 kg·m². A couple of pokes at ±0.3 m on each step gives a constant 1 N·m about Z. |
| `{value} °/s` | `read: joint_velocity` from the separate hinge | Velocity motor at 90°/s |
| `{value} °/s` | `read: joint_velocity` from the articulated hinge | The same motor on an `articulated: true` joint |
| `{value} m/s` | `read: joint_velocity` from the slider | Velocity motor at 1.5 m/s |

Further `read: pose` outputs pose each drawn part from the same world.

## What the pictures show (`after-check.json`)

| | 0.5 s | 1 s | 2 s | Worked |
|---|---|---|---|---|
| Plank ω_z, °/s | 57.30 | 114.594 | 229.195 | τt ÷ I: 57.30, 114.592, 229.183 |
| Separate hinge, °/s | 90.05 | 89.995 | 89.984 | 90 |
| Articulated hinge, °/s | 89.668 | 89.668 | 89.668 | 90 |
| Slider, m/s | 1.5000 | 1.5000 | 1.5000 | 1.5 |

The drawn motion agrees with the readouts:
- **Plank:** it turns ½αt² = t² rad: about 14° at 0.5 s, 57° at 1 s and 229° at 2 s.
- **Hinges:** both turn 45°, 90° and 180°.
- **Slider car:** at 150 px/m, it travels 0.73, 1.49 and 2.99 m.

The articulated hinge reads 0.37% under its motor's target, and this is the engine's real speed, not a read error. Its `joint_coordinate`, baked at 120 Hz, climbs 89.667° from 1 s to 2 s against the 89.668 °/s that `joint_velocity` reads. The separate hinge climbs 90.002° against 89.99 °/s.

## Before

There is no picture from before the change. The merge base refuses both reads at check (`physics.missing_field` at `outputs/<id>/read`; see `tests/acceptance/4356/BASE-FAILURE.txt`), so the scene can't be drawn there.

A readout shows `{value}` at full precision: templates have no number format yet. That is a follow-up, outside this issue.
