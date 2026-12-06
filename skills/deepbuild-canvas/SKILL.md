---
name: deepbuild-canvas
description: Teaches writing DeepBuild canvas documents (figures, films, boards and pieces) as JSON, and where to read the craft rules their checks hold them to. Use it to draw in DeepBuild. Generated from DeepBuild 0.0.0's kinds' schemas, module set 104e5edd0e2fcb559270a9c754a3a6e4b471dba4bd483608b7695b19a562e598; never edit by hand.
version: 0.0.0
---

# Drawing in DeepBuild

You draw in DeepBuild by writing a document: JSON data that names kinds and their fields, never code that runs per frame. Every frame is a function of the time and the controls, so seeking equals playing. A figure explains and never proves: only check results are evidence, never a picture. Write only the kinds and fields this skill lists. When none does what you need, say what is missing instead of approximating it.

## The working order

1. Start from a piece recipe or a gallery example. The figure below is one; `deep kinds --dump <folder>` writes this core's whole listing.
2. Write the document to a file and check it: `deep show --doc <doc ID> --document <file> --check --snap --json`, or the deep_show tool. It answers with the document's issues and snapshots by hash. Fix every error first.
3. Fix by patch: change one item at a time, check again, and judge by the numbers and the issues, never by eye.
4. Export: `deep export --document <file> --still <frame | marker> --out <file.png>`.
5. Open the file you exported.

With no tool that checks, copy the example below and change only what the task needs, keeping every key it writes.

## The document

A document is one JSON object. The keys to write first:

- format: always 1.
- profile: "figure" for a figure you can play with; the profiles are listed below.
- title: a short name.
- description: one sentence on what it shows; it is the accessible description.
- size: [width, height] in px, such as [1280, 720].
- camera: the ID of the camera@1 item the view looks through.
- requires: {"modules": {"scene3d": "^1", "motion": "^1", "input": "^1"}} for a 3D figure with controls.
- transport: {"span": "6s", "frame_rate": [60, 1]}: its length, at least a few seconds, and its frame rate.
- items: every item by its ID; each item repeats its ID and has a kind, a name and an order (below).
- assemblies: parts that move together: {"parent": null | assembly ID, "at": {"pos": [x, y, z]}, "motion": {"kind": "slide", "axis": [x, y, z], "range": [min, max]}, "value": 0, "apart": [x, y, z], "order": n}. A part joins an assembly by naming it as its parent.
- controls: what a viewer sets. A slider: {"kind": "slider", "class": "document", "label": "Throttle", "role": "slider", "range": [0, 1], "default": 0, "increment": 0.01}. Stages: {"kind": "stages", "class": "document", "label": "View", "role": "group", "default": "<stage>", "stages": {"<stage>": {"label": "…", "shot": "<shot ID>"}}}.
- drivers: a value computed from others every frame: {"target": "<path>", "expr": "numeric expression", "vars": {"s": "controls/<control ID>/value"}}. A target is "items/<ID>/params/<field>[/<field>…]", "assemblies/<ID>/value" or "data/<name>". Expressions are numeric and loop-free.
- channels: keyed values over time at a target path.
- shots: camera framings a stage names: {"camera": "<camera ID>", "move": "hold", "target": [x, y, z], "orbit": {"azimuth": deg, "elevation": deg, "distance": m}}.
- card: the figure card: {"fig": "Fig. 1", "title": "…", "hint": "…", "readout": "…"}; a readout is a template whose {path} slots read values, such as "Throttle {controls/throttle/value}".
- variants: named sets of patches a choice control picks between.
- packs: the packs it names, such as the pack of a piece recipe.
- audit: {"support": {"floating": ["<item ID>"]}}: the items the geometry audit takes as held in place, such as a floor.

Every key the core reads: format, id, profile, title, description, seed, transport, size, safe, aspect, look, camera, locale, light_policy, budget, requires, packs, data, assets, items, collections, assemblies, channels, drivers, constraints, clips, placements, time_remaps, transitions, shots, markers, controls, inputs, bound_values, status_bindings, variants, card, audit, script, record, source, worlds, brief, checks, strips, emitters, buses, processors, spawns, ducking, bakes, tempo_map, sounds, foley_materials, tour, rewind, ports, viewer_tools. Leave out layers and each item's layer: the hub stamps them from your connection.

An item is {"id": "<its key in items>", "kind": "name@major", "name": "a readable name", "order": "a0", "params": {…}, "at": {"pos": [x, y, z]}}. id, kind, name and order are required; order is a sort key, "a0", "a1" and so on, unique in the document. parent names an item or an assembly. Its keys: id, kind, parent, name, role, params, at, adjust, visible, pickable, order, broken_out, modifiers, materials, material, constraints, cast_shadow, receive_shadow, lod, tone, halo, relations, hidden_view, anchors. Its role is one of part, control, label, data, decoration.

Profiles: figure, film, scene, world, view, board, sheet, chart, cells. In 3D, units are metres with +Y up and at.pos is the item's centre; in 2D, px with y down. Times are strings such as "1.5s". A paint is {"fill": {"role": "accent"}}, a look role and never a raw color: accent, ink, muted, raised.

## Stills, formulas, simulations and web pages

- A still comes in as SVG through a vector@1 item: the file goes in by its sha256 hash (src), and every SVG color maps to a look role in colors. The import runs no script and loads nothing from the network. A <text> element is refused (convert it to outlines), and filters and embedded rasters come back as issues naming the element.
- A formula comes from the typeset job (deep_job): LaTeX or Typst in, an SVG with one id per term out, which a vector@1 item imports. Never set a formula as text.
- An offline simulation comes in as an agent bake: per-frame rows or meshes you computed yourself, played by time. Its values count as your word, never as a reading. Reach for a bake before logic.
- A web page opens in your browser, never in the canvas.

## Explainer effects

An effect@1 item draws an explainer effect at its anchor: {"kind": "effect@1", "params": {"kind": "<effect kind>", "anchor": "<item ID>", "axis": [x, y, z], "<effect kind>": {…its own params}}}. Each kind's params sit under its own name; the kinds and their params are under effect@1 in the kinds below. A driver can set one of them from a control, such as "items/plume/params/plume/reach". An effect never feeds a check.

## Craft checks

A film's brief names the craft checks it wants, which hold it to the brief's thresholds and never pass it on their own; before its first render, read each one's description, thresholds and fix in the guide `craft` with deep_kinds.

## Example: a figure that passes the checks

