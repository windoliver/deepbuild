# #4812 evidence: readouts to the decimals their slots name

`node docs/evidence/4812/shoot.mjs` draws #4356's scene (`docs/evidence/4356/README.md`: a free plank under 1 N·m, two hinges and a slider, each speed written to a readout) through `deep-gpu`'s `view3d`, 2 s at 30 fps, and writes `<as>-stills.png` (frames at 0, 0.5, 1 and 2 s, left to right, then top to bottom) and `<as>-check.json` (the readouts' templates and each frame's hash). Build `cargo build --locked --bin deep-gpu` first; it needs ffmpeg and macOS, because the GPU layer uses a Metal device.

- `SHOOT_AS=before`, with the merge base's `deep-gpu`: the templates name no decimals, `ω_z = {value/2} °/s`, and the readouts show every digit, `114.59436798095703 °/s`.
- `SHOOT_AS=after`, with the head's `deep-gpu`: the same templates name their decimals, `{value/2:.1}`, `{value:.1}` for the hinges and `{value:.2}` for the slider, and read `114.6 °/s`, `90.0 °/s` and `1.50 m/s`.
