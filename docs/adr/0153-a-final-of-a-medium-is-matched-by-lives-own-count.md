# 0153: A final of a medium is matched by live's own count

Status: accepted (#6293).

`final.match` compares a final's mean log luminance with the live frame's, within 0.33 EV. Live counts one scatter in a medium and a final counts them all, so a right final of #1394's thick cloud read 2.9 EV over and was refused. Decisions in `crates/deep-scene3d-render/src/path_media.wgsl` (`lit_as_live`), `crates/deep-scene3d-render/src/path.rs` and `crates/deep-gpu-layer/src/finals.rs`.

- **The match counts light as live does; live doesn't learn to count like a final.** A live term that stands for the later scatters would be a fit, tuned on some clouds and wrong for the next one. It would change every live picture with a medium and cost each of its frames time. The match needs neither: the same frame is traced a second time, counting what live counts, and the two are then one quantity.
- **A final within the limit passes, as it always has. One brighter than that passes only where the count as live's is within it.** So nothing that passed is refused, and a cloud 1 EV too bright still is: the plant brightens both traces.
- **A final too dark is still refused.** Later scatters only add light, so they never explain a dark final. One comes out darker where live draws no shadow: of a cloud on the ground or on the fog beneath it (#1388), or of a mountain on a cloud. Its final then shows a dark that nobody saw on the canvas. And a fog with no end lets no sun in at all: its final is black, 11 EV under live.
- **One scatter alone isn't live's count.** Live lights a surface as though the air were clear, and lets the sky reach a scatter in a fog undimmed, which stands for the sky's later scatters. A trace that stopped at one scatter and kept the rest of a final's rules put a camera inside a fog under a sky 2.1 EV under live.
- **So the second trace keeps live's rules as its shaders write them** (`volumes.wgsl`, `smoke_volume.wgsl`). The sky's light comes half from straight above and half from straight below; a smoke dims it along that vertical, a cloud too, at its full density times its coverage whatever gaps its noise leaves, and a fog not at all. For a fog, a lamp's light is dimmed by every fog but one with no end, each at its full density whatever its edge and noise. A cloud or a smoke dims a lamp's light by itself alone. A solid's shadow falls on a fog and on a smoke but not on a cloud: counted there too, a cloud with a strip of shade across it read 0.59 EV under live, and 0.06 without. Lamps other than the sun don't light a cloud. Past a surface there is no medium. Nearly right isn't enough: gathering the sky from every side looked right in eleven scenes and read 0.9 EV under live from inside a cloud, and dimming it by a broken cloud's real density read 0.7 EV over.
- **It walks a cloud in live's own steps.** Live crosses a cloud in 48 equal steps, or the scene's own count. Near the horizon one step is longer than light gets into the cloud, so live reads the light too deep and draws it too dark. Traced exactly, the thick cloud under a sun 10° up read 0.35 EV over live, and a right final of it was refused; with live at 255 steps the same trace read 0.03. The second trace takes the scatter from the same steps, each at live's own odds, and reads 0.01 with live at 48.
- **`ev` stays the whole final's gap, and `ev_as_live` stands beside it**, in the receipt and in a refusal. A person who asks why a cloud's final is brighter than the canvas reads it in `ev`.
- **A scene with no medium has one trace and one number.** Its match, its frame hashes and its receipt are what they were.
- **32 samples, compared over blocks of 32 × 32 pixels.** The mean of a noisy pixel's log lies under the log of its mean. Deep in a cloud under a black sky, 32 samples a pixel read 0.65 EV under live and 1,024 read 0.07. Both frames' light is therefore averaged over a block before its log is taken, and 32 samples then read within 0.02 EV of 1,024. Live has grain too: under a low sun a cloud lights only its top few meters, so a pixel is bright or black by where its steps happen to fall. Over blocks of 8 × 8 that grain alone read 0.38 EV for the thick cloud with the sun 5° up in 12 steps, and 1.01 at 2°, and a right final was refused. A simulation of live's steps and nothing else gives the same gaps. Over blocks of 32 those two finals read 0.05 and 0.06, and the worst of twenty, at 2° in 4 steps, reads 0.21. The light is laid over the look's ground first, and a block leaves out the pixels where both frames show nothing else, as `ev` does ([0112](0112-path-traced-finals-sample-their-own-light.md)). A final that asks for fewer is compared at its own count. `ev` stays a mean over pixels, as it was.
- **What this gives up.** An error only in the scatters after the first no longer fails the match, since live has nothing to hold them to. The CPU reference holds them in the tests (#1394), and `ev` still shows them.

Of 192 random scenes of one to three media, each a right final, the match passed 144 and now passes 182. The 10 it still refuses are too dark. Live draws one cloud layer, so none of them holds two. Some readings, a final at 64 samples or more less its live frame, in EV:

| Scene | whole final | as live counts |
| --- | --- | --- |
| #1394's thick cloud, from above | 2.88 | 0.00 |
| that cloud, the sun 5° up | 1.77 | 0.02 |
| a broken cloud under a blue sky | 2.11 | -0.01 |
| a castle over broken cloud at dusk | 1.21 | -0.01 |
| two mountains in a cloud, the sun 18° up | 0.54 | 0.00 |
| a dense fog in a box in the sun, black sky | 2.04 | 0.01 |
| a fog with noise and a soft edge | 0.79 | 0.00 |
| a dense fog in a box under a sky | -0.11 | 0.00 |
| a camera inside a fog under a sky | 0.27 | 0.00 |
| a camera inside a cloud under a sky | -0.16 | 0.00 |
| a dense smoke under a sky | 0.27 | 0.00 |
| the gallery's Lighthouse, at night | -0.27 | -0.01 |
| a fog on the ground under an overcast sky, refused | -0.90 | 0.01 |
| a fog with no end, refused | -11.25 | 0.00 |
