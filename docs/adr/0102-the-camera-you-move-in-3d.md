# 0102: The camera you move in 3D

Status: accepted (#1638). The design gives camera@1's `user` fields and the rule that a pose is closed form on the session clock (Camera `camera@1`). The issue adds `fling`, `idle_turn`, `move`, `pivot: free`, `pan.on` and `drag`, an axis widget and box select in 3D. The decisions below are the ones written nowhere else.

## The pose stays closed form

- **An anchor, not a step.** Each input records the time, the offsets then and a release velocity. The pose at t is the anchor's offsets plus the fling's coast v·τ·(1 − e^(−s/τ)) and the idle turn's rate · max(0, s − after), with s the seconds since the anchor. A frame never reads the frame before it, so 30, 60 and 144 Hz reach the same bits at the same time.
- **The release velocity is the drag's last segment, rounded to 1/1024 px/s.** The segment runs from the last pointer sample at another place to the release, since a real release lands a frame after the last move at its place, and a hold before the release slows it. Pointer times are whole flicks, and the rounding keeps one velocity whatever the display rate.
- **A pointer move without a press keeps the fling.** It moves the anchor with the velocity left at that time, v·e^(−s/τ), so the pose doesn't change and the idle clock restarts. A press, a key, a scroll or a control value stops the fling at once.
- **The coast ends when it has under 1e-9 degrees left to turn.** After that the app stops drawing new frames for it.
- **While the camera moves, deep-show settles it at each vsync's latch** and keeps that frame. `presented` and `camera_paths` then read every frame a person saw, not only the frames where input arrived.

## `pivot` and `move`

- **`pivot: orbit` reads as `target`.** The issue says `orbit | free` and the design says `target | eye`. All four values are read, and `orbit` is another name for `target`.
- **`free` and `fly` turn by a unit quaternion in the offsets (`turn`).** A free orbit turns about the view's own up and right, so it never flips at the pole, and `state.camera.up` reports that up. A fly camera with `roll: false`, the default, turns its yaw about world up, so the horizon stays level. With `roll: true` it turns about its own up and may roll.
- **`walk` and `fly` turn about the eye**, as `pivot: eye` does, and move it. That is the issue's narrower and later word over the design's "never moves it". `pivot: free` with `walk` or `fly` is refused.
- **`fly` keeps the eye inside the pan bounds** by clamping each axis, the bounds that `pan.bounds: content` and `margin` give.

## The walker

- **Collide and slide in the floor plane against the evaluated solids' boxes.** Each box near the eye's height is widened by `radius` into a rounded rectangle, plus 1e-9 m. The step slides along the first face it meets, for up to six faces. The eye then stands `eye` metres above the highest top under it that is at most 0.3 m above the feet.
- **The boxes are the evaluated scene's mesh bounds**, the ones the camera-paths clearance measures against. They are read once for each revision.
- **Keys reach the walker only from the panel that holds keyboard focus.** A press in a walk or fly view takes the pointer lock as #543's mouse look does, and motion then turns the view. Esc and a change of focus release the lock as #543 defines.

## The axis widget

- **Only on a camera whose author wrote a `user` block with fields in it.** The registry's default is the empty block. A camera with none keeps its live view the picture eval draws (#5472), which the taste records of #298 and #506 hold.
- **Six markers in the view's lower left corner**, each the projection of its world axis about a fixed centre: + markers filled and lettered X, Y and Z in the look's ground, − markers rings, all in ink and accent like `axes3d@1`, never a status color. A press goes to the marker nearest the viewer. A marker is a Tab stop after the document's own stops, named "View from +X" and so on.
- **A marker eases azimuth and elevation to its side over 0.4 s with an in-out cubic.** The turn takes the short way, and the target and distance stay. ±Y keep the azimuth and clamp the elevation to `pitch`. Under reduced motion the camera cuts to the side.
- **Drawn onto the live view's pixels after its 3D frame**, never into the document. An export, a golden or render-back draws the document, so none of them can hold the widget.
- **`view` draws its 3D frame through the viewer's camera**, as the window's frame already did, so the scene and the widget agree. A free or fly turn's up reaches the renderer as roll about the view direction, measured from the level up the renderer would pick.
- **Only for an orbit camera with a target or eye pivot.** A free pivot, a walker or a flyer has no fixed side to ease to.

## Box select

- **A shift-drag in a 3D view draws a marquee instead of turning.** A shift-click still toggles one item, as it always has.
- **The marquee selects the items that draw**: some solid that isn't shadow-only, with opacity above 0, and not hidden by the view. Each item's box is the union of its solids' evaluated mesh bounds. The item is selected when that box's centre projects strictly inside the marquee and in front of the eye. The selection is replaced, so point and ask sends one `id` handle per item.
