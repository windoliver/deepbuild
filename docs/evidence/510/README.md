# Pictures for #510

One film, exported twice by the real `deep-show`: once under the rows that ship, once under a pack's rows. The film is
#502's fixture, 480 × 270 at 24 fps for 12 s, with three spoken lines over music. `node docs/evidence/510/shoot.mjs`
draws all of it again after `cargo build --locked --bin deep-show`; it needs ffmpeg and the Samantha voice.

`strip.png`, left to right:

1. `shipped-row-frame-60.png`: frame 60 under `netflix-en-adult`, 42 characters a line. The whole line is one caption.
2. `pack-row-frame-60.png`: the same frame under the pack's caption row `delivery.narrow`, 20 characters a line.
3. `pack-row-frame-100.png`: frame 100 under that row, where the rest of the line is a second caption.

`pack-row-captions.apng` is the whole export under the pack's rows, with its captions appearing in time.

What the two receipts say, from the run that drew these:

| | Rows that ship | The pack's rows |
|---|---|---|
| Loudness row | `r128` | `delivery.broadcast_us` |
| Delivered | −23.00 LUFS, −8.98 dBTP, gain 1.86 dB | −24.00 LUFS, −9.98 dBTP, gain 0.86 dB |
| Caption row | `netflix-en-adult` | `delivery.narrow` |
| Captions | 4 | 5 |

The two exports share 101 of 288 frames: those with no caption, or with one that both rows lay out alike.
