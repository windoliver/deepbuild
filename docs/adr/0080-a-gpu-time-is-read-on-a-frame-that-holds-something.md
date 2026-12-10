# 0080: A GPU time is read on a frame that holds something

Status: accepted (#4816).

On Apple's GPU a render target is kept compressed without loss, so a pass over a flat target reads a fraction of what the same pass costs over a frame that holds something, and a pass that keeps its target writes back only the tiles it drew in. A frame a GPU time is read on now states two numbers from its own pixels, and a time read on a frame under either floor is never a PASS and never a coefficient.

## The two numbers

- **Distinct colors, as the golden guard counts them.** `crates/deep-gpu-layer/src/frame_guard.rs` holds the floor, 32 distinct colors and 5% of the pixels off the most common, and `held` counts them. The golden's blank guard (`golden.rs`) reads the same function and constants, so the two can't drift apart.
- **The share written is read against the same frame with nothing drawn.** `written` is the share of the frame's pixels that differ from the frame of the same document, at the same time, size and look, with every item but its camera set `visible: false` (`emptied`). The clear or load of the target is never counted: a pixel the document's passes left as the empty frame has it reads as not written. A sky, a ground or a floor is an item of the document, so a pass that draws one writes those pixels.
- **Why not the share off the most common color.** That is the golden's second number. A frame of forty colored columns over a tenth of a black frame holds 10% off its most common color, over the golden's 5%, while its passes wrote a tenth of the target. Only a reading against the frame with nothing drawn tells the two apart.
- **The floor for the share written is the fixture's.** `frame_budget` takes `written_share`, a fraction, drafted at 0.9 for a full-screen pass when the call doesn't give one.

## Where the guard reads

- **`frame_budget` reads it on the last timed frame's time, drawn once more before the runs.** The reply holds `guard: {colors, off_modal, written, written_share, fails}`. With any number under its floor, a GPU limit that read PASS or FAIL reads INCONCLUSIVE, and the reply's verdict is taken again from its limits. The timed frames themselves are never read back, so the guard adds nothing to what is timed.
- **On wgpu's noop backend there are no pixels to read**, so the reply has no `guard` and the verdict is the time's. A GPU time there only ever comes from a test build's stub meter.
- **The coefficient bench reads the guard of each scene it times** through `frame_budget` with one frame a run, and writes no term for a pass timed on a scene that fails it: the report's `refused` names the pass, the scene and its numbers. A full run keeps the declared term for a refused pass in the file it writes, and `--passes-only`, which times scene3d's two passes alone with no release build, leaves it out of `terms`. `--scene <path>` stands one document in for the bench's three generated scenes, at each one's size.

## The fixtures

- **Each budget class's fixture and the bench's generated scenes draw a fogged sky behind their marks.** As shipped they were four bars, or eight to 64 boxes, over the target's clear: 22 to 30 colors, and 6% to 61% of the frame written. A sky item writes every pixel, and fog toward the sky (`fog: background`, `fog_density` 0.03) shades each mark by its distance, which brings the colors over 32: the camera looks down at the scene, so the sky alone is one color below its horizon.
- **No floor, wall or other geometry was added and no camera moved.** #3507's overdraw count holds a frame where no bar hides another, so geometry behind the bars is out; a camera low enough to see the sky's gradient would change what the classes' timings were taken on more than the background does.
- **The effects bench scene is guarded as it is timed**: under the look that times it, bloom and the ground grid included, with its layer fields left out, since `frame_budget` takes the writer from its connection.
