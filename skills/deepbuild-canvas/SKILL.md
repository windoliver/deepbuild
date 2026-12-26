---
name: deepbuild-canvas
description: Teaches writing DeepBuild canvas documents (figures, films, boards and pieces) as JSON, and where to read the craft rules their checks hold them to. Use it to draw in DeepBuild. Generated from DeepBuild 0.0.0's kinds' schemas, module set 50a0c918e6f711d964504e146b7fd60f26dd272642e475cff4c31c38ba38f4ec; never edit by hand.
version: 0.0.0
---

# Drawing in DeepBuild

You draw in DeepBuild by writing a document: JSON data that names kinds and their fields, never code that runs per frame. Every frame is a function of the time and the controls, so seeking equals playing. A figure explains and never proves: only check results are evidence, never a picture. Write only the kinds this skill lists. When none does what you need, say what is missing instead of approximating it.

## The working order

1. Start from a piece recipe or a gallery example. With MCP, call deep_kinds with `{"op":"gallery"}`. Choose an example by its title and read the relevant guide with `{"op":"read","guide":"<name>"}`. To start an editable copy, call deep_show with doc null and document set to the JSON text `{"example":"<hash>"}`. Use the returned doc and rev for patches. For local files, the figure below is one example. Run `deep kinds --dump <folder>` for the whole listing.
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

Every key the core reads: format, id, profile, title, description, seed, transport, size, safe, aspect, look, camera, locale, light_policy, budget, requires, packs, data, assets, items, collections, assemblies, channels, drivers, constraints, clips, placements, time_remaps, transitions, shots, markers, controls, inputs, bound_values, status_bindings, variants, card, audit, script, record, source, worlds, brief, checks, strips, emitters, buses, processors, spawns, ducking, bakes, tempo_map, sounds, foley_materials, tour, rewind, local, ports, sources, viewer_tools, shapes, depicts, disclosure. Leave out layers and each item's layer: the hub stamps them from your connection.

An item is {"id": "<its key in items>", "kind": "name@major", "name": "a readable name", "order": "a0", "params": {…}, "at": {"pos": [x, y, z]}}. id, kind, name and order are required; order is a sort key, "a0", "a1" and so on, unique in the document. parent names an item or an assembly. Its keys: id, kind, parent, name, role, params, at, adjust, visible, pickable, order, broken_out, modifiers, materials, material, constraints, cast_shadow, receive_shadow, lod, tone, halo, relations, hidden_view, held, anchors, certainty, drivers. Its role is one of part, control, label, data, decoration.

Profiles: figure, film, scene, world, view, board, sheet, chart, cells. In 3D, units are metres with +Y up and at.pos is the item's centre; in 2D, px with y down. Times are strings such as "1.5s". A paint is {"fill": {"role": "accent"}}, a look role and never a raw color: accent, ink, muted, raised.

## Stills, formulas, simulations and web pages

- A still comes in as SVG through a vector@1 item: the file goes in by its sha256 hash (src), and every SVG color maps to a look role in colors. The import runs no script and loads nothing from the network. A <text> element is refused (convert it to outlines), and filters and embedded rasters come back as issues naming the element.
- A formula comes from the typeset job (deep_job): LaTeX or Typst in, an SVG with one id per term out, which a vector@1 item imports. Never set a formula as text.
- An offline simulation comes in as an agent bake: per-frame rows or meshes you computed yourself, played by time. Its values count as your word, never as a reading. Reach for a bake before logic.
- A web page opens in your browser, never in the canvas.

## Explainer effects

An effect@1 item draws an explainer effect at its anchor: {"kind": "effect@1", "params": {"kind": "<effect kind>", "anchor": "<item ID>", "axis": [x, y, z], "<effect kind>": {…its own params}}}. Each kind's params sit under its own name: flare, dof, wave_field, plume, arc, airflow. A driver can set one of them from a control, such as "items/plume/params/plume/reach". An effect never feeds a check.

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

## Kinds (module set 50a0c918e6f711d964504e146b7fd60f26dd272642e475cff4c31c38ba38f4ec)

Each kind as name@major and its line, grouped by the module that draws it. `deep_kinds` gives a kind's fields, each with its type, unit, range and default: op field, path <name@major>.

deep_kinds with op list also gives every other registry's entries, such as the eases, controls and constraints, and the kinds test fixtures register, which no document writes: test.slab@3, test.rect@1, test.dot@1, test.defaults@1.

### core

