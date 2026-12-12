# #4797 evidence

Retaken on 2026-12-11 on a Mac18,1 from a release `deep-gpu` built at `0d5fb8b3a` (Mac-line run i3083r), with
[`run.mts`](run.mts): #1903's every-pass scene through the `envelope` call on Metal at two sizes the showpiece class
admits, 3 s runs and no first frame wait. The Mac was shared (load average up to 14); byte counts don't depend on load.
#3083 stores the geometry pass's multisampled color, which was memoryless before, so the device holds more at each
size. The readings of 2026-12-09 at `9ab14eb95` predate it and no longer matched the device; those of 2026-12-05 at
`a51120bde` predate #2888's 16-bit shadow maps. [`readings.json`](readings.json) holds each size's scene fixture. To take them again, from the checkout root:

```
cargo build --locked --release --bin deep-gpu
node docs/evidence/4797/run.mts target/release/deep-gpu
```

## What the device held

| Size | Device peak | Check's estimate | Device over estimate |
|---|---|---|---|
| 2560 × 1600 | 371,621,888 B | 364,446,195 B | 2.0% |
| 1280 × 800 | 199,229,440 B | 193,438,195 B | 3.0% |

Both sizes fit at the showpiece's floors, internal scale 0.5 and no history window, so bytes grow with pixels on one
line. The estimates lie on it: 55.67 B a pixel through the two sizes reaches 566,221,384 B at 3456 × 2234, the
566,221,384 B the check names there. The device's line, 56.12 B a pixel, reaches 575,030,610 B, which the estimate is
1.5% under.

## Why #1903's reading no longer holds

#2189's test compared the check's full-screen bytes with #1903's 2026-11-10 device peak, less what the half-size mirror
gave back: 557,318,144 B. At that reading the scene's shadowed lamp held no local shadow map ([#2189's
breakdown](../2189/README.md)). Shadow tiles (#2034) since keep one 4096² atlas for the lamp in the view's renderer and
another in the mirror's (`lend.rs` gives a mirror its own locals), 67,108,864 B each. The estimate counts both, and the
readings above show the device holds them: without them the device would sit 134 MB under the estimate, not 2.2% over.

The scene can't be read at full screen now: the check refuses it there, at 566 MB against 95% of the class's 512 MB. The
test takes the device's full-screen bytes from the line through these two readings.
