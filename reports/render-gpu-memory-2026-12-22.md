# A 3D frame for less GPU time, and a quiet view for less memory

On the fourteen scenes that gave a steady reading, a 3D frame takes between 0.50 and 0.83 of the GPU time it took. The bench castle goes from **5.56 to 3.21 ms** at 1920 × 1080. A view that has had nothing to draw for two seconds gives most of its GPU memory back: the storybook castle's falls from **291 to 46 MB**, and a page of boxes from **201 to 32 MB**. The hub's canvas core, which never let go of an image, held **1,419 MB** after a few pictures for agents and now holds **7 MB**. Every picture compared is the same, bit for bit. [Measurements and limits](#measuring-the-changes).

The request was to pull the latest change, audit the canvas and the rendering engine in depth, and lower GPU time and memory, with no mistakes and as small a change as would do. A session on December 21 was cut off before it could land its work. This one put that work on main at `9f0724dc2c`, reviewed it line by line and finished it. Nothing is committed yet: the change is in the worktree `canvas-rendering-audit-2ded70`. The [decision record](../docs/adr/0133-opaque-parts-draw-whole-and-a-quiet-view-holds-no-targets.md) says why each part is safe.

Know before reading on:

- **The first frame after two quiet seconds comes later**: by about 10 ms at 2880 × 2160, and by up to 120 ms while this Mac was short of memory. That is the price of the memory. The frames after it are not slower, and a piece that holds a picture and then moves by itself does not pay it.
- **The web player gets the CPU savings and the smaller arrays, but not the faster opaque parts**, and only once its sets are built again.
- **The largest cost left is one the owner chose.** The samples of the geometry pass are stored so that exports match on every adapter: 133 MB at 1080p ([finding 1](#findings-left-largest-first)).

## What changed

**GPU time**

- **Opaque parts draw without blending and without a discard.** Apple's GPU skips a covered fragment only then. In a scene with no haze, water, soft shadows, area lights or lamp shadows, the shader leaves their code out too. These pipelines are extras beside the renderer's own. A live view makes four as it opens, so its frames compile nothing where main's compiled nothing, but for one case in the test bench's view (in the record). Any other renderer makes only those its scene draws with. A part that can lose a pixel still draws the old way: a mask, a level's band, a cut, or an opacity below 1. The app, exports and the native player get this. The web player does not. [forward_draw.rs](../crates/deep-scene3d-render/src/forward_draw.rs)

**Memory**

- **A view that is asked for nothing for two seconds frees its targets, its shadow maps and every image its passes and effects drew at its size.** That is 80 bytes a pixel for the targets, 5 more for ambient occlusion in the studio's film and night looks, 8 and up for each effect, 4 to 16 for the lists behind see-through parts, and up to 33.5 MB for the sun. The next frame makes them again. A piece that holds a picture and then moves is not caught at rest: the two seconds start at its next change. [held.rs](../crates/deep-scene3d-render/src/held.rs), [handoff.rs](../crates/deep-effects-render/src/handoff.rs), [scene_view.rs](../crates/deep-app/src/scene_view.rs)
- **The hub's canvas core frees them too.** It lives as long as the hub and draws an agent's pictures on its main line and on up to six workers on this Mac. Each has a renderer of its own, plus a compositor and a print pass for 2D pages in a drawn look, and each kept its images until the hub closed. [canvas_side.rs](../crates/deep-show/src/canvas_side.rs), [scene3d.rs](../crates/deep-show/src/scene3d.rs)
- **Shadow and environment arrays hold the layers in use**, where they held four cascades and four cubes. [cascades.rs](../crates/deep-scene3d-render/src/cascades.rs), [env.rs](../crates/deep-scene3d-render/src/env.rs)
- **The player holds none of the arrays it never draws.** [play.rs](../crates/deep-player/src/play.rs)

**The first frame**

- **Three groups of small pipelines are made beside the large ones.** A renderer made them one after another, before and after it started the large ones. With nothing in macOS's shader cache that cost a first frame up to a fifth of a second, now that a live view makes four more. [env.rs](../crates/deep-scene3d-render/src/env.rs), [lib.rs](../crates/deep-scene3d-render/src/lib.rs)

**CPU time**

- **A host keeps a document's compiled program beside the document.** The app and the web player found it by hashing the whole document every frame, and two views on one thread replaced each other's. [scene.rs](../crates/deep-play/src/scene.rs)
- **A curve is sampled once while its points hold.** A light grid's cell boxes are worked out once a frame and not once a light, and the document hash that is left reads in blocks. [memo.rs](../crates/deep-canvas-scene3d/src/memo.rs), [clusters.rs](../crates/deep-canvas-scene3d/src/clusters.rs), [scattered.rs](../crates/deep-canvas-scene3d/src/scene/scattered.rs)
- **Picking a variant copies the document only when it changes something.** [variants.rs](../crates/deep-canvas/src/document/variants.rs)

Six mistakes came with these on the way, and each has a test that fails on it:

- The frame path that only moves a part kept its culled side when an animated scale turned the part over. The shader used to hide that.
- A document with timed shots and variants would have played a clip once and stopped, when the clip takes its length from its asset. Main already does this to a document with timed shots and no variants, so that is repaired too.
- In a debug build the hub's core ran out of stack as it opened its renderer, because the renderer was copied once more on its way out. Main has 36 KB of stack to spare there. The core now keeps its renderers in boxes, off the stack.
- Every renderer made six extra pipelines up front, about 3 MB, and one of main's own memory tests failed on it. That is why a renderer now makes only those its scene draws with.
- A rest left three kinds of image behind, 8 to 16 bytes a pixel each: the last one the effects handed over, the lists behind see-through parts, and a drawing look's collections. Drawing every page at two sizes showed it, since only a kept image makes what is left grow with the size.
- A view could rest in the middle of a long hold. The app asks for the frame at the next change just early enough for one as fast as the last ([record 0085](../docs/adr/0085-a-held-3d-view-sleeps-on-a-timer-to-its-valid-until.md)), so after a rest the change could have shown late.

One mistake of main's is repaired with them. A drawing look's collection kept the size of the first frame it was drawn at, so after a resize the passes that read it got a picture of the old size. A rest frees that image, and the next frame would have shown the repair as a change.

## Measuring the changes

Release builds on an M5 Max that other sessions kept at a load of 26 to 51. The GPU's clock moves up to threefold with that load. So each GPU time comes from one process that draws main's pipelines and the new ones in turn, at 1920 × 1080. The times are medians. The ratio is the median of each frame against its neighbours, with the interval that holds it 95% of the time.

| Scene | Geometry pass, ms | Ratio, 95% interval | All passes, ms | Ratio, 95% interval |
| --- | --- | --- | --- | --- |
| castle bench | 3.80 → 1.41 | × 0.38 (0.37–0.39) | 5.56 → 3.21 | × 0.57 (0.57–0.58) |
| castle page | 3.39 → 1.28 | × 0.38 (0.37–0.39) | 5.12 → 2.95 | × 0.58 (0.57–0.60) |
| storybook castle | 8.34 → 3.50 | × 0.44 (0.43–0.49) | 9.14 → 4.37 | × 0.50 (0.48–0.53) |
| boxes bench | 1.47 → 0.54 | × 0.36 (0.36–0.37) | 2.14 → 1.18 | × 0.56 (0.55–0.56) |
| lit bench | 6.00 → 4.29 | × 0.73 (0.72–0.75) | 9.11 → 7.46 | × 0.83 (0.81–0.83) |
| city, 1634 | 4.99 → 3.09 | × 0.60 (0.59–0.61) | 5.76 → 3.82 | × 0.65 (0.64–0.67) |
| street, many lights | 1.73 → 1.06 | × 0.62 (0.61–0.62) | 2.46 → 1.75 | × 0.72 (0.71–0.73) |
| banner | 1.46 → 0.84 | × 0.58 (0.57–0.58) | 2.54 → 1.90 | × 0.75 (0.74–0.76) |
| ball and goal | 1.92 → 1.11 | × 0.58 (0.57–0.59) | 2.79 → 1.98 | × 0.71 (0.70–0.72) |
| rope bridge | 2.54 → 1.44 | × 0.57 (0.56–0.57) | 3.78 → 2.62 | × 0.70 (0.69–0.71) |
| surfaces | 6.93 → 2.71 | × 0.41 (0.37–0.43) | 8.06 → 4.01 | × 0.51 (0.48–0.53) |
| energy book | 4.08 → 3.81 | × 0.56 (0.31–1.39) | 5.50 → 5.49 | × 0.71 (0.56–1.30) |
| a page with every pass | 6.05 → 3.77 | × 0.66 (0.61–0.70) | 8.41 → 5.82 | × 0.72 (0.69–0.77) |
| instances, 1903 | 3.22 → 2.25 | × 0.70 (0.69–0.73) | 4.65 → 3.67 | × 0.80 (0.79–0.81) |
| forest, 2017 | 26.50 → 13.59 | × 0.51 (0.51–0.52) | 26.86 → 13.93 | × 0.52 (0.52–0.52) |

CPU time and GPU memory while a scene plays, main against the change, from three runs of `deep-gpu` each, and eleven of the energy book and the surfaces, with its counting allocator on. The load moves the milliseconds, so a time is the median frame of the calmest run. The instructions, which the processor counts, repeat within 5%. They cover the whole process, the reading back of each picture included, so their ratio understates a saving:

| Scene | CPU a frame, ms | CPU instructions a frame, millions | GPU memory, MB |
| --- | --- | --- | --- |
| castle page | 2.4 → 2.1 | 214 → 204, × 0.96 | 265 → 257 |
| ball and goal | 0.9 → 0.5 | 179 → 172, × 0.96 | 231 → 227 |
| banner | 50.2 → 10.7 | 1220 → 395, × 0.32 | 232 → 227 |
| rope bridge | 21.2 → 12.8 | 627 → 460, × 0.73 | 232 → 227 |
| storybook castle | 6.7 → 3.1 | 289 → 229, × 0.79 | 275 → 266 |
| surfaces | 73.1 → 71.5 | 1484 → 1483, × 1.00 | 268 → 263 |
| energy book | 27.2 → 28.1 | 1243 → 1245, × 1.00 | 361 → 352 |
| figure | 16.7 → 15.1 | 838 → 844, × 1.01 | 285 → 290 |
| city, 1634 (tenth percentile) | 13.65 → 10.18 | 404 → 344, × 0.85 | 201 → 205 |
| street, many lights (tenth percentile) | 2.27 → 1.76 | 210 → 203, × 0.96 | 197 → 201 |
| castle bench (tenth percentile) | 2.08 → 1.76 | 224 → 215, × 0.96 | 290 → 282 |

What a quiet view gives back, by the device's own count:

| Scene | Pixels, millions | GPU memory held, MB |
| --- | --- | --- |
| window bench | 3.07 | 343 → 48 |
| castle bench | 2.30 | 282 → 36 |
| storybook castle | 2.30 | 291 → 46 |
| lit bench | 2.07 | 242 → 37 |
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
| a page in a print look | 1,419 | 7 |
| four seconds with nothing to draw | 1,419 | 7 |

The whole process holds 1,713 MB on main at the end of that and 295 MB with the change. All its pictures are the same.

**What it costs**

- The first frame after a rest makes its images again and draws the sun's maps again. Measured after a pause of 2.5 seconds, that takes up to 6 ms more CPU time at 1920 × 1080 and 9 to 11 ms at 2880 × 2160, and the frame comes about 10 ms later there. Every pass takes the GPU the same time. With the Mac's swap nearly full, it came up to 120 ms later. A piece that holds a picture and then moves does not pay it at normal speed, because the two seconds start at its next change. It keeps its memory through the hold instead, as on main. In slow motion a hold can outlast that wait.
- A live view makes four more pipelines as it opens, on side threads, and one or two more when a part has extra lobes or a set draws from a row list. Metal takes memory for shaders 4 MiB at a time, so they add 4.2 MB to a scene or nothing. The figure, the city and the street gain such a block and had no array to shrink. The first picture comes as fast as main's: on four scenes in × 0.94 to × 1.02 of its time with nothing in macOS's shader cache, and no slower once the cache holds the shaders.
- After a rest, the hub's core opens its 2D compositor and print pass again. It compiles nothing, because the device keeps their pipelines. Its pictures for agents come as fast as on main, the first after a rest too.

## The proof

The pictures, the memory, the timings and the canvas kit ran with the final renderer on main at `658b8cd641`. Three pull requests have landed since, and none of them touches the renderer. Roads (windoliver/deepbuild#6295) shares no file with this change. The frame bot (windoliver/deepbuild#6270) and instant replay (windoliver/deepbuild#6282) changed the player's `play.rs` and `draw.rs`, as this does. The text merged without a conflict, but the result would not have compiled: main now draws the player's frames outside the browser too, for a bot that plays by pictures, and this change kept its held program to the browser. Four build conditions follow main's now.

On top of that merge, Clippy passes with warnings refused on the seven crates around it, the 69 tests beside that code pass, and the web player's three sets compile. The pictures a bot is shown are the same: 13 of the maze and the ferry, drawn by main's own program and by this one.

- **Pixels while a scene plays.** 225 documents drawn by main's build and by this one, 3,800 images of the final picture, the linear one, the object IDs and the depth: all the same.
- **Pixels after a rest.** 222 of them again, with everything freed before each frame, 3,776 images: all the same.
- **The app's real window.** Shown a still scene, and the same scene from another camera after six quiet seconds, it puts the same pictures on screen as main's. The two held boxes of 3516 change on screen 0.4 to 1.1 ms after the change is due, and a refresh takes 8.3 ms. Three seconds after that the whole process holds 221 to 229 MB in a window of 2560 × 1920 pixels, where main's holds 614 to 618.
- **What a rest leaves.** 115 documents drawn at two sizes. What stays is the three screen images, at 12 bytes a pixel, and up to 3 more. One document that only the test bench can draw keeps its ray histories.
- **No frame compiles more.** Of 204 documents that both builds draw, none compiles a pipeline in a frame where main's compiles nothing. Nor does any of the 1,200 later frames of 1634's night city, whose lamps switch on and off as it plays.
- **Tests.** 509 pass in the renderer, the effects, the canvas, the player, the app's view and the hub's core. Three fail, and they fail on main as well: `shader_layout::closed`, criterion 9 of 3016, and criterion 3 of 2656, which main lists as a known failure.
- **Hub suites.** The nine files of 3828, 4212 and 3262's redraft that drive the core all pass.
- **The canvas kit.** 23 of 24 modules pass on the core built from this change. The geo module fails, and main's own core fails it in the same way (finding 18).
- **Lint.** Clippy passes with warnings refused on every changed crate. Of the lint lane's other commands, 40 pass, ten fail only on lines main already had, the canvas lint among them, and four need TypeScript packages that are not built here. Three more read the built core, and all three fail in the same way on main's: the kit ledger, the listing's drift and its descriptions.

## What was tried and dropped

| Idea | Result | Why it was dropped |
| --- | --- | --- |
| Both resolve passes in one | 0.56 to 0.55 ms in the street, 1% of its frame | Every target change it needs is a risk, and it gains nothing |
| A sun's shadow pass with no fragment stage | 0.10 ms of the castle's 3.08 ms frame | A review found a wrong shadow in it |
| Object IDs in one 16-bit channel | 17 to 21 MB less at 1080p, no time | It needs a second path past 65,535 parts in a view |
| Opaque pipelines with the whole shader, and no leaner variant | The geometry pass takes × 0.93 and × 0.78 of main's time on the instances and the forest, where the leaner variant takes × 0.70 and × 0.51 | Little is covered in some scenes, so skipping hidden fragments alone gains little there |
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
8. **A 3D film with timed shots, pop-ups or readouts copies its whole document every frame, once for each, and compiles its motion again.** The energy lesson has all three. In the browser its 67.5 MB document is copied three times a frame and its motion compiled once or twice; in the app it is copied and hashed once, and compiled while the camera moves. Read from the code, not timed. The player skips the compile for a shot since #5739, but only when nothing else changes the document. The cure is to evaluate the held document with the few changed items beside it, as physics results already are (`Beside.items`). `deep-canvas-motion/src/shots/pose_fields.rs:1126`, `deep-play/src/popup.rs:26` and `:148`, `deep-canvas-motion/src/wire.rs:311`, `deep-app/src/scene_view.rs:595`
9. **A light probe with times of its own evaluates the scene again for each.** `deep-canvas-scene3d/src/probe.rs:294`
10. **A texture's texels stay decoded after upload**, up to 64 MiB a document, because the renderer reads them for their size before it looks the texture up. `deep-scene3d-render/src/maps.rs:398`
11. **A live match's record grows about 11 MB a minute.** `deep-logic/src/world.rs:960`
12. **A chart clones each column to test one key.** `deep-canvas-marks/src/data.rs:86`
13. **An agent that shows a page in a drawn print look, at the page's own size, gets no print of it back.** The reader that draws the page's inks refuses an item without a layer, a shown document never carries one, and the core drops the error. Only the plain picture comes back. At any other size both do. Main's core does the same. `deep-show/src/print.rs:139`
14. **The web player still draws opaque parts with blending.** The same extra pipelines should save the same share of GPU time in a browser on an Apple GPU, but each one is a shader compile before a visitor's first picture. Not measured, so left off.
15. **The suite for #3523 can no longer build.** It writes a `wgpu-hal` line into a copy of `.cargo/config.toml`, and #1552 has since put one there, so cargo refuses the file for its doubled key. It compares a cold open's pipelines with the merge base's, so once it runs it will name the ones added here. `tests/acceptance/3523/helpers.mjs:142`
16. **While it draws, the 2D compositor never lets go of an image size it has used.** Free layer images are matched by size and format and stay in the pool, so a run of pages of several sizes in a drawn look holds a set for each until the core rests. Read from the code. `deep-groups-render/src/groups.rs:737`
17. **A quiet view keeps the two screen images that are not on the screen**, 8 bytes a pixel together, 22 MB at 1920 × 1440. A view takes turns on three, and makes all of them before its first frame. `deep-gpu/src/view.rs:512`
18. **Main's kit ledger is behind its own code.** It holds no pass at the present digest for five canvas modules: effects, export, geo, physics and scene3d. A release build of the hub's core refuses such a module at startup, so `node scripts/canvas-kit.mjs` has to pass and write the ledger again before the next one. It cannot pass yet: the geo module fails it on main, because no planted fixture proves the code `geo.bad_grid`. windoliver/deepbuild#6265, still open, adds one. The core built from this change lists the same modules, digests, registries and field lists as main's. `deep-show/kit-ledger.json`
19. **The hub's core keeps one more renderer after an export with mattes**, with its targets at the export's size, because a quiet core frees only the renderer that draws pictures. Read from the code. `deep-show/src/scene3d.rs:616`
20. **Three pipelines that differ only in the faces they cull compile the same Metal pipeline three times**, and the device holds each. Metal sets culling on the encoder, not in the pipeline. Sharing them means a patch to the vendored `wgpu-hal`. `vendor/wgpu-hal/src/metal/device.rs:1780`
21. **One hung read can stop the whole machine's queue.** The throttle asks `sysctl` for the free memory while it holds the table's lock, with no time limit. On December 22 one such call hung for ten minutes, and no session got a slot meanwhile. windoliver/deepbuild#6299, still open, gives such a reading ten seconds. `scripts/throttle.mjs:152`

## What would catch a regression

- [held_memory.rs](../crates/deep-scene3d-render/tests/held_memory.rs): a renderer at rest holds no image of any pass it drew, and draws the same frame again.
- [scene_view/tests.rs](../crates/deep-app/src/scene_view/tests.rs): a quiet view in the app gives its memory back, with shadows, with a document's own operators and in a drawing look, and never sooner than two seconds after a change it waits for.
- [quiet_core_memory.rs](../crates/deep-show/tests/quiet_core_memory.rs): the hub's core gives back a 3D picture's images and a print picture's, and draws both again the same.
- [tests.rs](../crates/deep-scene3d-render/src/tests.rs): a part first masked or first in haze mid-play compiles nothing, and a part turned over by its scale culls the right side.

Each guard was also taken out of a copy of the code, one at a time. 27 such faults were planted, and each one made its test fail.

## Not run

- **The hub's TypeScript suites that drive the core:** 464's print snapshot, 2694, 4213, 4215, and the hub's own files of 3262. They need some fifty packages built first.
- **Rules that need those packages, or a program this worktree never built:** conformance-lint, slots, built-escapes, and two parts of repo-rules (licenses and physics-build).
- **Longer lanes:** quiet-check, which compares the app's pages with main's, and the release preflight.
- **Suites of the renderer's older issues:** the release runs of 379, 432, 486 and 2189, 1609's journeys, the timed budgets of 1634, and 854, 1434 and 3370. 3516 needs a release build and the whole command line, so its two documents were measured in the app's window instead. Suite 3523 cannot build on main (finding 15).
- **A lit scene in the app's real window.** The screen was unlocked for one short run, whose scene was sky and clouds. The app's view tests draw lit scenes through the real renderer and read the pixels back.
- **Other machines.** Everything here ran on one Apple GPU.

## Landing it

- Nothing is committed.
- Main has moved by two more pull requests. windoliver/deepbuild#6275 shares no file with this change. windoliver/deepbuild#6288 (slabs) changes the renderer's shader. Tried as a merge, it meets this change in one number: `lib.rs` in the renderer's size list, which becomes 7,372. A stack of slabs counts as a material with lobes, so it draws with the full shader here. That was read, not run. After that merge the pictures have to be compared again.
- The web player ships what `node scripts/player-wasm.mjs` last built. Its CPU share of this change reaches the web only once its three sets are built again, or merged with `scripts/player-merge.mjs` by whoever lands second. Built from this change before its last merge with main, the full set is 9,411,188 bytes compressed, 6,301 more than main's (+0.07%), under its 12 MB limit.
- Seven open pull requests share files with this change, each tried as a merge on December 22. Six already conflict with main. This change adds a conflict to three: the renderer's size list in windoliver/deepbuild#6281 and windoliver/deepbuild#6285, and `data_volume.rs` in windoliver/deepbuild#6294. windoliver/deepbuild#6236 merges cleanly.
- The package refactor of the same week, uncommitted in its own worktree, changes many of the same files. Whoever lands second merges, and takes the lower number in each of the renderer's two ceiling lists.
- Two lines of main's own app tests are repaired here, because the new test is in the same file. With the `canvas-fixture` feature the file had not compiled since `385a16c3a5`, and one of its types failed the lint lane.
