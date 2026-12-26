# deep-player

## What it is for

The web player (issue #172; canvas primitives: Export: web player): the canvas core built for wasm32 on one thread. It seals the canvas modules it carries, loads a bundle's document and the files it names by hash, plays it on its recorded input track as the app does (physics in process on the pinned backend, logic on the browser's own WebAssembly engine running the programs the app rewrote, the GPU layer on WebGPU, 2D writer layers by Vello CPU), and answers `probe()`. Its page keeps the document's accessibility tree as DOM beside the canvas, the tree the app gives its accessibility seam, read through `tree()` and `readouts()` (issue #1045).

`node scripts/player-wasm.mjs` builds it and writes `web/dist/` (the module, its page glue and `player.json`). The export embeds the module's bytes, so nothing compiles per export and every machine writes the same bundle. The records are committed; the module and its glue are not (#4076), since every build renumbers the glue's names: they go on a commit of their own on `refs/player/<set>`, `web/dist/sets.json` names that commit and their SHA-256, and a build of deep-show or the lint lane lays them into `web/dist/<set>/`, which git ignores, after checking them.

It ships as a few fixed module sets (#1490), each a Cargo feature of its name and built into `web/dist/<set>/`: `figure` (text, look, marks2d, data, motion and input), `game2d` (adds physics, and logic on sandbox) and `full` (every module it carries, with the GPU layer, the 3D renderer and the effects' post stage for a sun's shadow). `web/dist/sets.json` records each set's compressed size, smallest first; the export takes the smallest set that holds every module a document uses.

## Where new code goes

- `src/seal.rs`: the module set the player carries, by its set's feature.
- `src/page.rs`: the player's surface to its index page (members, events, `probe()`).
- `src/worn.rs`: the look the shown shot names, which the piece and its screens are drawn in.
- `src/play.rs`: the piece played on its recorded track, the saves its steps ask for and a save opened (issue #1041).
- `web/gate.js`: whether this browser can run the bundle, asked before anything loads (#1040). It needs WebGPU, an adapter, and the features and limits the bundle's `gpu_needs` lists, and names what it lacks; the index page then opens the fallback page in the player's place.
- `web/bundle.js`: the bundle's manifest, each stored file inflated to the size the index gives and checked against its SHA-256 (#2892).
- `web/element.js`: the page's element, and the piece's saves in the browser's storage with the player's own controls for them.
- `src/play.rs`'s `read` and `set_recorded`, and `web/element.js`'s `#watch`: a piece's data (issue #1042). The readings the export recorded arrive as a bundle file and are what a bound value shows; each public source the bundle declares is asked by the page, with no cookie or credential, and its value enters the track as a reading at the first step not yet run, which `probe()` lists as `readings`. The page shows each value with its source and its age.
- `src/draw.rs`'s `Light` and `src/gpu.rs`'s `show3d`: today's light (issue #1042). A scene of painted solids casts its key sun's shadow through the effects' post stage, as the app's frames do, so the player hands the 3D renderer that stage for a frame whose sun casts one, and for no other frame. Its `particles@1` items are drawn as the film draws them, their dots through that stage and their meshes as an instancer's elements, each at its own time under a time remap (#6229). The other shipped effects aren't drawn: a `particles.stepped@1` item's rows come from its own operator each frame, which the player doesn't run. The web export's receipt lists each `effect@1` and `particles.stepped@1` item under `stand_in`.
- `src/net.rs`: a piece's match (#549): the Join prompt's state, the relay's hello checked before anything is sent, the join, and the copy of the lockstep match. `web/element.js` draws the prompt, takes only a person's click and owns the one connection, to the declared relay: `web/relay.js` tries WebTransport first and falls back to the WebSocket (#5761).
- `src/page.rs`'s measure members and `src/gpu.rs`'s read of the object-ID target: the viewer's measure tool (#1217), scene3d's own, as the page's session state. `web/element.js` takes its clicks and keys and draws its line, points and readout over the canvas.
- `src/page.rs`'s view members and `web/view.js`: the viewer's camera in the link (#1270). The page pans and zooms the canvas's own scope (`deep_canvas::scope`), writes `#view=` with `history.replaceState` once the view has been still 0.5 s, reads it once ready, and holds the Share button and the Go to field over the piece's places. None of it writes an entry or reaches the piece; `probe()` lists the view as `view` and the camera as `camera`.
- `src/pads.rs` and `web/element.js`'s `#pads`: the gamepad backend (#541). After each frame the page hands every pad it reports as `standard` to the player, which reads it through the input module's web row and writes the entries at the first step not yet run; a pad with any other mapping is never read, and raises `control.pad_unmapped` once, which `probe()` lists as `raised` beside the track's `entries` and `track_hash`.
- `web/element.js`'s `#openSound`, `#decodeSounds` and `#hear`, `web/worklet.js` and `web/sound.wasm`: a piece's sound (#294). The page decodes each sound file with the sound module (`crates/deep-player-sound`) before `ready` and hands the samples to an audio worklet, which mixes the app's own mix of the piece by clock time; while the page's sound runs, the player's clock is the sound's. None of it is in the module sets.

## What it may import

The player uses the canvas modules, `deep-play`, `deep-logic`, `deep-net`, `deep-relay`'s wire, `deep-physics-rapier`, `deep-text`, `deep-images`, `deep-marks-raster` and the page bindings (`wasm-bindgen`, `js-sys`). Optional dependencies include `deep-codecs`, `deep-gpu`, `deep-scene3d-render` and `deep-effects-render`. Never `deep-show`, the hub, the record or anything that reaches the machine.

## Deviations

- Outside the canvas lint's scope: its page glue needs `extern` exports and `cfg(target_arch)`. Every value a check reads is computed by the canvas crates it links.
- A save opens only where the recorded play asks for a save with the same full-state hashes (issue #1041). The player replays its recorded input track at load and takes no input from the viewer, and its session draws that replay, so a save written on another track, or one a migration would move, is refused, naming what differs, rather than drawn from a state the session doesn't hold. The app opens those (Logic: saves).
