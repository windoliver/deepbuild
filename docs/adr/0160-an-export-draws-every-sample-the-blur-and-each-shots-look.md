# 0160: An export draws every sample, the blur and each shot's look

Status: accepted (#6313).

The app's hub makes every film, still and EXR. In a 3D document it drew one sample a frame, with no motion blur and in the document's look, whatever the look and the shots asked for, and said nothing. The `view3d` call drew all three. Now the hub draws them too.

## Where the shared steps live

`deep-show` doesn't depend on `deep-gpu-layer`, and it shouldn't: that crate is the proof program. So a step both need sits below them.

- **Which look a shot wears, and which two a transition mixes**, is in `crates/deep-canvas-motion/src/looks.rs` (`Timeline`, `Worn`). The app's live view and the web player read it as well.
- **Where on its timeline a piece stands at a moment** is `Program::shot_position` in `crates/deep-canvas-motion/src/present.rs`. Cameras, looks, parallax and what the hub reports of a film all ask it.
- **When a frame's samples fall** is in `crates/deep-canvas-scene3d/src/samples.rs`.
- **Opening the shutter, the mean of the samples and the blur's comparisons** are in `crates/deep-effects-render/src/samples.rs` and `blur.rs`. `Shutter::open` is one function for the hub and for a second look in `view3d`.
- **What the hub adds is in `crates/deep-show/src/over3d/exposed.rs`**: which class of picture is asked for, and the two sides of a transition.

## When a frame has more than one sample

- **A look asks by naming `samples`, `vary` or a motion blur.** The export then follows `view3d`'s plan sample for sample. A look that names none draws one sample, so its films keep their bytes and their time. No shipped look names any.
- **A picture the hub shows an agent draws the look's samples and no blur** (`Class::Back`). It is a still of the piece, and the agent checks edges and text in it. The app's window draws one sample (`Class::Live`).
- **A printed page draws them as an export does**, before it scales the picture down to the paper.
- **A pop-up book is blurred by its 3D picture alone.** It holds no 3D item, so the 2D blur has to look for its spreads as well, or it takes the book for a flat page and blurs it a second time.
- **The shutter is a share of the export's own frame**, so a 60 fps film of a 24 fps piece is blurred over half of 1/60 s.
- **What a camera holds stays as the frame has it in every sample** (#6000), in the view and in a film. `blur::hold` puts it back where a moment is evaluated, beside the items a look leaves out of the blur, so a tool in hand is sharp while the world behind it streaks.
- **Nothing is blurred in a reading hold**, in 3D and in 2D. The design forbids blurring text and status colors there, and before this a 2D film did.
- **The mean is taken in linear light on the CPU, as in `view3d`.** The design forbids a buffer that adds frames up on the GPU.
- **Each sample picks its own levels of detail.** `view3d` gives every sample the frame's levels. The app's renderer picks levels as it draws, and a level changes by less than a pixel at its own size.

## A shot's look

- **The 3D picture is drawn in it; what lies over the picture isn't.** 2D items, status marks, captions and the frame around a preview keep the document's look, as in a 2D film. They stay out of the blur too, so a status color and a letter are exact in every frame.
- **Between two shots with different looks, both pictures are finished and then mixed.** Every kind but an operator mixes them by its progress, through the frame's one camera. An operator gets them as its two inputs. Each side has its own samples and blur. `view3d` drew the second side once, unblurred, so it jumped where the transition ended; it now draws every sample too.
- **A look that can't be read is refused by the path of the shot that names it**, `shots/<id>/look`, when the document is shown and when it is exported.
- **A live view changes looks at the cut.** The app's window and the web player draw one look at a time, so they don't mix two during a transition.

## Four faults this found

- **A 2D film with motion blur or held drawings could not be made as a video.** `export.fidelity` drew each frame again without them and stopped the export because the two differed. It now draws the frame the film holds.
- **An HDR film ignored the look's `exposure`.** EXR files scaled the light by it and the HDR path didn't. The scale is now part of the picture both read (`draw_layers`).
- **A 3D film with a keyed shot stopped when a channel turned its camera's orbit.** Posing a document writes the camera's position and drops its orbit, and the channel then wrote into an orbit that was gone. A whip between two keyed shots also lost the part of its turn a channel wrote over. A posed document now names each camera it posed, with what that camera held before (`unposed`), and `keep_poses` in `crates/deep-canvas-motion/src/shots/pose_fields.rs` keeps the pose. Before its first shot a camera follows its channels, as it did.
- **A piece that loops showed its last shot from its second pass on, and one that jumps showed the shot it had left.** Its items followed the timeline and its shots followed the clock, in 2D and in 3D. Both follow the timeline now. A piece staged by hand, whose shots hold stages, still reads its shots by the clock: there the clock is what the presenter moves. The last picture of a film whose span is over stays in its last shot.

## What an export still leaves out

The receipt names each of these in `warnings`, for a film, a still, a set of frames, an EXR and a printed page. A web page, a glTF file, a dieline and a Lottie file hold no drawn picture and say nothing.

- **A look's regions** (`look_region_undrawn`, at `shots/<id>/regions`): a shape inside which another look draws. The hub has drawn none, in 2D or 3D.
- **Held drawings in 3D** (`look_hold_undrawn`, at `look/time/quantize_hz` or `shots/<id>/look`). The renderer draws none either, so a 3D film moves on every frame.
- **A transition 3D doesn't draw** (`transition_undrawn`, at `transitions/<id>`). Between two looks a dip, an iris, a wipe, a push or a zoom is drawn as a fade, and between two shots of one look each of them, a fade too, is a cut. A cut, a whip, a fade between two looks and, where shots name looks, an operator are drawn.
