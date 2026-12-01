# #227: the pictures of the check run

Written by `tests/acceptance/227/taste.test.ts` on the branch merged with main at `91f756592`, from the canvas's own frames (`deep-canvas-render raster`), and copied here from `target/acceptance/227/`. The taste call on them is `tests/acceptance/227/TASTE.json`, which names each file by its SHA-256.

| File | What it shows |
|---|---|
| `petersen-circular.png` | The Petersen graph laid out `circular` by the first-party pack, at the places the document's check wrote |
| `petersen-force.png` | The same graph laid out `force` with seed 7 |
| `glide-25.png`, `glide-50.png`, `glide-75.png` | The graph a quarter, half and three quarters of the way from a pinned layout in three levels to the ring |
| `glide.apng` | The recording, 9 s at 20 frames a second: the graph grows node by node by `appear`, then glides to the ring by `mix` |
