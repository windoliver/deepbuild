# A 3D lesson: a scene that plays its story and answers taps

Make one canvas document. Use the installed kinds and their fields. Present it with deep_show. The player supplies the rendering, timing and input.

## Start with an editable book

For an illustrated energy lesson, find **Every Joule** in `deep_kinds {"op":"gallery"}`. Copy its hash into `deep_show` as `{"doc":null,"document":{"example":"<hash>"},"include":["issues","pixels"],"t":"2.38s"}`. This creates a regular document. Use the returned doc ID for edits. There is no need to copy hundreds of objects or fetch a separate look.

The cover is at 0 s. At 2.38 s the book is open for play. The rack, mug and battery have close-ups at 4.3, 7 and 9.7 s. Inspect the drop at 12.2 s, the prediction at 19.55 s and the explanation at 22.5 s. The Chapter menu jumps to each view.

Keep the illustrations, cameras and controls that suit the reader. Personalize the teaching on the page. The question is `items/cp_q/params/text`, the introduction is `items/cl_p/params/text` and the answer is `items/cw_t/params/text`. Keep the question to two lines. Use the patches guide for edits. Inspect the revised views and check that the words fit.

## Starting from a short request

If the request leaves out the layout or the steps, choose a clear demonstration. Ask for a prediction, let the reader try something, reveal the result and leave the experiment ready to repeat. Put the first action on the page in plain language. Keep a wide view with every target in reach. An app needs a control that changes the result even when the story is paused.

1. Start with one working interaction. For a book, use a `spread@1` with `{"pages":["left","right"],"size":[2400,1600],"angle":180}` for an open spread, or hinged boards and printed insets for a bound hardcover. Give it a camera, a desk, light and one object the reader can tap. Use a document toggle and a driver as in **Taps** below.
2. For a timed experiment, use a press to start it and a stage marker with `waits_for` to hold for the reader. For a choice, give each answer a visible target. Drive the feedback from the choice. In a measured experiment read the values from the world. Keep the moving object, its landing place and the readouts visible together.
3. Send the whole document to deep_show, with no layer or writer fields. Keep the returned doc ID. On a refusal, read the issue path and remediation. Look up an unfamiliar field with `deep_kinds {"op":"field","path":"kind@1.field"}` using the actual kind and field. Repair the document and present again.
4. Keep the working version while adding detail. Check the opening, action and result through deep_show with `include: ["issues","pixels"]`. Check the taps as well as the animation. Finish on the complete document with its intended defaults, presented without errors.

For a figure with a document slider, give the slider a short label, a range, a default and an increment. Put the first action in `card.hint` and the changing values in `card.readout`. For example, `"Height {data/height:.1} m"` reads a number from `data/height`. The web player shows the controls and current readings above the figure.

## First pictures

Before detailing the props, send the cover, both pages, the tallest prop and one label together. Ask for pictures of the actual opening frame, the middle of the turn and the settled spread. Check for a closed cover, a clear path over the spine and enough space to read the label. Keep these views for comparison when adding the other parts.

- For a flat open book with the front board at negative X, the spine along Z and Y up, put the hinge on the upper edge of the page block. With axis `[0,0,1]` and range `[-180,0]`, start near −180° and end at 0°. At −90° the board should stand above the spine. A 150° start leaves a 30° gap and the positive turn takes the board through the desk.
- Give the front board, left page, its printed inset and the flap hinge the same turning parent. Parent the flap and its lettering to the flap hinge. Keep the right page fixed. Check that nothing sticks through the cover at frame zero, including the tallest jar and any cards. A pop-up that rises from below the page needs enough travel to hide its highest point.

## Props

