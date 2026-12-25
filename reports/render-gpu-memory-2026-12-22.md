# A 3D frame for less GPU time, and a quiet view for less memory

On the fourteen scenes that gave a steady reading, a 3D frame takes between 0.51 and 0.86 of the GPU time it took. The bench castle takes **× 0.62**, from 5.05 to 3.15 ms at 1920 × 1080. A view that has had nothing to draw for two seconds gives most of its GPU memory back: the storybook castle's falls from **287 to 42 MB**, and a page of boxes from **201 to 32 MB**. The hub's canvas core, which never let go of an image, held **1,419 MB** after a few pictures for agents and now holds **7 MB**. Every picture compared is the same, bit for bit. [Measurements and limits](#measuring-the-changes).

The request was to pull the latest change, audit the canvas and the rendering engine in depth, and lower GPU time and memory, with no mistakes and as small a change as would do. A session on December 21 was cut off before it could land its work. This one moved that work onto the latest main, reviewed it line by line and finished it. The [decision record](../docs/adr/0133-opaque-parts-draw-whole-and-a-quiet-view-holds-no-targets.md) says why each part is safe.

Know before reading on:

- **The first frame after two quiet seconds comes later**: by about 10 ms at 2880 × 2160, and by up to 120 ms while this Mac was short of memory. That is the price of the memory. The frames after it are not slower, and a piece that holds a picture and then moves by itself does not pay it.
- **The web player gets the CPU savings and the smaller arrays, but not the faster opaque parts** ([finding 13](#findings-left-largest-first)).
- **The largest cost left is one the owner chose.** The samples of the geometry pass are stored so that exports match on every adapter: 133 MB at 1080p ([finding 1](#findings-left-largest-first)).

## What changed

**GPU time**

- **Opaque parts draw without blending and without a discard.** Apple's GPU skips a covered fragment only then. In a scene with no haze, water, soft shadows, area lights or lamp shadows, the shader leaves their code out too. These pipelines are extras beside the renderer's own. A live view makes four as it opens, so its frames compile nothing where main's compiled nothing, but for one case in the test bench's view (in the record). Any other renderer makes only those its scene draws with. A part that can lose a pixel still draws the old way: a mask, a level's band, a cut, or an opacity below 1. The app, exports and the native player get this. The web player does not. [forward_draw.rs](../crates/deep-scene3d-render/src/forward_draw.rs)

**Memory**

- **A view that is asked for nothing for two seconds frees its targets, its shadow maps and every image its passes and effects drew at its size.** That is 80 bytes a pixel for the targets, 5 more for ambient occlusion in the studio's film and night looks, 8 and up for each effect, 4 to 16 for the lists behind see-through parts, and up to 33.5 MB for the sun. The view that draws what a reflection probe sees gives its own back too, 80 bytes for each pixel of the probe's face. The next frame makes them again. A piece that holds a picture and then moves is not caught at rest: the two seconds start at its next change. [held.rs](../crates/deep-scene3d-render/src/held.rs), [handoff.rs](../crates/deep-effects-render/src/handoff.rs), [scene_view.rs](../crates/deep-app/src/scene_view.rs)
- **A quiet view in the app also gives back the two screen images nobody sees.** A view takes turns on three, 4 bytes a pixel each, and only the one on the screen has to stay. [view.rs](../crates/deep-gpu/src/view.rs)
- **The hub's canvas core frees them too.** It lives as long as the hub and draws an agent's pictures on its main line and on up to six workers on this Mac. Each has a renderer of its own, plus a compositor and a print pass for 2D pages in a drawn look, and each kept its images until the hub closed. [canvas_side.rs](../crates/deep-show/src/canvas_side.rs), [scene3d.rs](../crates/deep-show/src/scene3d.rs)
- **Shadow and environment arrays hold the layers in use**, where they held four cascades and four cubes. [cascades.rs](../crates/deep-scene3d-render/src/cascades.rs), [env.rs](../crates/deep-scene3d-render/src/env.rs)
- **The 2D compositor keeps the images of one size.** It kept a set for every size it had drawn a page at, until it closed. [compose.rs](../crates/deep-groups-render/src/groups/compose.rs)
- **The player holds none of the arrays it never draws.** [play.rs](../crates/deep-player/src/play.rs)

**The first frame**

- **Three groups of small pipelines are made beside the large ones.** A renderer made them one after another, before and after it started the large ones. With nothing in macOS's shader cache that cost a first frame up to a fifth of a second, now that a live view makes four more. [env.rs](../crates/deep-scene3d-render/src/env.rs), [lib.rs](../crates/deep-scene3d-render/src/lib.rs)

**CPU time**

- **A host keeps a document's compiled program beside the document.** The app and the web player found it by hashing the whole document every frame, and two views on one thread replaced each other's. [scene.rs](../crates/deep-play/src/scene.rs)
- **A curve is sampled once while its points hold.** A light grid's cell boxes are worked out once a frame and not once a light, and the document hash that is left reads in blocks. [memo.rs](../crates/deep-canvas-scene3d/src/memo.rs), [clusters.rs](../crates/deep-canvas-scene3d/src/clusters.rs), [scattered.rs](../crates/deep-canvas-scene3d/src/scene/scattered.rs)
- **Picking a variant copies the document only when it changes something.** [variants.rs](../crates/deep-canvas/src/document/variants.rs)

Seven mistakes came with these on the way, and each has a test that fails on it:

- The frame path that only moves a part kept its culled side when an animated scale turned the part over. The shader used to hide that.
- A document with timed shots and variants would have played a clip once and stopped, when the clip takes its length from its asset. Main already does this to a document with timed shots and no variants, so that is repaired too.
- In a debug build the hub's core ran out of stack as it opened its renderer, because the renderer was copied once more on its way out. Main has 36 KB of stack to spare there. The core now keeps its renderers in boxes, off the stack.
- Every renderer made six extra pipelines up front, about 3 MB, and one of main's own memory tests failed on it. That is why a renderer now makes only those its scene draws with.
- A rest left three kinds of image behind, 8 to 16 bytes a pixel each: the last one the effects handed over, the lists behind see-through parts, and a drawing look's collections. Drawing every page at two sizes showed it, since only a kept image makes what is left grow with the size. A second review found a fourth that this could not show: the targets of the view behind a reflection probe, 1.3 MB at the usual size and 84 MB at the largest, because their size is the probe's own.
- A view could rest in the middle of a long hold. The app asks for the frame at the next change just early enough for one as fast as the last ([record 0085](../docs/adr/0085-a-held-3d-view-sleeps-on-a-timer-to-its-valid-until.md)), so after a rest the change could have shown late. The first repair counted the hold in the piece's own time, so at half speed a view could still rest inside it. The last reading of this change found that, and the hold is now counted at the speed the view plays at.
- On the bench, the first live view opened was charged 4 MiB of shader memory that its close never gave back. Metal takes that memory in blocks. The extra pipelines filled one up, and the scene's own then needed another while the view was being measured. A suite of #379 found it, once it ran on the final code. The extras are now made after the measuring.

Two mistakes of main's are repaired with them:

- A drawing look's collection kept the size of the first frame it was drawn at, so after a resize the passes that read it got a picture of the old size. A rest frees that image, and the next frame would have shown the repair as a change.
- An agent that showed a page in a drawn print look, at the page's own size, got the plain picture back and no print. The core looked for the page's layers in the text of the call, which has none, and dropped the error. It now prints the document the canvas shows. [print.rs](../crates/deep-show/src/print.rs)

## Measuring the changes

Release builds on an M5 Max that other sessions kept at a load of 18 to 113. They share its GPU, whose clock moves up to threefold with the work. So each reading comes from one process that draws main's pipelines and the new ones in turn at 1920 × 1080, in blocks of four frames: main, new, new, main. A block counts when its two frames of each kind agree within a tenth. Other work on the GPU only ever adds time, so a block it touched is left out, whichever side it hit. The ratio is the median block of every run of this code, with the interval that holds it 95% of the time. The milliseconds are the medians of the run with the most such blocks.

| Scene | Geometry pass, ms | Ratio, 95% interval | All passes, ms | Ratio, 95% interval | Blocks counted |
| --- | --- | --- | --- | --- | --- |
| castle bench | 3.32 → 1.40 | × 0.42 (0.42–0.42) | 5.05 → 3.15 | × 0.62 (0.62–0.63) | 118 of 266 |
| storybook castle | 2.92 → 1.61 | × 0.55 (0.54–0.55) | 3.43 → 2.12 | × 0.61 (0.60–0.61) | 89 of 399 |
| city, 1634 | 4.84 → 3.08 | × 0.64 (0.63–0.64) | 5.55 → 3.78 | × 0.68 (0.68–0.69) | 83 of 212 |
| boxes bench | 1.45 → 0.53 | × 0.37 (0.37–0.37) | 2.10 → 1.17 | × 0.57 (0.56–0.57) | 178 of 356 |
| castle page | 3.22 → 1.30 | × 0.40 (0.40–0.40) | 4.87 → 2.91 | × 0.60 (0.60–0.61) | 129 of 210 |
| lit bench | 5.93 → 4.59 | × 0.79 (0.77–0.80) | 8.91 → 7.71 | × 0.86 (0.86–0.87) | 79 of 148 |
| street, many lights | 1.69 → 1.06 | × 0.63 (0.63–0.63) | 2.38 → 1.75 | × 0.74 (0.74–0.74) | 83 of 194 |
| banner | 1.41 → 0.84 | × 0.59 (0.59–0.60) | 2.47 → 1.90 | × 0.77 (0.77–0.77) | 61 of 114 |
| ball and goal | 1.85 → 1.07 | × 0.59 (0.58–0.59) | 2.72 → 1.92 | × 0.72 (0.71–0.72) | 47 of 78 |
| rope bridge | 2.42 → 1.41 | × 0.58 (0.58–0.58) | 3.59 → 2.58 | × 0.72 (0.72–0.72) | 56 of 119 |
| surfaces | 6.33 → 2.62 | × 0.41 (0.40–0.44) | 7.52 → 3.82 | × 0.51 (0.49–0.53) | 25 of 99 |
| a page with every pass | 5.41 → 4.01 | × 0.72 (0.70–0.73) | 7.39 → 6.08 | × 0.79 (0.77–0.81) | 33 of 124 |
| instances, 1903 | 3.08 → 2.28 | × 0.74 (0.73–0.74) | 4.45 → 3.64 | × 0.82 (0.82–0.82) | 57 of 134 |
| forest, 2017 | 31.56 → 22.46 | × 0.71 (0.71–0.71) | 32.13 → 23.04 | × 0.72 (0.72–0.72) | 46 of 89 |

CPU time and GPU memory while a scene plays, main against the change, from four runs of `deep-gpu` each, with its counting allocator on. The load moves the milliseconds, so a time is the median frame of the calmest run. The instructions, which the processor counts, repeat within 3%. They cover the whole process, the reading back of each picture included, so their ratio understates a saving:

| Scene | CPU a frame, ms | CPU instructions a frame, millions | GPU memory, MB |
| --- | --- | --- | --- |
| castle page | 2.7 → 2.0 | 211 → 208, × 0.99 | 265 → 257 |
| ball and goal | 0.9 → 0.5 | 178 → 172, × 0.97 | 231 → 227 |
| banner | 63.4 → 11.8 | 1227 → 402, × 0.33 | 232 → 227 |
| rope bridge | 27.0 → 14.6 | 627 → 458, × 0.73 | 232 → 227 |
| storybook castle | 7.0 → 3.4 | 290 → 229, × 0.79 | 275 → 266 |
| surfaces | 82.8 → 84.1 | 1495 → 1490, × 1.00 | 268 → 263 |
| energy book | 27.3 → 26.1 | 1274 → 1258, × 0.99 | 361 → 352 |
| figure | 15.8 → 14.5 | 852 → 847, × 0.99 | 285 → 290 |
| city, 1634 (tenth percentile) | 15.23 → 10.74 | 409 → 348, × 0.85 | 201 → 205 |
| street, many lights (tenth percentile) | 2.61 → 1.99 | 215 → 203, × 0.94 | 197 → 201 |
| castle bench (tenth percentile) | 2.14 → 1.85 | 228 → 220, × 0.97 | 290 → 282 |

What a quiet view gives back, by the device's own count:

| Scene | Pixels, millions | GPU memory held, MB |
| --- | --- | --- |
| window bench | 3.07 | 343 → 48 |
| castle bench | 2.30 | 278 → 33 |
| storybook castle | 2.30 | 287 → 42 |
| lit bench | 2.07 | 238 → 33 |
| boxes bench | 2.07 | 201 → 32 |
| street, many lights | 2.07 | 201 → 32 |
| city, 1634 | 2.07 | 205 → 36 |
| energy book | 0.61 | 143 → 38 |
| castle page | 0.58 | 97 → 15 |
| rope bridge | 0.52 | 82 → 14 |
| banner | 0.52 | 82 → 13 |

What the hub's core holds, on a debug build, main's behaviour against the change:

| After | Main, MB | This change, MB |
| --- | --- | --- |
| one picture shown at 1920 × 1080 | 180 | 180 |
| one more, read back for an agent | 358 | 181 |
| six more at once | 1,250 | 7 |
| four seconds with nothing to draw | 1,250 | 7 |
| a page in a print look | 1,419 | 176 |
| four seconds with nothing to draw | 1,419 | 7 |

The whole process holds 1,699 MB on main at the end of that and 235 MB with the change. All its pictures are the same.

**What it costs**

- The first frame after a rest makes its images again and draws the sun's maps again. Measured after a pause of 2.5 seconds, that takes up to 6 ms more CPU time at 1920 × 1080 and 9 to 11 ms at 2880 × 2160, and the frame comes about 10 ms later there. Every pass takes the GPU the same time. With the Mac's swap nearly full, it came up to 120 ms later. A piece that holds a picture and then moves does not pay it at any playback speed, because the two seconds start at its next change. It keeps its memory through the hold instead, as on main.
- A live view makes four more pipelines as it opens, on side threads, and one or two more when a part has extra lobes or a set draws from a row list. Metal takes memory for shaders 4 MiB at a time, so they add 4.2 MB to a scene or nothing. The figure, the city and the street gain such a block and had no array to shrink. The first picture comes as fast as main's: on four scenes in × 0.94 to × 1.02 of its time with nothing in macOS's shader cache, and no slower once the cache holds the shaders.
- After a rest, the hub's core opens its 2D compositor and print pass again. It compiles nothing, because the device keeps their pipelines. Its pictures for agents come as fast as on main, the first after a rest too.

## The proof

Everything here and in the tables above, but for the first list, was measured on this change merged with main at `0f03ae920f`. Four readings are from December 22, two merges with main earlier: the app's window, the first picture, the first frame after a rest and the held boxes of 3516. Two small things moved after that. The test bench's live view now makes its extra pipelines once its memory is measured, which can change what the bench counts for a view and which pipelines it lists as made ahead. The suites that read either ran again after it. And the app's view counts a hold at the speed it plays at. The app's 267 tests ran again after that, and so did 51 of the bench's. All pass. Neither changes what is drawn, and the tables here go through neither.

**Main was merged in once more on December 23, at `77230de7ec`.** It brought materials built from groups of steps, brushed metal that keeps its light in the live frame, and repairs to finals (windoliver/deepbuild#6324, which carries windoliver/deepbuild#6285). The merged code is main plus the same lines as before, but for two size limits that main had lowered and one test of this change. Main's commit touches nothing in the app and three source files of the hub's core. These ran on the merged code:

- **Pixels as a scene plays.** The 236 documents below, 4,160 images, and 34 draws of the materials main has just added, 255 images: all the same as main's new build draws.
- **Pixels after a rest.** The 34 draws again, and 55 of the 236 documents, 1,247 images in all: all the same.
- **Tests.** 672 tests of the renderer's crates ran and 670 passed. The load spoiled one: a mesh outline may take 0.6 seconds, and took 1.09 beside 130 other tests, then 0.38 to 0.43 alone. Neither side changed that code. The other was a fault in a test of this change. It read the GPU's memory while the three tests in its file held theirs. They take turns now. At a load of 150 to 220 the old file failed two runs of six, and the new one passed all seven.
- **Compiling.** Every changed crate builds, eight of them with all their tests, the app and the hub's core among the eight. Clippy passes with warnings refused.

INCONCLUSIVE on the merged code, because the hour this repository allows for testing had passed: the other 181 documents after a rest, the tests of the app and of the hub's core, the acceptance suites, the canvas kit and the GPU times. All of those are from the code before that merge, and so is everything below.

- **Pixels while a scene plays.** 236 documents drawn by main's build and by this one, 4,160 images of the final picture, the linear one, the object IDs and the depth: all the same. Main's were drawn at `82ada1a52a`. The one pull request after it, windoliver/deepbuild#6287, changes path-traced finals and how long a call may wait for the GPU. None of these documents asks for a final.
- **Pixels after a rest.** The same 236 again, with everything freed before each frame, 4,160 images: all the same.
- **The three taste sets.** Suites 430, 464 and 1561 keep pictures a person has judged. Both builds drew all 21 of them, byte for byte the same.
- **A film.** 97 frames of the castle, drawn off screen by the app's own code on both builds: all the same. The Mac was locked, so the app's window could not be filmed.
- **The app's real window**, on December 22. Shown a still scene, and the same scene from another camera after six quiet seconds, it puts the same pictures on screen as main's: once with a sky and clouds, and once with the storybook castle, lit. With the castle the whole process holds 267 to 276 MB at rest in a window of 2560 × 1600 pixels, where main's holds 696 to 698. The two held boxes of 3516 change on screen 0.4 to 1.1 ms after the change is due, and a refresh takes 8.3 ms.
- **What a rest leaves.** 115 documents drawn at two sizes. What stays is the three screen images, at 12 bytes a pixel, and up to 3 more. One document that only the test bench can draw keeps its ray histories.
- **No frame compiles more.** Of 204 documents that both builds draw, none compiles a pipeline in a frame where main's compiles nothing. Nor does any of the 1,200 later frames of 1634's night city, whose lamps switch on and off as it plays.
- **Tests.** 684 tests of the changed crates pass. One fails, on main too: `every_structured_field_prints_forms_that_take_its_own_values`, which windoliver/deepbuild#6221 repairs.
- **Suites.** The acceptance suites beside the changed code ran on the final code: frames, memory, shadows, passes and drawn looks on the bench, the app's view, and the hub's core. 88 files pass whole, 184 tests. The others, but for those under [Not run or not settled](#not-run-or-not-settled):
  - These fail the same way on main: `379/ladder`, `379/allocs`, `379/estimate`, `1634/no-pipeline`, `2189/estimate`, `4215/ac3-replies`, `2694/ac5-806` (its replay of 384), `1903/counts`, `1903/separate-items` ([finding 19](#findings-left-largest-first)), `2189-redraft-ac3/ac3-full-screen` (it wants a refusal that main no longer gives), `2888/ac2-local-maps`, `2888/ac4-estimate`, `149/families` and `149/taste`.
  - `854/redraft-4688-refmacs/patch` and its `scene-read` time a release build of the hub's core, which cannot start on main either ([finding 15](#findings-left-largest-first)).
  - Two change from run to run, on both builds. `431/redraft/targets-memory`: Metal packs shaders that compile side by side by chance, and charged a view 376,832 bytes more in 7 of main's 248 openings and in 3 of 248 here. `2694/ac2-instructions`: it failed once here and then passed three times, and main's build failed two of three.
  - The taste files of 430, 464, 467, 1561 and 1634 ask for a person's recorded call. The pictures they show are main's, byte for byte.
  - `2692-redraft-ac1/mirror` and the three session files of 3262 can pass only on the change they were written for. They need a merge base without what they ask for, and main has it by now.
  - `486/coat-normal`, `854/replica` and `854/replica-redraft` are old files with a newer one in their place, and those pass.
- **The hub with 16 sessions.** The harness of suite 3262 ran on both builds in turn, four times each, at a load of about 30. The last 20 calls took 3.2 to 3.7 ms here and 4.4 to 7.6 ms on main.
- **The canvas kit.** The six modules this change reaches pass. On December 22 all but one of the 24 passed, and the one that fails, `geo`, fails on main too.
- **Lint.** Clippy passes with warnings refused on every changed crate. `catalogue-drift` fails on 33 names this change does not touch. `repo-rules` stops on main for an option its Node does not know.

## What was tried and dropped

| Idea | Result | Why it was dropped |
| --- | --- | --- |
| Both resolve passes in one | 0.56 to 0.55 ms in the street, 1% of its frame | Every target change it needs is a risk, and it gains nothing |
| A sun's shadow pass with no fragment stage | 0.10 ms of the castle's 3.08 ms frame | A review found a wrong shadow in it |
| Object IDs in one 16-bit channel | 17 to 21 MB less at 1080p, no time | It needs a second path past 65,535 parts in a view |
| Opaque pipelines with the whole shader, and no leaner variant | On December 22's build the geometry pass took × 0.94 and × 0.78 of main's time on the instances and the forest, where the leaner variant took × 0.72 and × 0.51 | Little is covered in some scenes, so skipping hidden fragments alone gains little there |
| Extra pipelines made only in a warm-up | None of it reached a program we ship | Only the test bench's view has a warm-up |
| Six extra pipelines up front in every renderer | About 3 MB more for each | Most scenes draw with one or two |

## Findings left, largest first

None of these is changed here. A share is measured where one is given; the rest are read from the code.

1. **The geometry pass keeps 64 bytes a pixel of samples only to resolve them.** The color, ID and depth samples are 32, 16 and 16 bytes a pixel, 133 MB at 1920 × 1080. Resolving inside the tile would let them live in tile memory. Record 0093 stores them on purpose, so that an export has the same bytes on every adapter. The owner's call.
2. **An ID as one 16-bit channel** saves 17 to 21 MB at 1080p, measured, with no change in time. It needs a second path past 65,535 parts in a view.
3. **A mesh with several materials copies its vertex arrays every frame**, once per part: 9.6% of the storybook castle's main thread. `deep-canvas-scene3d/src/scene/scattered.rs:815`
4. **`deep-gpu view3d` hands its meshes no memo and writes each physics body's pose into a copy of the document**, so it builds meshes (92% of the surfaces page's CPU) and compiles the program (25% of the rope bridge's) every frame. Only the command-line tool does this. `deep-show`'s `evaluate` passes no memo either: `deep-show/src/scene3d.rs:570`
5. **An exported 3D frame with any light but the sun is evaluated twice**, once by the session for its light policy, which no export reads, and once by the renderer. `deep-show/src/export.rs:412` can leave that policy out with the session's own `frame_leaving(…, &["scene3d.lights"])`. Neither the time it saves nor a lit export's pixels have been checked.
6. **A kind a module contributes, `surface@1` among them, is built again every frame**, since the memo keeps the core builders alone. The castle builds five arches a frame. `deep-canvas-scene3d/src/contributed.rs:185` and `:614`
7. **A baked physics document holds each step as a JSON object.** The energy lesson's form is 67.5 MB, and the session keeps a second copy. `deep-physics-rapier/src/channels.rs:98`, `deep-canvas/src/schedule/mod.rs:2963`
8. **A 3D film with timed shots, pop-ups or readouts copies its whole document every frame, once for each, and compiles its motion again.** The energy lesson has all three. In the browser its 67.5 MB document is copied three times a frame and its motion compiled once or twice; in the app it is copied and hashed once, and compiled while the camera moves. Read from the code, not timed. The player skips the compile for a shot since #5739, but only when nothing else changes the document. The cure is to evaluate the held document with the few changed items beside it, as physics results already are (`Beside.items`). `deep-canvas-motion/src/shots/pose_fields.rs:1126`, `deep-play/src/popup.rs:26` and `:148`, `deep-canvas-motion/src/wire.rs:311`, `deep-app/src/scene_view.rs:597`
9. **A light probe with times of its own evaluates the scene again for each.** `deep-canvas-scene3d/src/probe.rs:294`
10. **A texture's texels stay decoded after upload**, up to 64 MiB a document, because the renderer reads them for their size before it looks the texture up. `deep-scene3d-render/src/maps.rs:398`
11. **A live match's record grows about 11 MB a minute.** `deep-logic/src/world.rs:960`
12. **A chart clones each column to test one key.** `deep-canvas-marks/src/data.rs:86`
13. **The web player still draws opaque parts with blending.** The same extra pipelines should save the same share of GPU time in a browser on an Apple GPU, but each one is a shader compile before a visitor's first picture. Not measured, so left off.
14. **The suite for #3523 can no longer build.** It writes a `wgpu-hal` line into a copy of `.cargo/config.toml`, and #1552 has since put one there, so cargo refuses the file for its doubled key. It compares a cold open's pipelines with the merge base's, so once it runs it will name the ones added here. `tests/acceptance/3523/helpers.mjs:142`
15. **Main's kit ledger is behind its own code.** At `0f03ae920f` it held no pass at the present digest for four canvas modules: effects, export, geo and physics. windoliver/deepbuild#6324 has since written a new one for effects. A release build of the hub's core refuses to start with such a module, so `node scripts/canvas-kit.mjs` has to pass and write the ledger again before the next one. It cannot pass yet: the geo module fails it on main, because no planted fixture proves the code `geo.bad_grid`. windoliver/deepbuild#6265, still open, adds one. The core built from this change lists the same modules, digests, registries and field lists as main's. `deep-show/kit-ledger.json`
16. **Three pipelines that differ only in the faces they cull compile the same Metal pipeline three times**, and the device holds each. Metal sets culling on the encoder, not in the pipeline. Sharing them means a patch to the vendored `wgpu-hal`. `vendor/wgpu-hal/src/metal/device.rs:1780`
17. **One hung read can stop the whole machine's queue.** The throttle asks `sysctl` for the free memory while it holds the table's lock, with no time limit. On December 22 one such call hung for ten minutes, and no session got a slot meanwhile. windoliver/deepbuild#6299, still open, gives such a reading ten seconds. `scripts/throttle.mjs:152`
18. **A live view's memory estimate leaves out what Metal takes for shaders.** On this Mac `separate-items` peaks at 61.2 MB where its estimate says 54.2, 11.4% under, and the suite for #2189 allows 10%. Main and this change read the same to the byte in eight runs each, taken in turn. Under a heavy load the device took about 4 MB less, and main passed. The estimate also picks the scale a large view draws at, so counting those bytes could change a picture. `crates/deep-gpu/src/meter.rs:606`
19. **The test bench cannot finish #1903's long reading.** That call plays three documents for five runs of 60 seconds each. Since #1414 a call to the render thread is given up on after five minutes, and since #6286 only a path-traced final may take longer. So the device half of `1903/separate-items` cannot pass on any Mac. `deep-gpu/src/wait.rs:10`

## What would catch a regression

- [held_memory.rs](../crates/deep-scene3d-render/tests/held_memory.rs): a renderer at rest holds no image of any pass it drew, and draws the same frame again.
- [scene_view/tests.rs](../crates/deep-app/src/scene_view/tests.rs): a quiet view in the app gives its memory back, with shadows, with a document's own operators and in a drawing look, and never sooner than two seconds after a change it waits for, at half speed.
- [quiet_core_memory.rs](../crates/deep-show/tests/quiet_core_memory.rs): the hub's core gives back the images of a 3D picture and of a print, and draws both again the same.
- [levels.rs](../crates/deep-groups-render/tests/levels.rs): the 2D compositor keeps no image of the size it drew before.
- [tests.rs](../crates/deep-scene3d-render/src/tests.rs): a part first masked or first in haze mid-play compiles nothing, and a part turned over by its scale culls the right side.

Each guard was also taken out of a copy of the code, one at a time. 32 such faults were planted, and each one made its test fail.

## Not run or not settled

- **Suite 3523.** It cannot build on main ([finding 14](#findings-left-largest-first)). Once it runs again it will name the pipelines added here, because it compares a cold open's pipelines with the merge base's.
- **Other machines.** Everything here ran on one Apple GPU.
- **quiet-check and the release preflight.** quiet-check compares the app's pages with main's, page by page. Both run at a release.
- **An unlocked screen.** The Mac was locked, so nothing that shows the app's window ran on the final code: the three files of 3516, `1609/ac8-pipelines`, `854/redraft-4688-refmacs/idle` and half of `1434/ac5-unchanged`, whose other half passes.
- **Tests for another machine.** `379/perf-lane`, `379/meter`, `379/reasons`, `379/window-memory`, `432/shadows`, `432/redraft/finish`, `432/redraft/product` and `1634/budgets` compare with numbers recorded on other Mac models. `464/indexed` and `464/see-through` want a second GPU. Two files of `4213-redraft` compare with pictures recorded on Linux.
- **Limits the load spoiled, on both builds.** `4213/ac2-service` reads 1.58 and 1.99 times here and 1.65 and 2.13 on main, where 1.5 is allowed. `3262/ac2-slow-call` holds its limit here, 1.06 times where 1.25 is allowed, but the run on main's build it wants beside it could not be judged.
- **Stopped by the clock.** `2888/ac5-castle-timing` builds main beside this change and compares the castle's GPU time on the two. The [first table](#measuring-the-changes) answers the same question.

## Landing it

- The web player's three sets are built again from this change, so its CPU share reaches the web with it. The full set is 9,563,319 bytes compressed, 2,043 more than main's (+0.02%), under its 12 MB limit. The figure set grows by 1,684 bytes, and the 2D game set shrinks by 2,222. Whoever lands second merges the sets with `scripts/player-merge.mjs`.
- Fourteen open pull requests share files with this change, three of them only the web player's. Eleven already conflict with main. The other three (windoliver/deepbuild#6319, windoliver/deepbuild#6322 and windoliver/deepbuild#6325) merge into main cleanly today. Each conflicts with this change in the web player's files, in the renderer's size list or in both, and nowhere else. Beyond the player's files, it adds two conflicts to the package audit (windoliver/deepbuild#6311), in `variants.rs` and in deep-play's `scene.rs`, and one to windoliver/deepbuild#6294, in `data_volume.rs`.
- In the renderer's two ceiling lists, whoever lands second writes the merged files' own counts, which can be below both sides' numbers.
- Two lines of main's own app tests are repaired here, because the new test is in the same file. With the `canvas-fixture` feature the file had not compiled since `385a16c3a5`, and one of its types failed the lint lane.
