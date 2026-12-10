# 0071: The shaper oversamples through the limiter's filters

Status: accepted (#4398).

## Decision

`Shaper::process` interpolates each channel to `oversample` times the rate with the loudness bake's Kaiser phases (`analysis::loudness::interpolator`), applies `curve(10^(drive ÷ 20)·x)` to every point, and decimates with the same phases read backwards over the points within 8 samples of each output, scaled by 1 ÷ `oversample`. The interpolator reads 8 samples ahead and the decimator 7 more, so the shaper's latency is 15 samples at either factor. Dry is taken 15 samples back, so `mix` blends aligned signals.

## Why the latency and the tail follow the limiter

The shaper's state is its last 16 inputs and the last 16 intervals of shaped points, checkpointed with the other processors' state, so a seek restores it and equals a play. Its latency joins the bus latency alignment like the limiter's. Its tail is its latency, as the limiter's is, so the last samples reach the output; the design's "tail 0" for shaper held while it was memoryless.

## Any other `oversample`

A value of 4 or more runs at 4, anything else at 2.