- Build each prop from a builder, never from boxes standing in for it: `lathe@1` for a jar, mug, battery or balloon (an `outline` of `[radius, height]` points), `tube@1` for a frame, a handle or a string (`path`, `radius`), `coil@1` for a spring, `slab@1` for a shelf, a page or a card, `extrude@1` for a profile.
- For a tappable glass jar, include the solid rims and liquid in the same control’s `targets` as the glass. A transparent wall can leave the pixel assigned to a part behind it. Probe the top rim and tap once with the jar empty and once full.
- For soft steam, place overlapping `puff@1` items just above the drink. Start with a radius of 0.003 m for a 0.034 m mug, widen them and lower their `density` as they rise. Check the overview as well as the close-up. A 0.0016 m radius tube all but disappears at desk scale.
- A part you cut open with `cutaway@1` shows its `cap` role only where it cuts solid material: model it as a closed outline, not a thin hollow shell. `applies_to` names an item, a collection or a parent; a glass part under the cut keeps its own shading.
- `material@1 pattern: "wood"` rings run around the part's own height (Y), about 11 cm apart times `pattern_scale`: lay a plank's height along its length, or raise `pattern_scale`.
- Hinged or turning parts (a page, a lid, a crank): a top-level `assemblies` entry `{"motion": {"kind": "turn", "axis": [0, 0, 1], "pivot": [x, y, z], "range": [0, 90]}, "value": 0}`, the parts `parent: "<assembly>"`, and a channel on `assemblies/<id>/value` in degrees. Never key a part's `at/rot` for this.
- Text on a face: `inset@1` with `face: "<item>#front|back|left|right|top|bottom"` (and `#side` on a slab). For a board that closes around Z by 180°, set the slab’s `at.rot` to `[0, 180, 0]` and put the outside title on `#bottom`. Use a separate surface for the inside page. At most 8 projected insets show in one view.
- For curved pages, draw the cross section in X and Y with a shallow dip by the spine. Use `extrude@1` along Z. Centre the inset over the block and replace `face` with `"project": {"onto": "block", "from": "axis", "fade": {"edge": 0.0007, "angle": 80}, "shading": "lit"}`. Give the block and inset the same hinge parent so local −Y keeps pointing into the page. Check the type at mid-turn.
- Position each line in `inset@1` content with the item's `at.pos`, in inset pixels. For example, `{"kind":"text@1","order":"a1","at":{"pos":[24,72,0]},"params":{"text":"Ep = m g h","font":"math","size":24,"runs":[{"from":1,"to":2,"shift":"sub"}],"box":{"w":200,"h":40}}}`. The box sets the available width and height. Neither `box.x` nor `box.y` moves the text. Leading blank lines depend on the font's line height and can leave a caption on top of the equation.
- Check short words at their largest size. If a printed word ends in an unexpected ellipsis, widen its text box within the inset or reduce the type size and check again. Look from the final camera with the tallest prop standing. Leave the strip below the jars clear of that prop, including its shadow.
- Check the closed cover head-on for upside-down lettering. For labels on a shaded rack, project onto the front of each strip with `shading: "unlit"` and centre the projection halfway up the strip. Check that the bottom of each handwritten value clears the shelf.

## The look

