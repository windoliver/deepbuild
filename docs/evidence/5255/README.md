# #5255 evidence: a PQ sky video drawn by the proof binary, before and after

`pictures.mjs` drew these through `deep-gpu run` `view3d` on the reference Mac (Metal, VideoToolbox) in run mac5255e, at head 6eddb68f49 against the merge base b46c5d447e. Each picture is the merge base on the left and this change on the right. `deep-gpu` is the repo's proof binary, not the desktop app, which draws no sky video yet.

The scene is a camera at the origin looking 19.3° up (`target [0, 0.35, -1]`, 70° across 320 px) under a `sky@1` whose background is a 512 × 256 video. The look is `tone_map: none` at EV100 2, a 0.21 scale, so nothing clips.

| Picture | Video | Base | Change |
|---|---|---|---|
| `pq-sky-base-change.png` | HEVC Main10 lossless, BT.2020 PQ, 1,000 cd/m² at the top to 0 at the bottom, its `colr` box nclx 9/16/9 | the PQ code values read as 8-bit sRGB: a flat dark grey | linear radiance: a bright ramp, lighter at the top |
| `bt709-sky-base-change.png` | H.264 8-bit BT.709, luma 16 to 235 top to bottom | the ramp | the same bytes (`bt709_equal: true`) |

The linear target at three pixels down the centre column (`pictures.json`):

| Pixel row | Latitude seen | Expected (cd/m² ÷ 203) | Change | Base |
|---|---|---|---|---|
| 12 | 44.5° | 3.680 | 3.688 | 0.479 |
| 120 | 19.3° | 2.988 | 2.988 | 0.445 |
| 228 | −8.7° | 2.296 | 2.289 | 0.406 |

The expected values follow from the camera's geometry and the ramp, whose light runs linearly in latitude in the equirectangular frame. The change reads within 0.3% of them.

Earlier rounds, kept for the record: in mac5255a and mac5255b the PQ fixture's `colr` box carried no PQ tag (that ffmpeg took the box's tags from the raw frames), so it was read as 8-bit on both sides; the script now tags it through `setparams` and stops unless the box says transfer 16. In mac5255c the filmic look clipped the change to white, and in mac5255d an exposure of −3 (a 6.7× gain) whited every shot.
