# #4797 evidence

Made on 2026-12-05 on a Mac17,10 (Apple M5 Max), from a release `deep-gpu` built at `a51120bde`, with
[`run.mts`](run.mts): #1903's every-pass scene through the `envelope` call on Metal at two sizes the showpiece class
admits, 3 s runs and no first frame wait. The Mac was shared and loaded (load average about 7); byte counts don't depend
on load. [`readings.json`](readings.json) holds each size's scene fixture. To take them again, from the checkout root:

```
cargo build --locked --release --bin deep-gpu
node docs/evidence/4797/run.mts target/release/deep-gpu
```

## What the device held

| Size | Device peak | Check's estimate | Device over estimate |
|---|---|---|---|
| 2560 × 1600 | 464,551,936 B | 457,703,923 B | 1.5% |
| 1280 × 800 | 323,043,328 B | 317,415,923 B | 1.7% |

Both sizes fit at the showpiece's floors, internal scale 0.5 and no history window, so bytes grow with pixels on one
line. The estimates lie on it: 45.67 B a pixel through the two sizes reaches 623,231,406 B at 3456 × 2234, the
623,232,072 B the check names there. The device's line, 46.06 B a pixel, reaches 631,520,301 B, which the estimate is
1.3% under.

## Why #1903's reading no longer holds

#2189's test compared the check's full-screen bytes with #1903's 2026-11-10 device peak, less what the half-size mirror
gave back: 557,318,144 B. At that reading the scene's shadowed lamp held no local shadow map ([#2189's
breakdown](../2189/README.md)). Shadow tiles (#2034) since keep one 4096² atlas for the lamp in the view's renderer and
another in the mirror's (`lend.rs` gives a mirror its own locals), 67,108,864 B each. The estimate counts both, and the
readings above show the device holds them: without them the device would sit 134 MB under the estimate, not 1.5% over.

The scene can't be read at full screen now: the check refuses it there, at 623 MB against 95% of the class's 512 MB. The
test takes the device's full-screen bytes from the line through these two readings.
