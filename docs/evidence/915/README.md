# #915: the pictures of the check run

Written by `tests/acceptance/915/taste.test.ts` on the branch merged with main at `62d39f8d5`, from the canvas's own frames (`deep-show run`'s `eval` with `pixels`), and copied here from `target/acceptance/915/`. The taste call on them is `tests/acceptance/915/TASTE.json`, which names each file by its SHA-256.

| File | What it shows |
|---|---|
| `lamp.png` | The lamp at 2 px per W: its own 60 W entering the source as a 120 px band, leaving it as the 12 px band to light and the 108 px band to thermal, with the three labels bound to the source and the two edges |
| `slider.apng` | The recording, 61 frames at 30 a second: the slider from 0 W to 60 W, the light band at 0.1 and the thermal band at 0.9 of it, the labels counting with them |

Before the change there is nothing to draw: the base has no `sankey` entry, so the same document is refused (`tests/acceptance/915/BASE-FAILURE.txt`).