```json
{
  "format": 1,
  "profile": "figure",
  "title": "A test rig: an engine on a stand",
  "description": "An engine on a stand with a throttle slider that drives its exhaust plume, and two views, each with its own shot.",
  "size": [1280, 720],
  "camera": "cam",
  "requires": {"modules": {"scene3d": "^1", "motion": "^1", "input": "^1"}},
  "transport": {"span": "6s", "frame_rate": [60, 1]},
  "items": {
    "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0", "params": {"projection": "perspective", "target": [0.4, 0.8, 0], "orbit": {"azimuth": 30, "elevation": 15, "distance": 5}, "fov": 40}},
    "floor": {"id": "floor", "kind": "mark.box@1", "name": "Floor", "order": "a1", "params": {"size": [6, 0.1, 4], "paint": {"fill": {"role": "raised"}}}, "at": {"pos": [0, -0.05, 0]}},
    "stand": {"id": "stand", "kind": "mark.box@1", "name": "Stand", "order": "a2", "params": {"size": [1.8, 0.5, 0.6], "paint": {"fill": {"role": "muted"}}}, "at": {"pos": [0.1, 0.25, 0]}},
    "engine": {"id": "engine", "kind": "mark.box@1", "name": "Engine", "order": "a3", "parent": "rig", "params": {"size": [1.4, 0.5, 0.5], "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [0, 0.75, 0]}},
    "nozzle": {"id": "nozzle", "kind": "mark.box@1", "name": "Nozzle", "order": "a4", "parent": "rig", "params": {"size": [0.2, 0.5, 0.36], "paint": {"fill": {"role": "ink"}}}, "at": {"pos": [0.8, 0.75, 0]}},
    "plume": {"id": "plume", "kind": "effect@1", "name": "Exhaust plume", "order": "a5", "params": {"kind": "plume", "anchor": "nozzle", "axis": [1, 0, 0], "plume": {"radius": 0.18, "reach": 0.5, "heat": 0.2, "shock_cells": 4, "turbulence": 0.2, "seed": 7}}}
  },
  "audit": {"support": {"floating": ["floor"]}},
  "assemblies": {
    "rig": {"parent": null, "at": {"pos": [0, 0, 0]}, "apart": [0, 0.4, 0], "order": 0, "value": 0}
  },
  "controls": {
    "throttle": {"kind": "slider", "class": "document", "label": "Throttle", "role": "slider", "range": [0, 1], "default": 0.2, "increment": 0.01},
    "view": {"kind": "stages", "class": "document", "label": "View", "role": "group", "default": "side", "stages": {"side": {"label": "Side", "shot": "side-shot"}, "exhaust": {"label": "Exhaust", "shot": "exhaust-shot"}}}
  },
  "drivers": {
    "reach": {"target": "items/plume/params/plume/reach", "expr": "0.5 + 2.5 * s", "vars": {"s": "controls/throttle/value"}},
    "heat": {"target": "items/plume/params/plume/heat", "expr": "0.2 + 0.8 * s", "vars": {"s": "controls/throttle/value"}}
  },
  "shots": {
    "side-shot": {"camera": "cam", "move": "hold", "target": [0.4, 0.8, 0], "orbit": {"azimuth": 30, "elevation": 15, "distance": 5}},
    "exhaust-shot": {"camera": "cam", "move": "hold", "target": [1.6, 0.75, 0], "orbit": {"azimuth": 60, "elevation": 10, "distance": 3}}
  },
  "card": {"fig": "Fig. 1", "title": "An engine on a test stand", "hint": "Drag Throttle to open the plume", "readout": "Throttle {controls/throttle/value}"}
}
```

## Kinds (module set 104e5edd0e2fcb559270a9c754a3a6e4b471dba4bd483608b7695b19a562e598)

Each entry as name@major, with its origin when not first party and its stability when not stable; then its fields as name: type, unit, [min, max] and = default, each left out when it has none. Entries with no fields share one line.

### kind@1