- camera@1: the camera a 3D view looks through
- circle@1: a dot or a ring about its center
- series@1: rows in typed columns over time, drawn as a line or candles, decimated per pixel column
- score.music@1: original music written as data: instruments and timed notes, looped or split into stems
- anim.layer@1: one animation layer on a rig, stacked by order over the layers below it, masked, muted or soloed

### building

- arch.wall@1: a wall between two points, with thickness and height, cut by its openings
- arch.opening@1: a door or window cut into a wall, centred at a distance along it, with sill and swing
- arch.slab@1: a floor or deck from an outline, with holes such as a stair's well
- arch.roof@1: a roof of a named type such as gable, hip or shed, with pitch and overhang
- arch.stair@1: a stair of a given rise and width, straight or turning, with rails
- arch.zone@1: a named room or area on a floor, from an outline with holes
- arch.level@1: a storey of a building: its elevation and height
- arch.guard_rail@1: a rail around a slab's edge, skipping the sides that meet walls
- arch.bay_frame@1: a timber frame of columns and beams on a grid of bays, with purlins
- arch.bracket@1: a stepped bracket set on a column head or between two columns of a bay frame
- plan.sheet@1: a plan drawing kept as an image asset (a PNG, or a PDF page rendered at a set dpi), its scale calibrated from a printed dimension or a scale bar, with its origin and level

### cells

- cells@1: a grid of character cells, like a terminal: glyphs, palette, cursor and an optional recording

### effects

- gpu.material@1: A GPU operator as data whose outputs feed the core's own shading of the part it draws: steps from the closed list, checked, costed and classed before it runs.
- gpu.pass@1: A GPU operator as data whose color blends into the frame at its place in the chain: steps from the closed list, checked, costed and classed before it runs.
- gpu.compute@1: A GPU operator as data whose outputs feed later operators or an instancer in the same frame: steps from the closed list, checked, costed and classed before it runs.
- op.group@1: Steps a material's operators call by name, through typed inputs and outputs: flattened into each caller, up to 4 deep, before it is checked, costed and drawn.
- paint.layer@1: A texture over named faces that folds the stamps a piece's logic emits, newest past its edge on top, and folds them again on a seek.

### geo

- projection@1: where longitude and latitude land: one projection a map's marks, lines and regions read

### graph

- graph@1: nodes and edges laid out in ranks, with positions kept in layout memory between edits

### input

- ui.scroll@1: a scrolled list of rows that draws and hit-tests only the rows its viewport shows, following focus
- ui.tree@1: rows in a hierarchy that open and close, walked by keys that wrap past either end
- ui.tabs@1: panes behind headers, one shown at a time; the others never draw or take input

### logic

- shell@1: a game's screens and levels, each a document, joined into one game with focus, pause, an unlock order and carried state
- logic@1: a sandboxed WebAssembly program that keeps a piece's rules and state, stepped at a fixed rate
- world.cells@1: streams a large world in cells around a logic item's anchor, loading and unloading by radius

### look

- look.finish@1: swatches of the look's roles after its finish: tone map, exposure, grade, deband, ao and bloom

### media

- media.strip@1: a media clip placed on a track: its source span, start, rate, gain and fades
- cut.words@1: a recording cut by its words: the words to keep, expanded at check into crossfaded strips

### motion

- arrange@1: places items by relations such as on, inside, next to and facing, solved at check
- cues@1: a script of plays and waits in order, each cue moving its targets, timed without key times

### net

- net@1: a match for two to eight players over a relay, stepped in lockstep with rollback
- net.server@1: the headless host of a net@1 match: it lets in players with its token, runs the step loop and serves each its snapshots

### popup

- spread@1: two facing pages of a pop-up book, opened to an angle about the spine
- card@1: a die-cut paper piece of a pop-up: its outline, folds, glue tabs and art

### record

- salience@1: ranks items by record facts such as needs you or failing, shows the top few and folds the rest into a count
- record.timeline@1: a timeline from the document's record: one marker per event its subject and read kinds pick, fit to fit_to in order, each carrying its event, and a target stepped from `from` to `to` through them

### scene3d

