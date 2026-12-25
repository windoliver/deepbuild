# #1391 criterion 3, blind redraft: the furnace's noise value

Written blind from issue #1391, its design, the base `658b8cd641` and the first draft's own record. No implementation
was read. Nobody edits these files; a dispute goes to a further blind redraft.

| AC | ID | Criterion |
| --- | --- | --- |
| 3 | `#1391.9c2a442a` | The furnace and Cornell box hold #178's 1% with stopping on |

`ac3-furnace-cornell.test.ts` stands in for `tests/acceptance/1391/ac3-furnace-cornell.test.ts`, which
`scripts/lanes-lists.mjs` now keeps by hand only. One value changed: the furnace's `stop.noise`, from 0.0005 to 1e-6. The
criterion, the 1% on every pixel, the scene, the 2,048 ceiling and "a tile stops early" are as they were. The Cornell test
is the first draft's, unchanged, and is here because a file is replaced whole. Helpers, scenes and surfaces are those of
`tests/acceptance/1391/`.

## The dispute, upheld

A tile's error is the mean over its 256 pixels, so `noise` N lets one pixel differ by up to 256 N when the rest are exact.
At 0.0005 that is 12.8%, against the test's 1%. The value did not imply the assertion, so a right program could fail by
its frame's seed. The dispute reported one pixel at 0.9899 and other seeds passing or failing.

## The value

At 1e-6 the 256 N allowance is 0.0256%, 39 times under 1%. That alone is no proof, since two noisy halves can agree by
chance while both are off, so the chance was worked out with a random walk. One pixel (or four) of a tile is noisy, the
rest exact; checkpoints fall every 64 samples, three in a row stop the tile, and 2,048 is the ceiling. A pixel's
noise is its relative standard deviation a sample. The base's worst pixel was 0.92% off at 1,024 samples, which is
about 0.065 if that was a 4.5 sigma pixel; 0.09 is a harsher case. Chance that a tile ends with a pixel over 1% off
(200,000 tiles, or 50,000 with four noisy pixels, Gaussian halves), when the estimate is half the halves' difference,
the laxer reading of `noise`:

| `noise` | one pixel, 0.065 | one pixel, 0.09 | four pixels, 0.065 |
| --- | --- | --- | --- |
| 0.0005 | 3.3% | 12% | 13% |
| 3.9e-5 (256 N = 1%) | 2.7% | 9.0% | 0.60% |
| 7.8e-6 | 0.29% | 1.2% | 0 seen |
| 1e-6 | 0.002% | 0.011% | 0 seen |

So 1% ÷ 256 is itself too loose, and 1e-6 leaves the seed almost no say. These are chances under a model, not a bound.

## What it costs

Few tiles with a noisy pixel stop now, so nearly all run to the ceiling, where each half holds #178's 1,024 samples. The
tiles that stop are the exact ones: at the base, two finals of different seeds agree exactly in at least half the
furnace's tiles. The furnace so shows that stopping leaves it whole, not that a noisy tile stops well; the Cornell box
(`noise` 0.03) and criterion 2 hold that.

## Run

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/1391-redraft-ac3 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
```

Not run, at the base or anywhere. The first draft failed at the base because `receipt.final.samples` stays a number under
`path.stop`; this file reads the same field first, so it should fail there the same way.