- test.slab@3: width: number m [0, 1000] = 10; height: number m [0, 1000] = 10; label: string = ""; corner: number m [0, 100] = 0
- camera@1: projection: perspective | orthographic | isometric = "perspective"; target: [x: m, y: m, z: m] = [0,0,0]; position: [x: m, y: m, z: m]; orbit: {azimuth?: deg, elevation?: deg, distance?: m}; roll: number deg [-360, 360] = 0; view_width: m; fov: number deg [0, 179] = 40; shift: [x, y] (fractions of the view) = [0,0]; user: {turn?: f32, tilt?: f32, zoom_rate?: f32, pitch?: [min: deg, max: deg], yaw?: [min: deg, max: deg], zoom?: [min, max], pivot?: target | eye, pan?: {bounds?, margin?, edge?}, zoom_at?: pointer | center} = {}; fit: {keep: [ID], pad?: f32, avoid?: overlay | none, place?: [x, y] | thirds_left | thirds_right, fill?: 0..1}; yield: {resume_after?: s, ease_back?: s, ease?: in_out_cubic}; reduced_motion: hold = "hold"; near: m | auto = "auto"; far: m | auto = "auto"; dof: {focus?: ID | m, f_stop?: f32, blades?: u8}; exposure: EV100 | from_lens; lens: {focal_length: mm, sensor?: [w: mm, h: mm], fit?: horizontal | vertical | wider}; aperture: {f_stop?: f32, blades?: u8}; shutter: {angle?: deg}; iso: f32
- circle@1: center: [x: u, y: u] = [0,0]; r: number u [0, 100000] = 0; inner_r: number u [0, 100000] = 0; arc: {from: deg, to: deg}; paint: {fill?: {role?, gradient?, hatch?, steps?, fill?, opacity?}, stroke?: {role?, width?, dash?, line?, opacity?}, opacity?: 0..1, shade?: {kind?, role?}, drop?, glow?, bevel?, satin?}; status: {source: text, as_of?, legend?}; ops: [{trim?, round_corners?, offset_path?, zigzag?, pucker?, twist?, repeater?}] ≤ 8 (one op each); z: f32 = 0; draw_order: back | body | front | auto = "auto"
- series@1: source: text (a reading or stream handle, or a physics output ID); t: {dtype, len: u32, data} (an i64 column, in flicks); v: {dtype, len: u32, data} (an f32 column); o: {dtype, len: u32, data} (an f32 column); h: {dtype, len: u32, data} (an f32 column); l: {dtype, len: u32, data} (an f32 column); c: {dtype, len: u32, data} (an f32 column); append: {source, rule}; chunk: u32 (rows); capacity: u32 (rows); gap: span | flick; calendar: {tz, sessions}; window: [t0, t1] | {last: count}; decimate: m4 | ohlc | minmax | none; bucket: text (1px, or a duration); columns: {name → {mean?, std?, min?, max?, sum?, ema?, length}}; marks: [name] (each line, area, candle, band, bar, rule or tag); candle: {up: role, down: role}; crosshair: {snap, readout}; box: [x, y, w, h]; role: role
- test.rect@1: w: number u [0, 100000] = 100; h: number u [0, 100000] = 100; fill: [r: u8, g: u8, b: u8] | {role} = [255,255,255]
- test.dot@1: radius: number m [0, 1000] = 0.1; fill: [r: u8, g: u8, b: u8] | {role} = [255,255,255]
- score.music@1: instruments: {ID → {source: sampled {library, preset} | pluck {preset, overrides} | synth {preset} | {type, preset}, stem?: name, bass?: bool}}; events: {ID → {at: time | flick, inst: ID, pitch: name | f32, dur: f32 | text, vel?: 0..1, pan?, gain?: dB, attack?, release?, bend?, vib?, strum?: s}}; loop: {from: text, to: text} (each a bar:beat); stems: {name → sha256}
- test.defaults@1: count: number u [0, 100] = 1; pace: slow | fast = "slow"; reach: [x: u, y: u, z: u] = [1,2,3]; tint: {r: 0..1, g: 0..1, b: 0..1} = {"b":0,"g":0.5,"r":1}
- arch.wall@1: a: [m, m] m; b: [m, m] m; thickness: m m = 0.2; height: m m = 2.7; justify: center | left | right = "center"; outside: left | right | none = "none"; cut_height: m m = 1.2; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}
- arch.opening@1: wall: wall ID; type: door | window = "door"; at_along: m m = 0; width: m m = 0.9; height: m m = 2.1; sill: m m = 0; swing: in | out = "in"; hinge: left | right = "left"; open: 0..1 = 0; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}
- arch.slab@1: outline: [[x, y]] m; holes: [[[x, y]] | item ID] m = []; thickness: m m = 0.2; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}
- arch.roof@1: type: gable | hip | shed | flat | mansard | gambrel | dutch | conical | hip_ridge | hip_gable | overhang_gable | flush_gable | pyramid = "gable"; size: [m, m] m; pitch: deg deg = 30; overhang: m m = 0; parapet: m m = 0; frame: frame ID; raise: f32; profile: straight | folded = "straight"; corner_rise: m m = 0; corner_reach: m m; eave_reach: m m; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}
- arch.stair@1: type: straight | l | u | spiral = "straight"; rise: m m = 2.7; width: m m = 0.9; turn: left | right = "left"; split: u16 = 0; rails: none | left | right | both = "none"; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}
- arch.zone@1: outline: [[x, y]] m; holes: [[[x, y]] | item ID] m = []; name: text = ""; floor: level ID
- arch.level@1: elevation: m m = 0; height: m m = 2.7
- arch.guard_rail@1: around: item ID; except: [edge index] = []; skip_along_walls: bool = false; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}
- arch.bay_frame@1: bays: [m] ≤ 15 m; depth_bays: [m] ≤ 8 m; eave_height: m m; column: {diameter: m, sides?: round | 8, taper?: 0..0.1, plinth?: {height: m, width: m}} m; omit: [[u8, u8]] = []; purlins_per_bay: u8 = 1; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}
- arch.bracket@1: on: `column` | between; frame: frame ID; steps: u8; reach: m m; height: m m; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}
- cells@1: size: {cols: u16, rows: u16, cell: [px, px]}; font: {family: font, size: px, fallback: [font], ligatures: bool}; palette: {fg: role, bg: role, ansi: [role] (16), truecolor: bool}; frame: {revision: u64, base: u64, cells: [{g: grapheme, fg, bg, attrs: u16, link}], attrs: [name], cursor: {x, y, shape, visible, blink}, scroll, links, images: [sha256], modes}; patch: {revision: u64, base: u64, rows: [{y: u16, x: u16, cells}], cursor: {x, y}}; title: text; cwd: path; progress: 0..1; bell: u32; play: {asset: sha256, start: time | flick, in: flick, rate: number | text (p/q) | [p, q]}; grid: {array: <logic>.<name>, size: [cols, rows: u16], glyphs: [grapheme] ≤ 4096, roles: [role] ≤ 16, attrs: [name] ≤ 8}; grid.array: string; grid.size: [cols, rows: u16]; grid.glyphs: [grapheme] ≤ 4096; grid.roles: [role] ≤ 16; grid.attrs: [name] ≤ 8 (bits 20 to 27, in order) = ["bold","italic","underline","inverse","dim","strike"]
- gpu.material@1: about: string ≤ 400 (chars); inputs: {name → {type, unit?, range?: [min, max], default?, from}} (from: t | time | seed | {param | channel | texture | texture3d | storage | phase | role | column | attribute | time | seed}); steps: {step ID → {op: <name>@<major>, args?, when?: step ID}} ≤ 256; source: {wgsl: asset ID}; outputs: {name → step ID | number | bool | [number | bool] | {from?, texture?, texture3d?, storage?, readback?, instances?}} (blend: replace | over | add | multiply | screen); determinism: exact | same_machine | live_only; cost: {ns_per_px?: f32, ns_per_element?: f32}; resolution: full | half | quarter | {of: <input>, scale: ratio}; fallback: none | look; uses: [<operator>@<major>]; origin: shipped | pack | composed; chain: effects | finish; order: key (fractional); applies_to: view | collection; elements: u32 ≤ 1048576 | {from: <op>.<output>, max: u32 ≤ 1048576}; workgroup: 64 | 128 | 256 | [8, 8] | [16, 16]; after: [operator ID]; fuse: pixel_wise | none
- gpu.pass@1: about: string ≤ 400 (chars); inputs: {name → {type, unit?, range?: [min, max], default?, from}} (from: t | time | seed | {param | channel | texture | texture3d | storage | phase | role | column | attribute | time | seed}); steps: {step ID → {op: <name>@<major>, args?, when?: step ID}} ≤ 256; source: {wgsl: asset ID}; outputs: {name → step ID | number | bool | [number | bool] | {from?, texture?, texture3d?, storage?, readback?, instances?}} (blend: replace | over | add | multiply | screen); determinism: exact | same_machine | live_only; cost: {ns_per_px?: f32, ns_per_element?: f32}; resolution: full | half | quarter | {of: <input>, scale: ratio}; fallback: none | look; uses: [<operator>@<major>]; origin: shipped | pack | composed; chain: effects | finish; order: key (fractional); applies_to: view | collection; elements: u32 ≤ 1048576 | {from: <op>.<output>, max: u32 ≤ 1048576}; workgroup: 64 | 128 | 256 | [8, 8] | [16, 16]; after: [operator ID]; fuse: pixel_wise | none
- gpu.compute@1: about: string ≤ 400 (chars); inputs: {name → {type, unit?, range?: [min, max], default?, from}} (from: t | time | seed | {param | channel | texture | texture3d | storage | phase | role | column | attribute | time | seed}); steps: {step ID → {op: <name>@<major>, args?, when?: step ID}} ≤ 256; source: {wgsl: asset ID}; outputs: {name → step ID | number | bool | [number | bool] | {from?, texture?, texture3d?, storage?, readback?, instances?}} (blend: replace | over | add | multiply | screen); determinism: exact | same_machine | live_only; cost: {ns_per_px?: f32, ns_per_element?: f32}; resolution: full | half | quarter | {of: <input>, scale: ratio}; fallback: none | look; uses: [<operator>@<major>]; origin: shipped | pack | composed; chain: effects | finish; order: key (fractional); applies_to: view | collection; elements: u32 ≤ 1048576 | {from: <op>.<output>, max: u32 ≤ 1048576}; workgroup: 64 | 128 | 256 | [8, 8] | [16, 16]; after: [operator ID]; fuse: pixel_wise | none
- graph@1: graph: {nodes: [{id: ID, w: u, h: u, group?: ID, item?: item ID}], edges: [{id: ID, a: node ID, b: node ID, min_len?: u16}]}; layout: {algo: name | {name → {iterations?: u16, rings?}}, direction?: down | right, seed: u64, spacing?, mix?: {from: ID, to: ID, at: 0..1}} (algo: a graph.layout@1 entry, alone or with its fields; spacing: {node, rank, edge} in u; a layout that mixes takes no algo or seed); memory: {node ID → [rank: u32, order: u32, x: u, y: u]}; groups: box | none; layouts: {layout ID → {algo: name | {name → {iterations?: u16, rings?}}, seed: u64, memory?}} (each as the layout field reads it, with a memory of its own); route: {mode?: name, clearance?: u}; flow: {unit: text, scale: u, tolerance?: f64, store?: {ID → f64}} (scale in u per unit, or m per unit for a flow.flow3d ribbon; with it, each node is as tall as its larger flow and each edge a band value × scale wide)
- logic@1: program: asset ID; debug: asset ID; step_rate: Hz; clock: fixed | on_input; due: name; open: name; finish: name; reads: [control ID | reading ID | path]; writes: {name → {type, count?: u32, interpolate?, unit?}}; emits: {kind → {fields, max_per_step?: u16, always_visible?: bool, offset?: bool}}; fires: {world → [input ID]}; budget: {fuel?: integer, memory?: number, stack?: number}; checkpoint: {every?: integer, budget?: bytes}; assets: [asset ID | {gen: <pack>.<provider>, params}]; links: [{name, asset: asset ID}]; saves: {slots?: integer, request?: name, ends?: name, migrate?}; carry: {request: name, out: [name]}; carry_in: {arrays: {name → {type, count?: u32}}, accepts: [sha256]}; profile: {arrays: {name → {type, count?: u32}}, request: name}; settings: {name → number}; preview: {reads?: [control ID | path], writes?: {name → {type, count?: u32}}}; services: {service@major → {max_per_step: u16}}; mirrors: [{array: path, at: name}]; fog: {grid: <logic>.<name> (i32, two bits a player), size: [cols, rows], origin?: [x, z], cell?: m}; pages: {max: u32, slots: u16, moves?: u8, lead?: u8, init?: zero | {asset: asset ID} | {gen: <pack>.<provider>, params}, written_max?: integer, web_max?: integer}; parallel: {blocks: u8, out?: [{at: name, stride: integer}], scratch?: [{at: name, bytes: integer}], fuel?: integer}; process: {kinds: [name]}; circuit: {nodes: [name], parts: [{id, kind, …}]}; lanes: {graph: {paths: [path ID], two_way?: [path ID], speed: {path ID → m/s}, bays: {name → [x, y]}, join?: m}, vehicle: {length, width, gap, speed, accel, decel, lift?: {max, speed}}}; separation: {movers: [{id, class, route: [{fix, at}], speed: [{from_fix, speed}], band: [{fix, min, max}], start}], minima: {lateral, vertical, by_pair: [{leader, follower, min, at, basis}]}}; source: {paths: [path], build: {toolchain: text, lockfile: path, target: text, command: [text]}} (paths and the lockfile are repo paths; toolchain is name@version; target is wasm32-unknown-unknown); wasm: text (the program's bytes, which the hub inlines)
- world.cells@1: cell_size: m; anchor: <logic ID>.<vec3>; load_radius: u16; unload_radius: u16; max_resident_cells: u16; cells: {cell → {doc: sha256, bounds: [[x, y, z], [x, y, z]]}} (a cell's key is "[cx,cz]", two whole numbers)
- look.finish@1: tone_map: none | filmic | agx | neutral | {agx} (agx: {white: f32, contrast: f32}) = "none"; exposure: EV100; grade: {white_balance, slope: [r, g, b], offset: [r, g, b], power: [r, g, b], saturation: f32} (white_balance: {temperature: K, tint}) = {}; deband: string = "none"; deband_lsb: 0..2 (8-bit steps) = 1; ao: none | {radius, strength, samples, resolution, multi_bounce, specular} (radius: m, samples: 8 | 16, resolution: half | full) = "none"; bloom: none | {intensity, radius, threshold, tint, dirt} (threshold: EV100 | none, tint: linear RGB, dirt: {texture: sha256 | seeded, intensity}) = "none"
- media.strip@1: track: u16; src: sha256 | {asset?: sha256, synth?, score?: item ID}; start: flick | time; in: flick | time; out: flick | time; rate: number | [p, q] | <p>/<q> | {ramp: {to, over, shape?: linear | exp}}; offset: flick | time; span: flick | time; loop: bool; gain: dB | text (-inf) | {keys: [{t: flick, value: dB | text, interp?}]}; pitch: st | expr; pan: -1..1; bus: bus ID; enabled: bool | {keys: [{t: flick, value: bool, interp?}]}; fade_in: {length: flick, curve?: linear | equal_power | exp}; fade_out: {length: flick, curve?: linear | equal_power | exp}; align: {onset?: strongest | first, to: flick | time}; at_stage: play | wait; tags: [text]
- cut.words@1: recording: name; keep: [index | [first: index, last: index]] = []; search: ms = 200; crossfade: {min?: ms, max?: ms} = {"max":40,"min":5}
- arrange@1: items: [item ID] = []; relations: [{a: ID, rel: on | inside | next_to | against | facing | near | apart, b: ID, d?: m}] = []; broken_out: [item ID] = []
- cues@1: cues: [{id?, when?, gap?, span?, ease?, lag?, order?, targets?, set?, kind?, params?}] ≤ 512 = []; words: {text?, sub?, data?} = {}
- net@1: relay: text (one https URL) = ""; players: 2 to 8 | {min: 1 to 8, max: 2 to 8} = 2; step_rate: number Hz [1, 240] = 60; delay: number [0, 30] = 2; window: number [0, 16] = 8; hash_every: number [1, 100000] = 60; timeout: number s [0.05, 3600] = 5; draw_after: [control ID] = []
- net.server@1: host: text (one https URL) = ""; max_players: number [1, 64] = 64; step_rate: number Hz [1, 240] = 60; snapshot_rate: number Hz [1, 240] = 20; auth: token | none = "token"; auth_timeout: number s [0.05, 3600] = 5; join_in_progress: bool = true; delta_window: number snapshots [1, 255] = 16; visibility: {<logic>.<name> → all | owner | team | spatial} = {}; interest: {cell_size: m, radius: m}
- spread@1: pages: [left: ID, right: ID]; size: [width: mm, height: mm]; angle: number deg [0, 180] = 0; spine_gap: number mm [0, …] = 2
- card@1: outline: [[x, y]]; folds: [{line: [[x, y]], kind: valley | mountain}]; tabs: [{path: [[x, y]], to: ID}]; art: {front: sha256, back?: sha256 | blank}; paper: {caliper: mm}
- salience@1: show: u8 = 9; fits: u32; items: [{id: ID, facts: {needs_you: bool, sent_back: bool, failing: bool, lacks_proof: bool, touched: bool, changed: bool, priority?: i16}, priority?: i16, file?: bool}] = []; evidence: bool = false
- record.timeline@1: target: path; from: number; to: number
- mark.box@1: size: m | [x, y, z]; size_space: string = "screen"; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}; status: {source: text, as_of?, legend?}; open: {at_px: px, doc: doc ID}
- mark.cylinder@1: size: m | [x, y, z]; size_space: string = "screen"; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}; status: {source: text, as_of?, legend?}; open: {at_px: px, doc: doc ID}
- mark.sphere@1: size: m | [x, y, z]; size_space: string = "screen"; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}; status: {source: text, as_of?, legend?}; open: {at_px: px, doc: doc ID}
- mark.line@1: points: [[x, y, z] | ID] | {array: <logic>.<name>, rows: [from, to] | all}; mode: string = "strip"; width: px | [px]; dash: [px] ≤ 2; ends: {start?: none | arrow | open | stealth | dot | ring | square | diamond | bar, end?: none | arrow | open | stealth | dot | ring | square | diamond | bar, size: f32, width: f32}; cap: butt | round | square; join: miter | round | bevel; edges: {of: ID (or ID#part), kind: all | quads | cage | crease {angle: deg}, border: bool, material: bool}; trail: {of: ID, span: s, segments: 1 to 64, width: px, taper: f32, fade: f32, space: world | local, window: span | since {on, until, keep: 1 to 8} | whole {from}, rate: Hz, max_points: u32}; hidden: {dash: [px] ≤ 2, paint}; fog: bool = true; size_space: string = "screen"; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}; status: {source: text, as_of?, legend?}; open: {at_px: px, doc: doc ID}
- mark.point@1: size: px; shape: string = "dot"; from: video {asset, frames, depth: luma | r, near, far, fov: [deg, deg], step}; fog: bool = true; size_space: string = "screen"; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}; status: {source: text, as_of?, legend?}; open: {at_px: px, doc: doc ID}
- mark.text@1: text: string = ""; font: string = "body"; size: px | m; facing: string = "camera"; fog: bool = false; size_space: string = "screen"; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}; status: {source: text, as_of?, legend?}; open: {at_px: px, doc: doc ID}
- mark.image@1: asset: sha256; alt: string = ""; size: [w, h]; facing: string = "camera"; fog: bool = true; size_space: string = "screen"; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}; status: {source: text, as_of?, legend?}; open: {at_px: px, doc: doc ID}
- light.sun@1: illuminance: lux = 10000; shadow: bool = false; angle: deg = 0.53; color: [r, g, b] | [r, g, b, a]; priority: integer = 0; temperature: K; flicker: f32 | channel; cascades: 1 to 4 = 3; split: f32 = 0.5; shadow_far: m | auto = "auto"; fade: bool = true
- light.point@1: power: lumens | from_file lm = 800; range: m | auto m = "auto"; radius: m m = 0.05; color: [r, g, b] | [r, g, b, a] = [1,1,1]; temperature: K K; priority: integer = 0; shadow: bool = false; flicker: f32 | channel = 1; receivers: collection | [collection] | all = "all"; casters: collection | [collection] | all = "all"; distribution: sha256; distribution_rotation: deg deg = 0; fill: bool = false
- light.spot@1: power: lumens | from_file lm = 800; range: m | auto m = "auto"; radius: m m = 0.05; color: [r, g, b] | [r, g, b, a] = [1,1,1]; temperature: K K; priority: integer = 0; shadow: bool = false; flicker: f32 | channel = 1; receivers: collection | [collection] | all = "all"; casters: collection | [collection] | all = "all"; distribution: sha256; distribution_rotation: deg deg = 0; fill: bool = false; inner: deg deg = 0; outer: deg deg = 45
- light.area@1: power: lumens | from_file lm = 800; range: m | auto m = "auto"; radius: m m = 0.05; color: [r, g, b] | [r, g, b, a] = [1,1,1]; temperature: K K; priority: integer = 0; shadow: bool = false; flicker: f32 | channel = 1; receivers: collection | [collection] | all = "all"; casters: collection | [collection] | all = "all"; distribution: sha256; distribution_rotation: deg deg = 0; shape: rect | disk = "rect"; size: [m, m] m = [0.5,0.5]
- light.probe@1: type: reflection | irradiance = "reflection"; size: [x, y, z] m = [4,3,4]; shape: box | ellipsoid = "box"; falloff: f32 = 0.2; priority: i8 = 0
- material@1: base_color: [r, g, b, a] | [r, g, b] | role | {role: role} = [0.8,0.8,0.8,1]; metallic: f32 = 0; roughness: f32 = 0.5; specular_level: f32 = 0.5; specular_color: [r, g, b] | [r, g, b, a] = [1,1,1]; emission: [r, g, b] | [r, g, b, a] = [0,0,0]; emission_strength: f32 = 1; from: material name; alpha: f32 = 1; alpha_mode: opaque | mask | blend | add = "opaque"; alpha_cutoff: f32 = 0.5; coat: f32 = 0; coat_roughness: f32 = 0.03; sheen: {weight: 0..1, color: [r, g, b] | [r, g, b, a] | base, roughness: 0..1}; anisotropy: {strength: -1..1, rotation: deg} deg; translucency: {kind: thin | wrap, amount: 0..1, color: [r, g, b] | [r, g, b, a] | base, wrap: 0..1}; transmission: f32 = 0; ior: f32 = 1.5; absorption: {thickness: m, attenuation: {color: [r, g, b] | [r, g, b, a], distance: m}} m; dispersion: f32 = 0; iridescence: {weight: 0..1, ior: f32, thickness: nm} nm; diffuse_roughness: f32 = 0; retroreflection: f32 = 0; flakes: {weight: 0..1, size: m, tilt: deg, color: [r, g, b] | [r, g, b, a] | base} m; subsurface: {weight: 0..1, color: [r, g, b] | [r, g, b, a] | base, radius: [m, m, m], thin: bool} m; mirror: {strength: 0..1, blur: px, plane: named part} px; water: {waves: wind {speed, direction} | sea {wind: m/s, direction: deg, spread: deg, seed} | {speed, direction} | [{direction, length, amplitude, steepness}] ≤ 4, ripples, rain: f32, absorption, distort: px, ior: f32, foam: {threshold, speed: m/s | none}, flow: {along: curve ID | field {x, z}, speed: m/s, cycle: s} | none, wake: {item, span} | none, rings: {on: occurrence list | {list: occurrence list} (filtered by kind, tags and where, as Spawn takes it), speed: m/s, span: s, strength: 0..1} | none, shore} m; pattern: none | plaster | stone_courses | roof_tiles | wood | rock | grass | cobbles | glass_curtain | concrete | asphalt = "none"; pattern_scale: m m = 1; pattern_seed: seed | text; ink: {role: role, weight: px}; shadow: auto | cast | none = "auto"; catch: none | shadow = "none"; catch_strength: f32 = 1; unlit: bool = false; double_sided: bool = false; op: ID; maps: {base_color, metallic_roughness, emission, occlusion: sha256 | {sha256, uv, transform, wrap, filter_taps, filter}}; normal_map: sha256 | {sha256, uv, transform, wrap, filter_taps, filter}
- sky@1: top: [r, g, b] | [r, g, b, a] | role (or #rrggbb) = [0,0,0,1]; low: [r, g, b] | [r, g, b, a] | role (or #rrggbb) = [0,0,0,1]; ambient_top: [r, g, b] | [r, g, b, a] | role (or #rrggbb) = [0,0,0]; ambient_low: [r, g, b] | [r, g, b, a] | role (or #rrggbb) = [0,0,0]; fog: background | [r, g, b] | [r, g, b, a] | role (or #rrggbb) = [0,0,0,1]; fog_density: 1/m 1/m = 0; fog_curve: exp | exp2 | linear {near: m, far: m} = "exp2"; fog_height: {top: m, density: 1/m}; stars: f32 = 0; moon: {azimuth: deg, elevation: deg, radius: deg} deg; sun: light ID; exposure: EV100; environment: {from: sky | studio | sha256, intensity: f32, rotation: deg, size: px, mix: {to: sha256, by: 0..1}}; background: auto | sky | environment | video {asset: sha256, frames} = "auto"; background_intensity: f32 = 1; background_blur: f32 = 0; background_ground: {height: m, radius: m} | none m = "none"
- puff@1: radius: m m = 1; aspect: f32 = 1.6; density: f32 = 0.5; bright: f32 = 1; seed: integer = 0; light: {sun: key | none, ambient: sky | none, phase: 0..1, shade: 0..1}; near_fade: m | auto m = "auto"
- slab@1: size: [x, y, z] m; outline: [[x, y]] m; thickness: m m = 0.2; radius: m m = 0; shade: smooth | flat | by_angle {angle: deg} = "smooth"; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}; bevel: m m = 0; groove: {depth: m, width: m} m; along: {path: [[x, y, z]] | curve ID, from: 0..1, to: 0..1}; uv0: natural | box {size: m} | planar {axis: x | y | z} | cylinder {axis: x | y | z} | sphere = "natural"; uv_scale: m m = 1; scatter: {count: 1 to 10000, part?: named part}
- lathe@1: outline: [[r, y, smooth: bool] | [r, y]] m; axis: x | y | z = "y"; segments: u16 = 32; sweep: deg deg = 360; from: deg deg = 0; caps: none | flat | cut = "flat"; closed: bool = false; shade: smooth | flat | by_angle {angle: deg} = "smooth"; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}; ribs: {count: integer, depth: m, span: 0..1} m; bands: [{y0: m, y1: m, material}] m = []; thread: {pitch: m, depth: m} m; rim: [[x, y]]; uv0: natural | box {size: m} | planar {axis: x | y | z} | cylinder {axis: x | y | z} | sphere = "natural"; uv_scale: m m = 1; scatter: {count: 1 to 10000, part?: named part}
- extrude@1: outline: [[x, y]] | {text: text | {copy: key}, size: m, font?: role, weight?: u16, align?: start | center | end, lang?} | {path: ID, size: m} | {vector: ID, size: m} m; holes: [[[x, y]]] m = []; depth: m | {from: m, to: m, up: [x, y, z]} m = 0.1; twist: deg deg = 0; levels: [[z, [[x, y]]]] m; along: {curve: ID, range: [0..1, 0..1], scale: f32 | expr (over u), rings: u16}; caps: none | flat = "flat"; shade: smooth | flat | by_angle {angle: deg} = "smooth"; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}; bevel: m m = 0; uv0: natural | box {size: m} | planar {axis: x | y | z} | cylinder {axis: x | y | z} | sphere = "natural"; uv_scale: m m = 1; scatter: {count: 1 to 10000, part?: named part}
- tube@1: path: [[x, y, z]] | curve ID m; radius: m m = 0.05; segments: u16 = 16; twist: minimum | z_up = "minimum"; caps: none | flat | round = "flat"; shade: smooth | flat | by_angle {angle: deg} = "smooth"; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}; bend: m m = 0; normal: [x, y, z]; uv0: natural | box {size: m} | planar {axis: x | y | z} | cylinder {axis: x | y | z} | sphere = "natural"; uv_scale: m m = 1; scatter: {count: 1 to 10000, part?: named part}
- ball@1: radius: m m = 0.5; segments: u16 = 32; tessellation: uv | geodesic = "uv"; base: tetra | octa | icosa | dodeca = "icosa"; detail: u8 = 0; shade: smooth | flat | by_angle {angle: deg} = "smooth"; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}; uv0: natural | box {size: m} | planar {axis: x | y | z} | cylinder {axis: x | y | z} | sphere = "natural"; uv_scale: m m = 1; scatter: {count: 1 to 10000, part?: named part}
- coil@1: radius: m m = 0.2; pitch: m m = 0.05; wire: m m = 0.01; turns: f32 = 5; shade: smooth | flat | by_angle {angle: deg} = "smooth"; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}; uv0: natural | box {size: m} | planar {axis: x | y | z} | cylinder {axis: x | y | z} | sphere = "natural"; uv_scale: m m = 1; scatter: {count: 1 to 10000, part?: named part}
- plate@1: outline: [[x, y]] m; grid: [u16, u16]; size: [m, m] m; two_sided: bool = false; shade: smooth | flat | by_angle {angle: deg} = "smooth"; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}; height: m | {wave: {amplitude: m, wavelength: m, direction?: deg}} | {noise: {amplitude: m, scale: m, seed?: u64}} m; terrain: {height: m | expr | {wave} | {noise}, size: [m, m], spacing?: m, tile?: m, lod_levels?: u8 ≤ 6} m; horizon: {azimuths: 16, size: 2..257 = 257}; overlays: [{grid: <logic>.<name>, size: [cols, rows: u16], origin?: [m, m], cell?: m, roles: [role | none] ≤ 16, opacity?: 0..1}] ≤ 2; cover: [{material: ID, where?: {slope?: {min?, max?}, height?: {min?, max?}, curvature?: {min?, max?}, aspect?: {direction: deg, min?, max?}}, blend?: m, projection?: uv | triplanar | auto, modify?: [{kind: wet | dust, where?, amount: 0..1}] ≤ 2}] ≤ 4; tracks: {items: collection, width: m, depth: m, span?: s | all, darken?: 0..1} | none; uv0: natural | box {size: m} | planar {axis: x | y | z} | cylinder {axis: x | y | z} | sphere = "natural"; uv_scale: m m = 1; scatter: {count: 1 to 10000, part?: named part}; overlays[].grid: string; overlays[].size: [cols, rows: u16]; overlays[].origin: [m, m] (the plate's corner by default); overlays[].cell: number; overlays[].roles: [role | none] ≤ 16; overlays[].opacity: number = 1
- display@1: size: [m, m] m; bezel: m m = 0.01; screen: inset ID; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}; uv0: natural | box {size: m} | planar {axis: x | y | z} | cylinder {axis: x | y | z} | sphere = "natural"; uv_scale: m m = 1; scatter: {count: 1 to 10000, part?: named part}
- hull@1: points: [[x, y, z]] (at most 4,096 points, refused by the builder) m; of: ID | <ID>#<part>; shade: smooth | flat | by_angle {angle: deg} = "smooth"; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}; uv0: natural | box {size: m} | planar {axis: x | y | z} | cylinder {axis: x | y | z} | sphere = "natural"; uv_scale: m m = 1; scatter: {count: 1 to 10000, part?: named part}
- surface@1: fn: {x: text, y: text, z: text}; u: [f64, f64]; v: [f64, f64]; zero: text; box: [[m, m], [m, m], [m, m]] m; max_cells: u32 = 65536; vars: {name → f64 | text}; tolerance: m m = 0.002; max: [u16, u16] = [256,256]; closed: auto | bool | {u: auto | bool, v: auto | bool} = "auto"; two_sided: bool = true; color: {by: text, ramp: [role] ≤ 8, domain: [f64, f64]}; checker: {roles: [role] ≤ 4, cells: [u16, u16]}; grid_lines: {u: f64 | none, v: f64 | none, stroke: {role: role, width: px, dash: [px, px], line: text}}; shade: smooth | flat | by_angle {angle: deg} = "smooth"; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}; uv0: natural | box {size: m} | planar {axis: x | y | z} | cylinder {axis: x | y | z} | sphere = "natural"; uv_scale: m m = 1; scatter: {count: 1 to 10000, part?: named part}
- tree@1: seed: u32 = 0; levels: u8 = 4; length: m m = 4; radius: m m = 0.15; exponent: f32 = 2; split: u8 = 3; angle: deg deg = 40; roll: deg deg = 137.5; gravity: f32 = 0; leaves: {per_twig: u8, size: m}; segments: u16 = 8; rings: u16 = 8; shade: smooth | flat | by_angle {angle: deg} = "smooth"; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}; uv0: natural | box {size: m} | planar {axis: x | y | z} | cylinder {axis: x | y | z} | sphere = "natural"; uv_scale: m m = 1; scatter: {count: 1 to 10000, part?: named part}
- curve@1: points: [[x, y, z]] m; ids: [u32]; fn: {x: text, y: text, z: text, over: [f64, f64], vars: {name → f64 | text}, tolerance: m}; mode: linear | bezier | catmull_rom | auto | bspline = "auto"; handles: {in: [[x, y, z]], out: [[x, y, z]]} m; alpha: f32 = 0.5; closed: bool = false; roll: deg | [deg] deg = 0; frames: rmf | up = "rmf"; up: [x, y, z] = [0,1,0]; samples: u16 = 16
- mesh.asset@1: sha256: sha256 | {gen: <pack>.<provider>, params}; node: index | name | {scene: index} = 0; shade: smooth | flat | by_angle {angle: deg} = "smooth"; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}
- mesh.sequence@1: frames: [sha256]; frame_rate: f32 = 24; start: s | text = 0; interpolate: none | linear = "none"; shade: smooth | flat | by_angle {angle: deg} = "smooth"; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}
- cutaway@1: planes: [{normal: [x, y, z], offset: m}] ≤ 4 m = []; mode: union | intersect = "union"; applies_to: collection | [collection] | all = "all"; cap: none | role | {role: role} = "none"; class: view | document = "view"; shadows: cut | whole = "cut"; cap_light: auto | lit | flat = "auto"
- instance@1: of: [ID] ≤ 64; proto: [u16] | {array: <logic>.<name>, as, part, range}; ids: [u32]; pos: [[x, y, z]] | {array: <logic>.<name>, as, part, range} m; rot: [[x, y, z, w]] | {array: <logic>.<name>, as, part, range}; yaw: [deg] | {array: <logic>.<name>, as, part, range} deg; scale: f32 | [f32 | [x, y, z]] | {array: <logic>.<name>, as, part, range} = 1; attrs: {name → [f32 | [f32]] | {array: <logic>.<name>, as, part, range}}; hidden: [u32] | {array: <logic>.<name>, as, part, range}; from: {distribute: {on, mode, spacing, min_distance, margin, density, prune, avoid, project, scale, yaw, tilt, max, seed}}; live: {array: <logic>.<name>, as, part, range}; gen: {array: <logic>.<name>, as, part, range}; seen: {array: <logic>.<name>, as, part, range}; parts: {node → {array: <logic>.<name>, as, part, range} | {yaw, pitch, rot}} ≤ 8; cycle: {phase?: hashed | [f32] | {array: <logic>.<name>, as, part, range}, rate?: [min, max] | [f32] | {array: <logic>.<name>, as, part, range}} = {"phase":"hashed","rate":[1,1]}; pos.array: string; pos.as: string; pos.part: string; pos.range: [min, max] (a row outside it hides); rot.array: string; rot.as: string; rot.part: string; rot.range: [min, max] (a row outside it hides); yaw.array: string; yaw.as: string; yaw.part: string; yaw.range: [min, max] (a row outside it hides); scale.array: string; scale.as: string; scale.part: string; scale.range: [min, max] (a row outside it hides); proto.array: string; proto.as: string; proto.part: string; proto.range: [min, max] (a row outside it hides); attrs.<name>.array: string; attrs.<name>.as: string; attrs.<name>.part: string; attrs.<name>.range: [min, max] (a row outside it hides); hidden.array: string; live.array: string; gen.array: string
- effect@1: kind: flare | dof | wave_field | plume | arc | airflow = "flare"; anchor: ID; axis: [x, y, z] = [0,1,0]; seed: item | u64 = "item"; resolution: full | half | quarter = "half"; wave_field: {amplitude?: 0 to 64, wavelength?: 0.001 to 1000 m, speed?: -1000 to 1000 m/s, radius?: 0.001 to 10000 m, role?: role}; plume: {radius?: 0.001 to 100 m, reach?: 0 to 1000 m, heat?: 0 to 64, shock_cells?: 0 to 4, turbulence?: 0 to 100 m, seed?: 0 to 4294967295, haze?: {strength?: 0 to 32 px, scale?: 0.001 to 100 m}}; arc: {to: ID, intensity?: 0 to 64, width?: 0.25 to 64 px, jitter?: 0 to 256 px, rate?: 0 to 120 Hz, waves?: 1 to 64, role?: role}; airflow: {paths: [curve ID] ≤ 8 (at least 1), around?: {axis?: [x, y, z], copies?: 1 to 16, span?: [-360 to 360 deg, -360 to 360 deg]}, count?: 1 to 65536, speed?: 0.001 to 1000 m/s, length?: 0.001 to 1000 m, fade?: {in?: 0 to 60 s, out?: 0 to 60 s}}; dof: {focus: ID | m, coc?: physical, max_coc?: px, taps?: 64 | 96 | 128, rotate?: pixel_hash, far_over_near?: refuse, projection?: perspective | orthographic, ortho_coc?: f32, band?: {center: ID | px, width: px, feather?: px, angle?: deg, amount: px}}; flare: {from: lights | {emissive: EV100}, ghosts: u8 ≤ 8, streak: {count: 0 | 2 | 4 | 6, length: ratio, anamorphic: bool}, halo: ratio, starburst: {blades: u8}, intensity: f32, tint: role}
- inset@1: face: named part (ID#part or ID#anchor); size: [m, m] m; px_per_unit: px | {proxy: auto}; recess: {depth: m, bezel?: m} m; content: {ID → {kind: text, order?: text, params?}}; view: {camera?: ID | none, include?: collection | [collection], exclude?: collection | [collection], map?: face | eye, through?: ID}; overflow: mask; project: {onto?: ID | [ID], from?: down | axis | ID, depth?: m | auto, fade?: {edge?: m, angle?: deg}, shading?: lit | unlit | auto, opacity?: f32}
- volume@1: kind: fog | cloud | smoke | data = "fog"; shape: box | ellipsoid | world = "box"; size: [x, y, z] m = [1,1,1]; density: 1/m 1/m = 0.1; albedo: [r, g, b] = [1,1,1]; emission: [r, g, b] = [0,0,0]; edge: m m = 0.5; noise: {scale?: m, amount?: 0 to 1, drift?: m/s, seed?: u32} | none; bottom: m m = 1500; top: m m = 1800; coverage: f32 = 0.5; steps: u8; grid: sha256; dims: [u16, u16, u16]; dtype: `u8` | `u16` | `f32`; window: [f32, f32]; ramp: [{at, role, opacity}]; slice_planes: [{normal: [x, y, z], offset: m}]; mode: composite | max = "composite"; fallback: ID | none = "none"
- mark.bar@1: anchor: ID; fill: {array: <logic>.<name>, as, part, range}; offset: f64 px = 12; hide_at: f64 = 0.99; role: role = "health"
- mesh.logic@1: logic: ID; chunks: u16; max_vertices: u32; max_indices: u32; positions: name; normals: name; uv0: name; colors: name; indices: name; counts: name; skin: {logic: ID, positions: name, item?: ID, material?: ID, lattice?: {plate: [u16, u16]} | {tube: m} | {ball: u16}}
- mesh.ribbon@1: from: ID (or ID#anchor); to: ID (or ID#anchor); via: curve ID | auto = "auto"; value: number; scale: number m; profile: flat | round = "flat"; dash: {length: m, speed: m/s} | none = "none"
- fixture.world@1: step_hz: Hz; span: s | time; gravity: number (m/s²); floor: m; restitution: f32; bodies: {ID → {radius: m, pos: [x, y, z], vel: [x, y, z], density: f32}}; buoyancy: {level: m, density: f32}; inputs: [{step: u32, kind: poke, target: ID, data: {push: [x, y, z]}}]; paint: {fill: {role: role, fill: text, noise}, stroke: {role: role, width: px, line: text}}
- sheet@1: view: [w: u32, h: u32]; card: [w: u32, h: u32]; cells: [{id: ID, size: [w: u32, h: u32], label?: string, look?: name, highlights?: [[x: u32, y: u32, w: u32, h: u32]]}] = []; columns: u32; gap: u32 = 8
- vector@1: src: sha256; size: [w: u, h: u]; colors: {SVG color → role}; lines: {SVG stroke color | class → name (look line)}; hotspot: [x: u, y: u]; alt: string; numbers: {text → path}; quote: {source: sha256 (or ev:sha256), path, lines: [a, b]}; write_on: {progress: 0..1, order: term}; parts: [name (class)]
- text@1: text.copy: string; text.args: [path | {path, widest: string} | {copy: text (<table>[<array path>])}] ≤ 4; data.copy.<locale>.<table>.<key>: string | {zero, one, two, few, many, other: string} (key an i32; other required in a plural entry); data.copy.<locale>.<table>.missing: string = ""
- marks@1: columns.<name>.array: string; columns.<name>.as: string; columns.<name>.part: string; columns.<name>.range: [min, max] (a row outside it hides); alive.array: string; grid.shape: string = "square"; grid.hex.orient: string = "pointy"; grid.hex.offset: string = "odd"; recipe.rules: string; recipe.precedence: [<terrain>] (edges_6: an edge takes the neighbour's terrain where it comes first); columns.<name>.copy: string; columns.<name>.key: string; columns.<name>.args: [column] ≤ 4
- group@1: flip.keys: [{t: time, show: child ID | none}]; flip.from: string; flip.array: string; flip.map: {value → child ID} (an unmapped value shows none)
- rect@1, path@1, image@1, axis@1, scale@1, mask@1, star@1, frame@1, matte@1, axes3d@1, vector_field@1, grid_image@1, sources@1, overlay.frame@1

### check.kind.doc@1

- document.validate, document.budget, document.frame_time, document.layout, document.determinism, document.changes, geometry.audit, geometry.shape, geometry.attributes, film.audit, film.flicker, film.layout, honest_numbers, kind_rules, shot_length, camera_grammar, ends, text_led, look_lock, recipes, numbers_in_script, caption_band, motion_share, accents, not_example, silences, sound_coverage, sound_bridges, mix.balance, sound_lock

### column.source@1

- data.data@1, data.const@1, data.table@1, logic.array@1, media.spectrum@1, physics.occurrences@1, physics.reading@1

### constraint@1

- follow_stream, beside, edge, onto, align, fit, child_of, follow_path, look_at, copy, limit, reach2, follow_tip, distance, spring_chain, rest_on, glued

### control@1

- actions: toggle: string = "none"
- slider, toggle, choice, stages, transport, drag_along, turn, press, hover, point, text, scroll, device

### data.layout@1

- fn.table@1, nav.graph@1, nav.graph@2, pages@1, table.layout@1, streams@1

### device.class@1

- pen@1, touches@1, motion@1, midi@1

### ease@1

- in_sine, out_sine, in_out_sine, in_quad, out_quad, in_out_quad, in_cubic, out_cubic, in_out_cubic, in_quart, out_quart, in_out_quart, in_quint, out_quint, in_out_quint, in_expo, out_expo, in_out_expo, in_circ, out_circ, in_out_circ, in_back, out_back, in_out_back, in_elastic, out_elastic, in_out_elastic, in_bounce, out_bounce, in_out_bounce, smoothstep, smootherstep, sigmoid, rush_in, rush_out, double_sigmoid, running_start, exp_decay

### export.target@1

- lottie, pptx, video, png, dieline

### gpu.function@1

- core.light@1, core.ambient@1, core.bump@1

### gpu.output@1

- pass.color, pass.coverage, material.base_color, material.emission, material.alpha, material.metallic, material.roughness, material.shadow_filter, material.anisotropy, material.coat, material.coat_normal, material.coat_roughness, material.diffuse_roughness, material.iridescence_thickness, material.normal, material.occlusion, material.sheen, material.sheen_color, material.sheen_roughness, material.specular_color, material.specular_level, material.subsurface, material.translucency, material.transmission, material.light, material.ambient, material.vertex_offset

### gpu.step@1

- abs@1, acos@1, add@1, adjust@1, all@1, and@1, any@1, asin@1, atan2@1, atan@1, atomic_add@1, atomic_and@1, atomic_max@1, atomic_min@1, atomic_or@1, atomic_xor@1, backdrop@1, bitcast@1, blend@1, brick_3d@1, camera@1, ceil@1, cells@1, clamp@1, color_ramp@1, compose@1, const@1, convert@1, cos@1, count_ones@1, cross@1, ddx@1, ddy@1, discard_if@1, distance@1, div@1, dot@1, element@1, eq@1, exp2@1, exp@1, fbm@1, fbm_3d@1, first_leading_bit@1, first_trailing_bit@1, floor@1, fract@1, from_hsl@1, fwidth@1, ge@1, gt@1, hash@1, homography@1, index@1, inverse_sqrt@1, le@1, length@1, load@1, log2@1, log@1, lt@1, luminance@1, max@1, min@1, mix@1, mod@1, mul@1, ne@1, neg@1, noise3@1, noise@1, normal@1, normalize@1, not@1, or@1, pixel@1, position@1, pow@1, rand@1, read@1, rem@1, repeat@1, ridge_3d@1, role@1, round@1, sample@1, sample_grad@1, screen_size@1, screen_uv@1, seed@1, select@1, shl@1, shr@1, sign@1, sin@1, size@1, smoothstep@1, spline@1, split@1, sqrt@1, sub@1, surface.curvature@1, surface.pointiness@1, t@1, tan@1, tangent@1, to_hsl@1, transpose@1, triplanar_sample@1, trunc@1, uv0@1, voronoi_3d@1, wave_3d@1, write@1, xor@1, compact@1, iterate@1, load3d@1, sample3d@1, scan@1, sort_by_key@1, store@1, with@1

### graph.layout@1

- layered, tree, treemap, grid, pinned

### logic.service@1

- physics.cast@1

### mark@1

- mark.box@1, mark.cylinder@1, mark.line@1, mark.point@1, mark.sphere@1, mark.text@1

### modifier@1

- mod.array@1, mod.mirror@1, mod.subdivide@1, mod.axes@1

### outline.source@1

- path, text, vector

### profile.caption@1

- netflix-en-adult, netflix-zh-hans, netflix-ja, netflix-ko

### profile.loudness@1

- r128, streaming, podcast, none