- mark.box@1: a solid box in 3D, sized in meters, painted and lit
- mark.cylinder@1: a solid cylinder in 3D standing on its axis, painted and lit
- mark.sphere@1: a solid sphere in 3D sized in meters, painted and lit
- mark.line@1: a polyline in 3D through points or a mesh's edges, with width, dashes, ends and a trail
- mark.point@1: dots in 3D at given positions, or a point cloud from a depth video's frame
- mark.text@1: text placed in 3D, facing the camera or fixed in the scene, sized in px or m
- mark.image@1: a picture on one quad in 3D by asset hash, facing the camera or fixed
- light.sun@1: the key light: shines along its local -Z, shades the solids and casts cascaded shadows
- light.point@1: a light that shines every way from a point, fading over its range
- light.spot@1: a cone of light from a point, fading over its range
- light.area@1: light given off by a lit surface, for soft light and glowing screens
- light.probe@1: captures bounced light and reflections in a part of the scene for the surfaces in it
- material@1: a surface's look in 3D: color, metal, roughness, texture maps, water, mirror or subsurface
- material.slabs@1: a surface built from up to 4 layers, such as varnish over wood or a clear coat over flakes, each tinting and dimming what lies under it
- sky@1: the sky behind a 3D scene: atmosphere, sun, stars, fog and environment light
- puff@1: a soft cloud sprite lit by the sun, drawn as a depth-sorted soft particle
- slab@1: a slab from an outline or a size, with thickness, rounded corners, bevel and groove
- lathe@1: a solid of revolution: an outline turned about an axis, with ribs, bands and thread
- extrude@1: an outline pushed into depth, with holes, bevel and twist, or swept along a path
- tube@1: a round tube along a path or curve, with a radius, twist and caps
- ball@1: a tessellated sphere of a given radius and segment count
- coil@1: a helical spring of wire: its radius, pitch, wire thickness and turns
- plate@1: a flat or height-mapped surface from an outline or grid, such as terrain and its covers
- display@1: a screen in a bezel that shows an inset view, sized in meters
- hull@1: the convex hull of a set of points or of another item's parts
- surface@1: a surface from formulas in u and v, or an implicit one, with grid lines and colors
- tree@1: a branching tree grown from a seed: levels, length, radius, split angle and gravity
- road@1: paves curves as roads with kerbs, pavements, crossings and junctions, banked in bends, with a walk graph
- curve@1: a smooth path through points in 3D that tubes, sweeps, cameras and objects follow
- mesh.asset@1: a mesh from a glTF asset by hash and node, shared by every item naming it
- mesh.sequence@1: a baked sequence of meshes played over time, such as cloth or a splash
- cutaway@1: cuts the scene away past up to four planes to show what is inside
- instance@1: many copies of an item, placed by columns, a scatter or a logic item's rows
- effect@1: a GPU effect anchored in the scene: flare, depth of field, plumes, arcs or airflow
- inset@1: 2D content set into a part's face or cast onto the surfaces it names, or a view of the same document from another camera
- volume@1: fog that takes the light, a cloud layer, baked smoke or a data grid, drawn as a volume
- mark.bar@1: a bar over each unit of a logic-fed instancer, filled from a logic column, hidden when full unless the unit is selected
- mesh.logic@1: a mesh a logic item writes during play, chunk by chunk, into fixed-size arrays
- mesh.ribbon@1: a ribbon between two anchors along an arc or a curve, value × scale m wide, flat or round, its dashes marching from `from` to `to`
- fixture.world@1: a stand-in for the physics module's baked world: balls under gravity on a floor, drawn body by body
- overlay.frame@1: a 2D frame and its children placed over a 3D view at an item's projection

### sheet

- sheet@1: a contact sheet: cells side by side, each a render at exact device pixels, with highlights

### vector

- vector@1: an SVG drawing by asset hash, its colors mapped to roles, or a formula typeset live

### marks2d

- rect@1: a filled box
- path@1: a path from SVG path data
- text@1: shaped text in a box
- image@1: a picture or a video's frames by asset hash, fitted in a box
- mask@1: clips its children to a shape, or to its own paint's alpha or luminance
- group@1: children composed under one transform, opacity and blend mode
- star@1: a star or a regular polygon about a center, its points rounded or sharp
- frame@1: a box with a background, border and padding that lays out and clips its children
- matte@1: clips its children by another item's rendered alpha or luma, frame by frame
- nine_patch@1: a picture cut in nine by four margins: its corners at their own size, its edges and centre stretched or tiled over a box

### data

- marks@1: one mark per row of its columns: points, bars, areas, symbols or text
- axis@1: a chart axis for a scale: its ticks, labels and title
- scale@1: maps a column's values to positions, sizes or colors
- axes3d@1: 3D axes with ticks and labels that surfaces, curves and fields plot in
- vector_field@1: a field from formulas, drawn as arrows or as the stream lines that follow it
- grid_image@1: a logic grid's cells drawn as one picture, each value colored by its role
- sources@1: the public data a piece reads: each file's publisher, release, license and URL
