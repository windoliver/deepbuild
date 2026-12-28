# #4744 before and after

Each picture is a real `deep-show` web export (`video.codec: web`), played in headless Chrome 158 with WebGPU on an Apple silicon Mac and captured from the page. Two builds made them: main at 4746e2084 (before) and this PR's head (after). Labels sit outside the frames.

The scene is a 480 × 320 document with a sky, a sun, a red box behind and a blue box in front.

- `op-before-after.png`: the blue box's material names a `gpu.material@1` operator whose one `const@1` step is [0.2, 0.6, 0.9]. Before, Chrome's Metal compiler fails the pipeline with `XPC_ERROR_CONNECTION_INTERRUPTED` and the canvas stays black with no notice. After, the box draws.
- `fade-before-after.png`: no operator; the blue box is a plain material faded to opacity 0.5. Main fails it the same way, because a fade's depth pass is what the compiler crashes on.
- `both-before-after.png`: the operator box faded to 0.5. It matches the fade picture because the operator's colour is the plain material's.
- `planted-before-after.png`: the operator scene with every render pipeline made to fail in the page (a missing fragment entry, as the acceptance suite plants it). Before, the canvas is black with no notice and `probe().raised` is `[]`. After, a `gpu_error` notice names the error, and `probe().raised` lists it.
