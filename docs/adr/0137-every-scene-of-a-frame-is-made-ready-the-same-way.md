# 0137: Every scene of a frame is made ready the same way

Status: accepted (#6313).

A frame evaluates its scene more than once: for itself, for each moment of an open shutter, for each step of a live window, for a part drawn in a second look, and for the two ends a velocity target reads. A film and a still must give the same frame.

- **Each of those scenes goes through the same steps.** Much is added after a document is evaluated: particles drawn as meshes, painted pictures, the bar over a selected unit, the turn of a view by hand, a section, the pictures on screens, the area lights that show them, levels of detail, status outlines and the probes' grids. A scene that skips one of them loses that part of the picture. In `crates/deep-gpu-layer/src/view3d.rs`, `in_look` evaluates a scene and adds what a moment decides, `pictured` adds what screens show, `outlined` draws the status outlines once levels are chosen, and `effects_of` readies its particles and film effects. `staged` in `crates/deep-effects-render/src/scene.rs` adds the mesh particles for the app and the web player.
- **Each scene takes its own moment.** A section that moves cuts each moment where it is then, and it counts as moving when a look skips frames that hardly move.
- **The moments of one frame share its levels of detail.** `moment` draws each at the levels the frame chose, so nothing pops inside a shutter. A step of a live window chooses its own, because a frame reached by a seek must equal the same frame played.
- **Two things keep the frame's time.** Sparks drawn as sprites are drawn where the frame has them in every sample, and show their speed with their own streaks. Paint stays where its wall was at the layer's first frame, so a painted wall has to stand still.
- **A traced grid is kept while the scene it saw is the same, compared whole.** `Bakes::traced` in `probes.rs`. A key read from the document can't tell, because a channel or an operator changes a value at t while the document stays as it is.
- **The camera is part of what a grid saw where it changes the light.** A ray's hit is lit by the frame's own light list, which the camera picks. A perspective camera also places the sun's shadow maps and the start of each shadow ray. So a camera that changes the list, or a perspective camera that moves, traces the grid again.
- **A frame with a second look traces once for each look.** The two looks can color the same wall differently, and the renderer holds one set of grids.
- **The walls beside a grid are found again only where something moved.** The search reads the triangles near each line of cells, so an item that moves in every frame costs milliseconds. A material operator counts as moving, since it may read the time.
- **A bake sees a document's cutaway and never a view's.** The first is part of the piece, and the second is how one person looks at it.
- **A mesh equals itself without being read.** `Mesh` is `Eq`, so two scenes that share a mesh compare its address first. A mesh with a not-a-number vertex equals itself too, which is what a comparison of two scenes means here.
- **Only changed rows of an operator's array are sent, and only to a buffer that holds what they changed from.** A blurred moment writes its own values, so the next frame sends the whole array.