- A look is an asset, never fields in the document: `look` takes only `asset` and `theme`. Start from a copy of a shipped look file (`clean.json`, `notebook_pencil.json`, `chalk.json`, `dark_math.json`, in DeepBuild's `crates/deep-canvas-marks/looks/`), give the copy a new `id`, store it with deep_evidence (it answers the sha256), and name it `look: {"asset": "<id>@1"}` with `assets: {"<id>": {"sha256": …, "license": …}}`. A look needs `palette`, `roles` with `ground` and `ink`, and its `fonts` as the shipped files list them; a refusal names the field inside it as `look/asset/<path>`.
- A look can add roles such as `card` and `bar`. A role with alpha (`#rrggbbaa`) mixes with the look's ground. Lower the fill's `opacity` to show the scene through the card.
- For frosted glass in 3D, use a thin pane with `material@1` parameters `{"base_color":[1,1,1,1],"transmission":1,"ior":1.5,"roughness":0.4}`. For a reading lens, give a convex `lathe@1` low roughness and set `absorption.thickness` in metres. Both sample the opaque scene. For projected type under the lens, use `shading: "lit"`. Compare with zero thickness at the same time and check the letters are larger and still legible. A camera-facing pane fits a screen card only while the camera holds the same pose. A flat 2D circle cannot sample the scene.
- For example, on a book 0.5 m wide, start with a 0.032 m lens radius, a flat base and a smooth dome rising 0.021 m. Close the profile on the axis. Try `{"base_color":[1,1,1,1],"transmission":1,"roughness":0,"ior":1.62,"absorption":{"thickness":0.019}}`. Face the dome toward the camera and centre it on one printed letter. Reduce the thickness if the rest of the formula runs off the rim. Keep screen cards away from that letter. A rim by itself can look convincing even if the text stays the same size.
- For a frosted caption, hold the camera and put the pane between the camera and the page, parallel to the image plane. Compare it with a copy at zero roughness. Keep the type sharp in a 2D layer above the pane. Shrink the pane out of view before the next camera move. A translucent rectangle alone leaves the detail underneath sharp.
- To cast window shadows, put narrow solid crossbars between a shadow-casting `light.sun@1` and the desk, outside the camera's view. The sun shines along its local −Z. Compare the same frame with and without the bars, and check every shot for a visible bar.
- Ink lines over the whole frame: the look's `edges: {"role": "ink", "width": 1, "angle": 30}`. On some items only: leave `edges` off and give those items' `material@1` `ink: {"role": "ink", "weight": 1}`; it outlines built and blended meshes too.
- Pencil hatching: the look's `basis: "drawing"` and a `fills` entry of kind `hatch` (it takes `angle, gap, width, cross, follow, by_tone, stipple, min_width`); an item takes it as `paint.fill: {"fill": "<name>", "role": "ink"}`. `by_tone` is a list of bands, darkest first, each `{"below": <tone 0..1>, "passes": <n>, "cross": <bool>}`.
- Glow: the glowing part's `material@1 emission` (fully saturated, `base_color` dark) and the look's `bloom: {"radius": 0.85, "intensity": 0.5}` with no `threshold`. `emission_strength` is in nits under the camera's exposure: a face reads full at about 1.2 × 2^EV100 nits (about 3000 at exposure 11.3, about 30 at EV100 4.6); stay under about 1.5 times that. A `light.point@1` beside it, in its colour, tints what is around it. Never use `unlit` for glow.
- `sky@1 ambient_top` and `ambient_low` are linear radiance under the exposure: about 30 to 40 a channel is a soft room fill at EV100 near 5.
- Fonts: text@1 `font` is `body` (Inter, any weight), `mono`, `math`, `serif` (Source Serif 4, Regular only: a bold heading is `body`) or `hand` (Caveat); `style: "italic"` slants it. A glyph a face lacks is set in the look's `fallback` faces: add `body` for subscripts, or use `runs` with `size` and `shift`.
- The bundled faces hold no UI pictograms: draw icons from `rect@1`, `circle@1` and `path@1` (`d` takes SVG arcs, so an ellipse is two arcs).
- Each shipped status colour stays 3:1 against `ground` and 4.5:1 against `ink` or `ground`; a refusal names the state (`look/asset/status/<state>`): darken it in the look's `status` map.

## Timing

- Keyed channels: `{"target": "<path>", "type": "f32", "keys": {"k0": {"t": "0s", "value": 0, "interp": {"ease": {"name": "in_out_cubic"}}}, "k1": {"t": "2s", "value": 1}}}` on `items/<id>/at/pos/1`, `items/<id>/adjust/opacity`, `items/<group>/params/opacity`, `items/<material>/params/emission_strength`, `data/<name>` or `assemblies/<id>/value`.
- Text that fades in and out in order: a `cues@1` item and `"packs": ["deepbuild/verbs@1.0.0"]` at the top level; cues run one after another (`when: after`, `with` or `at`), so you never compute key times. A `fade_in`'s targets read 0 before its cue.
- Fade a cluster with a `group@1` parent: a channel on `items/<group>/params/opacity` fades every child, 2D and 3D. A `frame@1`'s opacity does not.
- Words that change: a `data` entry `{"source": "story", "value": "first"}`, an `enum` channel on `data/<name>` whose keys hold the strings, and a text `template: "{data/<name>}"`; it works inside `inset@1.content` too. For a number, use an `f32` channel. Choose the precision to fit the label, for example `"{data/joules:.0} J"` for whole joules and `"{data/joules:.2} J"` for hundredths. Check a frame between keys as well as the end values. Keep frequently changing labels on a separate small inset so the whole page does not need redrawing.
- A driver reads time through a var: `"vars": {"tt": "time"}`, then `"expr": "min(1, max(0, (tt - 1.6) / 0.8))"`.
- Put the span and frame rate together in `"transport":{"span":"28s","frame_rate":[60,1]}`. For a loop, add `"loop":"wrap"` there and plan the return shot. Fold the props away, close the cover, and bring the camera and captions back to their first state. Check the last frame beside the first. A jump there can fail `film.wrap` even when every camera glide looks smooth.

## Camera

- Top-level `shots`: `{"start": "0s", "end": "6s", "camera": "cam", "move": "push", "frame": {"keep": ["<item>"]}}`, later ones with `"join": {"glide": {"span": "0.8s"}}`. Moves: hold, push, pull, pan, orbit. Where framing from items won't do, give the shot `target` and `orbit: {azimuth, elevation, distance}`.
- deep_show with no document and `camera: "<camera id>"` draws through that camera even while shots pose another; `t` picks the moment, `sheet: {"views": [...]}` several at once.
- For a falling object, inspect the last frame on the shelf, a frame halfway down and the landing with the timed shots active. Keep the landing point and the object visible together. If a shelf upright crosses the path, raise the camera, turn toward the open front and pull back. Hold the shot through contact so the viewer can follow the object and the jar readings together.
- When a card covers printed text, check the frame where they overlap most. Place the card over a blank margin or give its text an opaque backing. Keep the card within the frame as the camera settles.

## Taps

- A toggle: a `controls` entry `{"kind": "toggle", "class": "document", "label": "Tap the battery", "role": "switch", "default": false, "targets": {"battery": "battery"}}` with `requires.modules.input: "^1"`; tapping the item flips `controls/<id>/value`.
- Show the tap with a driver: `{"target": "items/<material>/params/emission_strength", "expr": "v*30", "vars": {"v": "controls/<id>/value"}, "range": [0, 30]}`. A number a story sets and a tap raises: an `f32` channel on `data/j`, and a driver `{"target": "data/jj", "expr": "max(j, 120*v)", "vars": {"j": "data/j", "v": "controls/<id>/value"}}` shown as `"{data/jj:.0} J"`. Words that change on a tap: one text per state, each faded by a driver on its `adjust.opacity`.
- Frame the whole set of targets together before the first tap. Check the top of the tallest object and the feet of the nearest one, including when the control bar is on screen. Give a thin part such as a bicycle frame a visible, reachable section. List every visible part that can receive the tap in the same toggle’s `targets`. For a bicycle, include the wheels and each frame tube. For a printed flap, include the board and both insets. Tap the open flap at its new position to close it.
- Check every tap separately. Pick a time when the shot is settled and the story has that jar empty. Render all toggles off, then only that toggle on at the same time and camera. Compare the intended jar and its joules label with the first picture and check the other jars stayed put. For a flap, check the answer it uncovers. Restore all defaults before presenting. These pictures check each state. Also send taps to the actual targets to check picking.
- To inspect a switch without tapping, use a fresh document ID for a copy with only that control's `default` set to `true`. Supply the complete copy to `deep_show` with `t` and `include: ["issues","pixels"]`. The live value belongs to input. A document patch cannot set it.

## Reading a reply

- A 3D reply's `hidden` lists see-through parts (blended glass, liquids, steam) because they write no object ID; they still draw. Judge them from the snapshot.
- A patch's `set` reaches `items/<id>/adjust` whole or one field. Channels, drivers, shots and assets are not items: change them with a whole-document send.
