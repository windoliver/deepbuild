//! An item's bake (Particles `particles@1`): its params read and every table built at check from
//! the document and its evaluated scene: the turbulence paths, the landing map of a collection's
//! static items, and the bursts from stated times, a baked occurrence list or another item's
//! particles. A host keeps a bake by [`key`] and evaluates or packs it at any t.

use std::collections::{BTreeMap, BTreeSet};

use deep_canvas::document::{elements_in, entries_in, variants::class_of};
use deep_canvas::schedule::Hasher;
use deep_canvas_scene3d::scene::{revision_key, Scene, Solid};
use deep_canvas_scene3d::{contributed, shore};
use serde_json::{json, Value};

use super::bursts::{self, Event, Table};
use super::eval::{self, Baked};
use super::heightmap::{self, Map, MAX_SIDE};
use super::landmaps::{Face, Facing, Grid, Maps, Sheet};
use super::spec::{self, Axis, Land, Refusal, Shape, Spec};
use super::surface::{self, is_camera, item_of, named, Named, MOVERS};
use super::{rule, turbulence, Planted, V3};

/// What a bake reads.
pub struct Inputs<'a> {
    /// The document, with its baked occurrence lists inlined under `occurrences`.
    pub doc: &'a Value,
    /// The scene evaluated at any time: the landing map reads only static items.
    pub scene: &'a Scene,
    pub id: &'a str,
    pub params: &'a Value,
    pub seed: u32,
    /// The emitter's origin in world metres.
    pub origin: V3,
    /// The curve its shape or motion runs along, resampled, and its length.
    pub curve: (Vec<V3>, f64),
    /// The item it bursts at the particles of, by ID, baked.
    pub parent: Option<(&'a str, &'a Baked)>,
    pub planted: Planted,
}

/// The item baked, or the first refusal, naming the item and the field.
pub fn bake(i: &Inputs<'_>) -> Result<Baked, Refusal> {
    bake_with(i, None)
}

pub fn bake_with(i: &Inputs<'_>, anchors: Option<eval::Anchors>) -> Result<Baked, Refusal> {
    let spec = spec::read(i.doc, i.id, i.params)?;
    let mut b = Baked::new(i.id, spec.clone(), i.seed, i.origin);
    b.anchors = anchors;
    b.curve = i.curve.0.clone();
    b.curve_len = i.curve.1;
    b.planted = i.planted;
    b.turbulence = spec
        .turbulence
        .map(|t| turbulence::kept(&t, i.seed, i.planted.zero_table));
    if let Some(land) = &spec.land {
        if land.one_map_looking_down() {
            b.map = Some(land_map(i, land)?);
        } else {
            b.maps = Some(land_maps(i, land)?);
        }
    }
    if let Ok(Some(m)) = super::draws::read(i.id, i.params).map(|d| d.mesh) {
        if m.stretch.is_some() {
            b.lengths = super::draws::lengths(i.doc, i.id, &m.of)?;
        }
    }
    b.births = super::births::Births::of(i.doc, i.id);
    let on = &i.params["emit"]["on"];
    let mut events = bursts::stated(&spec, |t| b.emitter_at(t));
    let mut bursting = !spec.bursts.is_empty();
    if on.is_object() {
        bursting = true;
        if on.get("list").is_some() {
            events.extend(bursts::from_list(i.id, on, i.doc)?);
        } else if let Some(parent) = on["particles"].as_str() {
            let p = i
                .parent
                .filter(|(pid, _)| *pid == parent)
                .map(|(_, b)| b)
                .ok_or_else(|| {
                    Refusal::new(
                        "ref_unresolved",
                        format!("items/{}/params/emit/on/particles", i.id),
                        format!(
                            "{}: emit.on.particles names {parent}, no particles item before it",
                            i.id
                        ),
                    )
                })?;
            events.extend(at_parent(i.id, on, p)?);
        }
    }
    if bursting {
        let table = Table::of(events);
        if let Some(r) = bursts::over_count(i.id, table.peak(spec.life[1]), spec.count) {
            return Err(r);
        }
        b.bursts = Some(table);
    }
    if let Shape::Surface(of) = &spec.shape {
        let step = i
            .doc
            .get("transport")
            .and_then(deep_canvas::document::frame_rate_of)
            .map_or(1.0 / 60.0, |(p, q)| f64::from(q) / f64::from(p));
        let span = i
            .doc
            .pointer("/transport/span")
            .and_then(Value::as_str)
            .and_then(|t| spec::seconds(i.doc, t).ok())
            .unwrap_or(spec.span.min(1e4));
        let mut at: Vec<f64> = Vec::new();
        for r in b.bursts.iter().flat_map(|t| &t.rows) {
            at.extend([r.t - 0.5 * step, r.t, r.t + 0.5 * step]);
        }
        let born = match b.bursts {
            Some(_) => at.iter().copied().fold(0.0, f64::max),
            None => spec.span + 0.5 * step,
        };
        let until = match spec.follow {
            true => born + spec.life[1],
            false if b.bursts.is_some() => 0.0,
            false => born,
        };
        let times = surface::Times {
            at,
            span,
            until,
            step,
        };
        let sf = surface::bake(
            i.doc,
            i.id,
            of,
            &times,
            i.planted.bind_pose,
            i.planted.bounds_bind_pose,
        )?;
        b.surface = Some(std::sync::Arc::new(sf));
    }
    Ok(b)
}

pub(super) fn members_of<'a>(doc: &'a Value, on: &str) -> Option<Vec<&'a str>> {
    doc["collections"][on]["members"]
        .as_array()
        .map(|m| m.iter().filter_map(Value::as_str).collect())
}

fn solids_of<'s>(scene: &'s Scene, members: &[&str]) -> Vec<&'s Solid> {
    let drawn = scene.layers.iter().flat_map(|l| &l.solids);
    drawn.filter(|s| members.contains(&s.id.as_str())).collect()
}

fn receivers<'a>(i: &'a Inputs<'_>, land: &Land, path: &str) -> Result<Vec<&'a Solid>, Refusal> {
    let members = members_of(i.doc, &land.on).ok_or_else(|| {
        Refusal::new(
            "ref_unresolved",
            path,
            format!(
                "{}: land.on names {}, which is no collection",
                i.id, land.on
            ),
        )
    })?;
    match surface::moving_member(i.doc, &members) {
        Some(m) => Err(moving(i.id, m)),
        None => Ok(solids_of(i.scene, &members)),
    }
}

fn other_lands_bytes(i: &Inputs<'_>) -> u64 {
    let lands = rule::items(i.doc)
        .into_iter()
        .filter(|(id, _)| id.as_str() != i.id)
        .filter_map(|(id, item)| spec::read(i.doc, id, &item["params"]).ok()?.land);
    lands
        .map(|land| {
            let members = members_of(i.doc, &land.on).unwrap_or_default();
            let faces: Vec<Face> = solids_of(i.scene, &members)
                .into_iter()
                .flat_map(shore::faces)
                .collect();
            let grids = land.maps.iter().filter(|_| !faces.is_empty());
            let cells: u64 = grids
                .map(|axis| Grid::over(&faces, *axis, land.cell).cells() as u64)
                .sum();
            cells * u64::from(land.layers) * rule::MAP_BYTES_PER_CELL
        })
        .sum()
}

/// The landing map of `land.on`'s members as the scene draws them, refusing a member that moves.
fn land_map(i: &Inputs<'_>, land: &Land) -> Result<Map, Refusal> {
    let path = format!("items/{}/params/land/on", i.id);
    let triangles: Vec<[V3; 3]> = receivers(i, land, &path)?
        .into_iter()
        .flat_map(shore::triangles)
        .collect();
    let mut map = heightmap::bake(&triangles, land.cell, &path, i.id)?;
    if i.planted.floor_plane {
        // The planted landing: against the floor's plane alone.
        let floor = map.bottom;
        map.heights.iter_mut().for_each(|h| *h = h.map(|_| floor));
        map.top = floor;
    }
    Ok(map)
}

fn land_maps(i: &Inputs<'_>, land: &Land) -> Result<Maps, Refusal> {
    let path = format!("items/{}/params/land/on", i.id);
    let faces: Vec<Face> = receivers(i, land, &path)?
        .into_iter()
        .flat_map(shore::faces)
        .collect();
    if faces.is_empty() {
        return Err(Refusal::new(
            "ref_unresolved",
            &path,
            format!("{}: land.on holds no mesh to land on", i.id),
        ));
    }
    let layers = if i.planted.land_one_layer {
        1
    } else {
        usize::from(land.layers)
    };
    let facing = |axis: Axis| match (i.planted.land_any_facing, axis) {
        (true, _) => Facing::Any,
        (false, Axis::Up) if i.planted.land_up_along_axis => Facing::Along,
        _ => Facing::Against,
    };
    let grids: Vec<Grid> = land
        .maps
        .iter()
        .map(|axis| Grid::over(&faces, *axis, land.cell))
        .collect();
    if let Some(g) = grids.iter().find(|g| g.nu > MAX_SIDE || g.nv > MAX_SIDE) {
        return Err(Refusal::new(
            "out_of_range",
            &path,
            format!(
                "{}: land needs {} × {} = {} cells at {} m for its {} map, past {MAX_SIDE} × {MAX_SIDE}",
                i.id,
                g.nu,
                g.nv,
                g.cells(),
                land.cell,
                g.axis.name()
            ),
        )
        .with(json!({"cells": g.cells(), "map": g.axis.name()})));
    }
    let cells: u64 = grids.iter().map(|g| g.cells() as u64).sum();
    let (layers_kept, others) = (u64::from(land.layers), other_lands_bytes(i));
    if let Some(r) = rule::maps_over_storage(i.doc, i.id, cells, layers_kept, others) {
        return Err(r);
    }
    Ok(Maps {
        sheets: grids
            .into_iter()
            .filter(|g| !i.planted.land_down_alone || g.axis == Axis::Down)
            .map(|g| Sheet::bake(&faces, g, layers, facing(g.axis)))
            .collect(),
    })
}

/// The refusal of a landing whose collection holds `m`, which moves: a map is baked once.
pub fn moving(id: &str, m: &str) -> Refusal {
    Refusal::new(
        "out_of_range",
        format!("items/{id}/params/land/on"),
        format!("{id}: land.on's {m} moves or reshapes during the span, and a landing map is baked once"),
    )
    .with(Value::from(m))
    .naming(m)
}

/// `emit.on: {particles, at, count, max_bursts}`: a burst at each of the parent's first births
/// or deaths, at its place, inheriting its velocity there.
fn at_parent(id: &str, on: &Value, parent: &Baked) -> Result<Vec<Event>, Refusal> {
    let death = on["at"].as_str() == Some("death");
    let max = on["max_bursts"].as_u64().unwrap_or(256) as usize;
    let count = on["count"].as_u64().unwrap_or(12);
    if count > u64::from(spec::MAX_BURST) {
        return Err(Refusal::new(
            "out_of_range",
            format!("items/{id}/params/emit/on/count"),
            format!(
                "{id}: a burst's count reaches {count}, past its cap of {}",
                spec::MAX_BURST
            ),
        ));
    }
    let mut events: Vec<Event> = eval::fates(parent, death, max)
        .into_iter()
        .map(|(t, point, velocity)| Event {
            t,
            point,
            normal: [0.0; 3],
            speed: 0.0,
            velocity,
            count: count as u32,
        })
        .collect();
    events.truncate(max);
    Ok(events)
}

/// The content key a host keeps a bake by: the item's params, seed and origin, the curve, its rate's
/// keys, the items it emits on or measures and all they name, but cameras and what a world writes
/// live, what moves them (inputs, data, lists only where named), and every field a table reads.
pub fn key(i: &Inputs<'_>, spec: &Spec) -> String {
    let mut h = Hasher::new("particles.bake");
    h.bytes(i.id.as_bytes())
        .bytes(i.params.to_string().as_bytes())
        .bytes(&i.seed.to_le_bytes());
    let births = super::births::Births::of(i.doc, i.id);
    let keyed = births.iter().flat_map(|b| b.pieces.iter().flatten());
    let points = i.origin.iter().chain(i.curve.0.iter().flatten());
    for x in points.chain(keyed) {
        h.bytes(&x.to_le_bytes());
    }
    if spec.land.is_some() || i.params["emit"]["on"].is_object() {
        h.text(&i.doc["occurrences"].to_string())
            .text(&i.doc["collections"].to_string());
        let items = entries_in(i.doc.get("items"));
        for (id, item) in items.filter(|(_, item)| !is_camera(item)) {
            h.text(id).text(&item.to_string());
        }
    }
    h.text(&format!("{spec:?}"));
    let drawn = match &spec.shape {
        Shape::Surface(of) => surface::drawn_for(i.doc, of),
        _ => BTreeSet::new(),
    };
    let mesh = &i.params["draw"]["mesh"];
    let mut read = match mesh["stretch"] {
        Value::Null => Vec::new(),
        _ => contributed::names(&mesh["of"]),
    };
    read.extend(drawn.iter().map(String::as_str));
    if !read.is_empty() {
        let stated = stated(i.doc, read);
        h.text(&stated).text(&fed(i.doc, &stated));
    }
    h.finish().hex()
}

const SAID_WHOLE: [&str; 12] = [
    "transport",
    "tempo_map",
    "markers",
    "cue_align",
    "function_tables",
    "present",
    "collections",
    "layers",
    "clips",
    "transitions",
    "assemblies",
    "match.me",
];

fn stated(doc: &Value, read: Vec<&str>) -> String {
    let mut text = SAID_WHOLE.map(|name| format!("{}\n", doc[name])).concat();
    let (block, spoken) = (&doc["lens"]["block"], &doc["script"]["spoken"]);
    text.push_str(&format!("{block}\n{spoken}\n"));
    let Named {
        ids: read,
        writers_of_arrays,
    } = named(doc, read);
    for (section, _) in MOVERS {
        for (name, by) in entries_in(doc.get(section)).filter(|by| read.contains(by.0.as_str())) {
            text.push_str(&format!("{name} {by}\n"));
        }
    }
    for (name, channel) in entries_in(doc.get("channels")) {
        let target = channel["target"].as_str().unwrap_or_default();
        let keys_an_item = channel["follow"].is_null() && target.starts_with("items/");
        let of_another = keys_an_item && !read.contains(item_of(target));
        if of_another && !read.contains("channels") {
            continue;
        }
        for (field, value) in entries_in(Some(channel)) {
            let said = match value {
                Value::Object(keys) if field == "keys" => revision_key(keys).hex(),
                _ => value.to_string(),
            };
            text.push_str(&format!("{name} {field} {said}\n"));
        }
    }
    for (name, array) in entries_in(doc.get("arrays")) {
        let on = array["skin"]["item"].as_str();
        let by = name.split('.').next();
        let own = Some(name.as_str());
        if ![on, by, own]
            .into_iter()
            .flatten()
            .any(|id| read.contains(id))
        {
            continue;
        }
        for (field, value) in entries_in(Some(array)).filter(|(field, _)| *field != "steps") {
            text.push_str(&format!("{name} {field} {value}\n"));
        }
        let last = elements_in(array.get("steps")).next_back();
        text.push_str(&format!("{name} {}\n", last.unwrap_or(&Value::Null)));
    }
    let live = written_live(doc);
    for id in read.union(&writers_of_arrays).copied() {
        let Some(item) = doc["items"].get(id).filter(|item| !is_camera(item)) else {
            continue;
        };
        let fields = entries_in(Some(item)).filter(|(field, _)| *field != "params");
        text.push_str(&format!("{id}\n"));
        for (name, value) in fields.chain(entries_in(item.get("params"))) {
            if !WRITTEN_LIVE.contains(&name.as_str()) || !live.contains(id) {
                text.push_str(&format!("{name} {value}\n"));
            }
        }
    }
    if entries_in(doc.get("data")).any(|(name, _)| text.contains(name.as_str())) {
        text.push_str(&format!("{}\n", doc["data"]));
    }
    text
}

fn fed<'d>(doc: &'d Value, stated: &str) -> String {
    let replays = stated.contains("\"replay\":");
    let ends_a_replay = |control: &str| {
        let control = doc["controls"].get(control);
        replays && control.is_some_and(|control| class_of(control) == "document")
    };
    let mut asked = BTreeMap::new();
    let mut asks = |control: &'d str| {
        let read = || stated.contains(control) || doc["controls"][control]["stages"].is_object();
        *asked.entry(control).or_insert_with(read)
    };
    let mut text = String::new();
    for (control, said) in entries_in(doc.get("controls")) {
        if asks(control) {
            text.push_str(&format!("{control} {said}\n"));
        }
    }
    for (list, rows) in entries_in(doc.get("occurrences")) {
        if stated.contains(list) {
            text.push_str(&format!("{list} {rows}\n"));
        }
    }
    for entry in doc["track"].as_array().into_iter().flatten() {
        let control = entry["control"].as_str().unwrap_or_default();
        if asks(control) || ends_a_replay(control) {
            text.push_str(&format!("{entry}\n"));
        }
    }
    text
}

const WRITTEN_LIVE: [&str; 4] = ["path", "pos", "rot", "skin"];

fn written_live(doc: &Value) -> BTreeSet<String> {
    let worlds = entries_in(doc.get("worlds"));
    let outputs = worlds.flat_map(|(_, world)| entries_in(world.get("outputs")));
    let instanced = outputs.filter_map(|(_, output)| output["to"].as_str()?.strip_prefix("items/"));
    let shaped = surface::shaping(doc).into_keys();
    instanced.map(str::to_string).chain(shaped).collect()
}

#[cfg(test)]
mod tests {
    use deep_canvas_scene3d::label::Labels;
    use deep_canvas_scene3d::look::Look3;
    use deep_canvas_scene3d::scene::{evaluate, Scene};
    use deep_canvas_scene3d::trail;
    use serde_json::{json, Value};

    use super::{bake, entries_in, Inputs};
    use crate::particles::{draws, item, look_for_places, neutral_look, Planted};

    const HALL_SIDE: f64 = 30.025;
    const SIX_MAPS_TWO_LAYERS_BYTES: u64 = 6 * 601 * 601 * 2 * 4;
    const FIGURE_STORAGE_BYTES: u64 = 32 << 20;

    fn droplets(land: Value) -> Value {
        json!({"kind": "particles@1", "layer": "main", "at": {"pos": [0, HALL_SIDE + 1.0, 0]},
               "params": {"count": 16, "life": [3, 3], "emit": {"shape": "point", "rate": 16, "span": 1},
                          "motion": {"ballistic": {"velocity": [0, 0, 0], "gravity": [0, -9.81, 0], "drag": 0}},
                          "land": land}})
    }

    fn hall_with_two_droplet_items(second_land: Value) -> Value {
        let six_maps = json!({"on": "halls", "cell": 0.05, "layers": 2, "then": "rest",
                              "maps": ["down", "up", "+x", "-x", "+z", "-z"]});
        let mut second = droplets(second_land);
        if second["params"]["land"].is_null() {
            second["params"]
                .as_object_mut()
                .expect("params")
                .remove("land");
        }
        let mut doc = json!({
            "format": 1, "id": "doc-267-two-lands", "profile": "scene", "title": "t", "description": "d",
            "size": [320, 240], "seed": 267, "camera": "cam", "budget": {"class": "figure"}, "transport": {"span": "2s"},
            "requires": {"modules": {"scene3d": "^1", "effects": "^1"}},
            "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
            "collections": {"halls": {"members": ["hall"]}},
            "items": {
                "cam": {"kind": "camera@1", "layer": "main",
                        "params": {"projection": "perspective", "position": [0, 20, 60], "target": [0, 15, 0], "fov": 50}},
                "hall": {"kind": "mark.box@1", "layer": "main", "at": {"pos": [0, HALL_SIDE / 2.0, 0]},
                         "params": {"size": [HALL_SIDE, HALL_SIDE, HALL_SIDE], "paint": {"fill": {"role": "floor"}}}},
                "first": droplets(six_maps),
                "second": second,
            },
        });
        let items = doc["items"].as_object_mut().expect("items");
        for (order, (id, item)) in items.iter_mut().enumerate() {
            item["id"] = json!(id);
            item["name"] = json!(id);
            item["order"] = json!(format!("a{order:03}"));
        }
        doc
    }

    fn first_baked(doc: &Value) -> Result<u64, super::Refusal> {
        let look = Look3::read(&neutral_look(doc)).expect("look");
        let scene = evaluate(doc, 0, &look, &mut Labels::new()).expect("scene");
        bake(&Inputs {
            doc,
            scene: &scene,
            id: "first",
            params: &doc["items"]["first"]["params"],
            seed: 1,
            origin: [0.0, HALL_SIDE + 1.0, 0.0],
            curve: (Vec::new(), 0.0),
            parent: None,
            planted: Planted::default(),
        })
        .map(|b| b.map_bytes())
    }

    #[test]
    fn a_land_alone_inside_the_class_storage_bakes_its_maps() {
        let doc = hall_with_two_droplet_items(Value::Null);
        const { assert!(SIX_MAPS_TWO_LAYERS_BYTES < FIGURE_STORAGE_BYTES) };
        assert_eq!(first_baked(&doc), Ok(SIX_MAPS_TWO_LAYERS_BYTES));
    }

    #[test]
    fn a_land_is_refused_when_another_items_maps_take_the_class_storage_with_it() {
        let six_maps = json!({"on": "halls", "cell": 0.05, "layers": 2, "then": "rest",
                              "maps": ["down", "up", "+x", "-x", "+z", "-z"]});
        let doc = hall_with_two_droplet_items(six_maps);
        const { assert!(2 * SIX_MAPS_TWO_LAYERS_BYTES > FIGURE_STORAGE_BYTES) };
        let refused = first_baked(&doc).expect_err("two lands past a figure's storage");
        assert_eq!(refused.code, "over_budget");
        assert_eq!(refused.path, "items/first/params/land");
        assert_eq!(refused.actual["bytes"], json!(SIX_MAPS_TWO_LAYERS_BYTES));
        assert_eq!(refused.actual["cap"], json!(FIGURE_STORAGE_BYTES));
    }

    #[test]
    fn a_land_on_what_a_world_or_logic_shapes_is_refused_naming_it() {
        let flat_map = json!({"on": "halls", "cell": 1, "then": "rest"});
        let still = hall_with_two_droplet_items(flat_map);
        assert!(first_baked(&still).is_ok());
        let (mut by_a_world, mut by_logic) = (still.clone(), still);
        by_a_world["arrays"] = json!({"air.sheet.positions": {"skin": {"item": "hall"}}});
        by_logic["items"]["drape"] = json!({"kind": "mesh.logic@1", "layer": "main",
            "params": {"skin": {"logic": "weaver", "positions": "points", "item": "hall"}}});
        for doc in [by_a_world, by_logic] {
            let refused = first_baked(&doc).expect_err("a receiver that reshapes");
            assert_eq!(
                (refused.code, *refused.actual),
                ("out_of_range", json!("hall"))
            );
        }
    }

    #[test]
    fn a_child_bursts_when_and_where_a_parent_with_a_keyed_rate_and_a_moving_anchor_bears_each() {
        let still = json!({"ballistic": {"velocity": [0, 0, 0], "gravity": [0, 0, 0], "drag": 0}});
        let mut doc = hall_with_two_droplet_items(Value::Null);
        doc["channels"] = json!({
            "slide": {"target": "items/hall/at/pos/0", "type": "f32", "keys": {
                "k0": {"t": "0s", "value": 0, "interp": "linear"},
                "k1": {"t": "2s", "value": 2, "interp": "linear"}}},
            "stop": {"target": "items/first/params/emit/rate", "type": "f32", "keys": {
                "k0": {"t": "0s", "value": 4, "interp": "hold"},
                "k1": {"t": "1s", "value": 0, "interp": "hold"}}},
        });
        doc["items"]["first"]["params"] = json!({"count": 16, "life": 1, "space": "world", "motion": still,
            "emit": {"shape": "point", "anchor": "hall", "rate": 4, "span": 2}});
        doc["items"]["second"]["params"] = json!({"count": 16, "life": 1, "motion": still,
            "emit": {"shape": "point", "on": {"particles": "first", "at": "birth", "count": 3}}});
        let look = look_for_places(&doc);
        let scene = evaluate(&doc, 0, &look, &mut Labels::new()).expect("scene");
        let plain = Planted::default();
        let child = item::baked(&doc, &scene, "second", 1, plain, &mut Vec::new()).expect("child");
        let bursts = child.bursts.expect("bursts");
        let when_and_where: Vec<[f64; 2]> = bursts.rows.iter().map(|r| [r.t, r.point[0]]).collect();
        assert_eq!(
            when_and_where,
            [[0.0, 0.0], [0.25, 0.25], [0.5, 0.5], [0.75, 0.75]]
        );
    }

    #[test]
    fn an_emitter_follows_the_group_the_lamp_or_the_camera_it_is_anchored_to() {
        let mut doc = hall_with_two_droplet_items(Value::Null);
        doc["items"]["carriage"] = json!({"id": "carriage", "name": "carriage", "order": "a7", "kind": "group@1",
            "layer": "main", "params": {}, "at": {"pos": [4, 0, 0]}});
        doc["items"]["lamp"] = json!({"id": "lamp", "name": "lamp", "order": "a8", "kind": "light.point@1",
            "layer": "main", "parent": "carriage", "params": {"power": 800}, "at": {"pos": [0, 2, 0]}});
        let mut emits_at = |anchor: &str| {
            doc["items"]["first"]["params"]["emit"]["anchor"] = json!(anchor);
            let look = look_for_places(&doc);
            let scene = evaluate(&doc, 0, &look, &mut Labels::new()).expect("scene");
            let local = item::prepare(&doc, &scene, "first").expect("first").origin;
            let world = item::anchors(&doc, "first", anchor, 0.0)
                .expect("placed")
                .at[0];
            [local, world].map(|at| at.map(|c| (c * 1e6).round() / 1e6))
        };
        assert_eq!(
            [emits_at("carriage"), emits_at("lamp"), emits_at("cam")],
            [[4.0, 0.0, 0.0], [4.0, 2.0, 0.0], [0.0, 20.0, 60.0]].map(|at| [at, at])
        );
    }

    #[test]
    fn a_stated_burst_in_world_space_stays_where_its_anchor_was_when_it_went_off() {
        let still = json!({"ballistic": {"velocity": [0, 0, 0], "gravity": [0, 0, 0], "drag": 0}});
        let mut doc = hall_with_two_droplet_items(Value::Null);
        doc["channels"] = json!({"slide": {"target": "items/hall/at/pos/0", "type": "f32", "keys": {
            "k0": {"t": "0s", "value": 0, "interp": "linear"},
            "k1": {"t": "2s", "value": 2, "interp": "linear"}}}});
        let look = look_for_places(&doc);
        let mut at_1_and_1_5_s = |space: &str, span: f64| {
            doc["items"]["first"]["params"] = json!({"count": 4, "life": 1, "space": space, "motion": still,
                "emit": {"shape": "point", "anchor": "hall", "span": span, "bursts": [{"t": 1, "count": 4}]}});
            [1.0, 1.5].map(|t: f64| {
                let flicks = (t * 705_600_000.0) as i64;
                let scene = evaluate(&doc, flicks, &look, &mut Labels::new()).expect("scene");
                let plain = Planted::default();
                let b =
                    item::baked(&doc, &scene, "first", 1, plain, &mut Vec::new()).expect("bake");
                super::eval::state(&b, 0, t).expect("live").pos[0]
            })
        };
        assert_eq!(at_1_and_1_5_s("world", 2.0), [1.0, 1.0]);
        assert_eq!(at_1_and_1_5_s("world", 0.5), [1.0, 1.0]);
        assert_eq!(at_1_and_1_5_s("local", 2.0), [1.0, 1.5]);
    }

    #[test]
    fn what_leaves_or_trails_a_camera_in_world_space_stays_where_the_film_showed_the_camera() {
        let still = json!({"ballistic": {"velocity": [0, 0, 0], "gravity": [0, 0, 0], "drag": 0}});
        let mut hall = hall_with_two_droplet_items(Value::Null);
        hall["items"]["first"]["params"] = json!({"count": 4, "life": 1, "space": "world", "motion": still,
            "emit": {"shape": "point", "anchor": "cam", "rate": 2, "span": 2}});
        hall["items"]["wake"] = json!({"id": "wake", "name": "wake", "order": "a9", "kind": "mark.line@1",
            "layer": "main", "params": {"paint": {"fill": {"role": "floor"}},
                "trail": {"of": "cam", "span": 0.5, "segments": 1, "width": 1}}});
        hall["items"]["other"] = hall["items"]["cam"].clone();
        for field in ["id", "name"] {
            hall["items"]["other"][field] = json!("other");
        }
        let round = |camera: &str| {
            json!({"round": {"camera": camera, "start": "0s", "end": "2s",
                "move": "orbit", "by": 90, "target": [0, 15, 0], "orbit": {"distance": 40}}})
        };
        let ride = json!({"target": "items/cam/params/position/0", "type": "f32", "keys": {
            "k0": {"t": "0s", "value": 0, "interp": "linear"},
            "k1": {"t": "1s", "value": 50, "interp": "linear"}}});
        let later = json!({"later": {"camera": "cam", "start": "1s", "end": "2s",
            "move": "hold", "keyed": true}});
        let films = [
            (true, json!({"shots": round("cam")})),
            (true, json!({"shots": later, "channels": {"ride": ride}})),
            (false, json!({"shots": round("other")})),
        ];
        let look = look_for_places(&hall);
        let flicks = |t: f64| (t * 705_600_000.0) as i64;
        for (shows_it, film) in films {
            let mut doc = hall.clone();
            for (section, value) in entries_in(Some(&film)) {
                doc[section.as_str()] = value.clone();
            }
            let frame = |t: f64| trail::posed(&doc, flicks(t)).expect("a frame of the film");
            let drawn =
                |t: f64| evaluate(&frame(t), flicks(t), &look, &mut Labels::new()).expect("scene");
            let stood = [0.0, 0.5, 1.0].map(|t| {
                if shows_it {
                    drawn(t).camera.eye
                } else {
                    [0.0, 20.0, 60.0]
                }
            });
            let moved = (stood[0][0] - stood[2][0]).abs() > 1.0;
            assert_eq!(moved, shows_it, "{film}: {stood:?}");
            for (t, read) in [(1.0, &doc), (0.25, &frame(0.25)), (1.0, &frame(1.0))] {
                let plain = Planted::default();
                let b = item::baked(read, &drawn(t), "first", 1, plain, &mut Vec::new());
                let births = super::eval::records(&b.expect("bake"), 1.2);
                let born: Vec<_> = births.iter().map(|birth| birth.from).collect();
                assert_eq!(born, stood, "{film}, read at {t} s");
            }
            let scene = drawn(1.0);
            let mut lines = scene.layers.iter().flat_map(|layer| &layer.lines);
            let wake = lines.find_map(|line| line.trail.as_ref());
            if shows_it {
                assert_eq!(
                    wake.expect("a trail").traces[0].points,
                    stood[1..],
                    "{film}"
                );
            }
        }
    }

    #[test]
    fn what_is_born_along_a_curve_in_world_space_stays_where_the_curve_was_and_inside_the_bounds() {
        let still = json!({"ballistic": {"velocity": [0, 0, 0], "gravity": [0, 0, 0], "drag": 0}});
        let plain = Planted::default();
        for (carried_by_the_hall, curve_starts_at) in [(false, 5.0), (true, 6.0)] {
            for births in [
                json!({"rate": 1}),
                json!({"bursts": [{"t": 1, "count": 4}]}),
            ] {
                let mut doc = hall_with_two_droplet_items(Value::Null);
                doc["channels"] = json!({"slide": {"target": "items/hall/at/pos/0", "type": "f32", "keys": {
                    "k0": {"t": "0s", "value": 0, "interp": "linear"},
                    "k1": {"t": "2s", "value": 2, "interp": "linear"}}}});
                doc["items"]["rail"] = json!({"id": "rail", "name": "rail", "order": "a9", "kind": "curve@1",
                    "layer": "main", "at": {"pos": [0, 0, 0]},
                    "params": {"points": [[5, 0, 0], [6, 0, 0]], "mode": "linear"}});
                if carried_by_the_hall {
                    doc["items"]["rail"]["parent"] = json!("hall");
                }
                let mut emit = births.clone();
                emit["shape"] = json!({"along": "rail"});
                emit["anchor"] = json!("hall");
                emit["span"] = json!(2);
                doc["items"]["first"]["params"] =
                    json!({"count": 4, "life": 1, "space": "world", "motion": still, "emit": emit});
                let look = look_for_places(&doc);
                let [born, later] = [1.0, 1.5].map(|t: f64| {
                    let flicks = (t * 705_600_000.0) as i64;
                    let scene = evaluate(&doc, flicks, &look, &mut Labels::new()).expect("scene");
                    let b = item::baked(&doc, &scene, "first", 1, plain, &mut Vec::new())
                        .expect("bake");
                    let x = super::eval::state(&b, 1, t).expect("live").pos[0];
                    let [lo, hi] = crate::particles::bounds::bounds(&b, t).expect("bounds");
                    assert!(
                        (lo[0] - 1e-9..=hi[0] + 1e-9).contains(&x),
                        "{births}, carried {carried_by_the_hall}: {x} at {t} s in {lo:?} to {hi:?}"
                    );
                    x
                });
                assert!(
                    (curve_starts_at..=curve_starts_at + 1.0).contains(&born)
                        && (later - born).abs() < 1e-9,
                    "{births}, carried {carried_by_the_hall}: born at {born}, then at {later}"
                );
            }
        }
    }

    #[test]
    fn an_emitter_carried_along_works_out_the_paths_of_its_turbulence_once() {
        let still = json!({"ballistic": {"velocity": [0, 0, 0], "gravity": [0, 0, 0], "drag": 0}});
        let mut doc = hall_with_two_droplet_items(Value::Null);
        doc["items"]["first"]["params"] = json!({"count": 4, "life": 1, "motion": still,
            "turbulence": {"strength": 1, "paths": 2, "steps": 4},
            "emit": {"shape": "point", "anchor": "hall", "bursts": [{"t": 0, "count": 4}]}});
        let look = look_for_places(&doc);
        let [first, later] = [0.0, 1.0].map(|x| {
            doc["items"]["hall"]["at"]["pos"][0] = json!(x);
            doc["items"]["first"]["params"]["turbulence"]["strength"] = json!(1.0 + x);
            let scene = evaluate(&doc, 0, &look, &mut Labels::new()).expect("scene");
            let plain = Planted::default();
            item::baked(&doc, &scene, "first", 1, plain, &mut Vec::new()).expect("bake")
        });
        assert_eq!([first.origin[0], later.origin[0]], [0.0, 1.0]);
        let paths = [first, later].map(|b| b.turbulence.expect("paths"));
        assert!(std::sync::Arc::ptr_eq(&paths[0], &paths[1]));
    }

    #[test]
    fn a_surface_a_world_moves_at_each_step_keeps_the_key_of_what_leaves_it() {
        let still = json!({"ballistic": {"velocity": [0, 0, 0], "gravity": [0, 0, 0], "drag": 0}});
        let mut doc = hall_with_two_droplet_items(Value::Null);
        doc["items"]["first"]["params"] = json!({"count": 4, "life": 1, "motion": still,
            "emit": {"shape": {"surface": {"of": "hall"}}, "bursts": [{"t": 0, "count": 4}]}});
        let look = look_for_places(&doc);
        let scene = evaluate(&doc, 0, &look, &mut Labels::new()).expect("scene");
        let p = item::prepare(&doc, &scene, "first").expect("first");
        let key_with = |section: &str, world: &Value, hall: Value| {
            let mut doc = doc.clone();
            for (name, writer) in entries_in(Some(world)) {
                doc[section][name.as_str()] = writer.clone();
            }
            doc["items"]["hall"]["params"] = hall;
            super::key(
                &p.inputs(&doc, &scene, 1, Planted::default(), None),
                &p.spec,
            )
        };
        let rope = json!({"rig.rope.positions": {"skin": {"item": "hall", "as": "path"}}});
        let chips = json!({"rig": {"outputs": {"chips": {"from": "chip#*", "to": "items/hall"}}}});
        let skin = json!({"logic": "weaver", "positions": "points", "item": "hall"});
        let chain = json!({"chain": {"kind": "mesh.logic@1", "params": {"skin": skin}}});
        for (section, world, param) in [
            ("arrays", &rope, "path"),
            ("items", &chain, "path"),
            ("worlds", &chips, "pos"),
            ("worlds", &chips, "rot"),
        ] {
            let hall =
                |x: f64, radius: f64| json!({param: [[0, 0, 0], [x, 2, 0]], "radius": radius});
            let live = |hall: Value| key_with(section, world, hall);
            let stated = |hall: Value| key_with(section, &json!({}), hall);
            let written = format!("{section} {param}");
            assert_eq!(live(hall(1.0, 0.1)), live(hall(0.0, 0.1)), "{written}");
            assert_ne!(live(hall(0.0, 0.2)), live(hall(0.0, 0.1)), "{written}");
            assert_ne!(stated(hall(1.0, 0.1)), stated(hall(0.0, 0.1)), "{written}");
        }
    }

    type Corners = [[f64; 3]; 4];

    const A_STEP: i64 = 705_600_000 / 60;
    const FLAT: Corners = [[0., 0., 0.], [1., 0., 0.], [0., 0., 1.], [1., 0., 1.]];

    fn up(by: f64) -> Corners {
        FLAT.map(|[x, y, z]| [x, y + by, z])
    }

    fn sparks_off(of: &str, mut emit: Value) -> Value {
        let still = json!({"ballistic": {"velocity": [0, 0, 0], "gravity": [0, 0, 0], "drag": 0}});
        let mut doc = hall_with_two_droplet_items(Value::Null);
        emit["shape"] = json!({"surface": {"of": of}});
        doc["items"]["first"]["params"] =
            json!({"count": 4, "life": 1, "motion": still, "emit": emit});
        doc
    }

    fn sparks_off_sheets(sheets: &[(&str, &[(usize, Corners)])], emit: Value) -> Value {
        let mut doc = sparks_off("sheets", emit);
        let ids: Vec<&str> = sheets.iter().map(|(id, _)| *id).collect();
        doc["collections"]["sheets"] = json!({"members": ids});
        doc["arrays"] = json!({});
        for (sheet, shaped) in sheets {
            let drape = format!("{sheet}-drape");
            let skin = json!({"logic": "weaver", "positions": sheet, "item": sheet});
            for (id, kind, params) in [
                (drape.as_str(), "mesh.logic@1", json!({"skin": skin})),
                (*sheet, "plate@1", json!({"grid": [1, 1], "size": [1, 1]})),
            ] {
                doc["items"][id] = json!({"id": id, "name": id, "order": id, "layer": "main",
                    "kind": kind, "params": params});
            }
            let step = |(k, corners): &(usize, Corners)| json!({"step": k, "changed": [[0, 4]], "values": [[0, corners]]});
            let steps: Vec<Value> = shaped.iter().map(step).collect();
            doc["arrays"][format!("weaver.{sheet}")] = json!({"type": "vec3", "count": 4,
                "every": A_STEP, "linear": false, "steps": steps});
        }
        doc
    }

    fn sparks_off_a_sheet(shaped: &[(usize, Corners)], emit: Value) -> Value {
        sparks_off_sheets(&[("sheet", shaped)], emit)
    }

    fn a_burst_at_1_s() -> Value {
        json!({"bursts": [{"t": 1, "count": 4}]})
    }

    fn drawn(doc: &Value) -> Scene {
        let look = look_for_places(doc);
        evaluate(doc, 0, &look, &mut Labels::new()).expect("scene")
    }

    fn surface_in(scene: &Scene, doc: &Value) -> super::surface::Surface {
        let plain = Planted::default();
        let bake = item::baked(doc, scene, "first", 1, plain, &mut Vec::new()).expect("bake");
        (*bake.surface.expect("a surface")).clone()
    }

    fn surface_of(doc: &Value) -> super::surface::Surface {
        surface_in(&drawn(doc), doc)
    }

    fn frame_at(t: f64) -> f64 {
        (t * 600.0).round() / 10.0
    }

    fn frames_and_heights(doc: &Value) -> Vec<(f64, f64)> {
        let poses = surface_of(doc).poses.into_iter();
        poses
            .map(|(t, corners)| (frame_at(t), corners[0][1]))
            .collect()
    }

    #[test]
    fn a_sheet_a_program_shapes_is_posed_where_its_sparks_need_it_however_long_the_film() {
        let once = [(0, FLAT), (30, up(1.0))];
        let always: Vec<(usize, Corners)> = (0..700).map(|k| (k, up(k as f64))).collect();
        let each_frame: Vec<(f64, f64)> = (0..700).map(|k| (k as f64, k as f64)).collect();
        let rate = json!({"rate": 1});
        let bursts = json!({"bursts": [{"t": 1, "count": 2}, {"t": 2, "count": 2}]});
        let still = vec![(0.0, 0.0)];
        let one_step = vec![(0.0, 0.0), (30.0, 0.0), (30.0, 1.0)];
        let blended = vec![(0.0, 0.0), (29.0, 0.0), (30.0, 0.0), (31.0, 1.0)];
        let around_births = vec![
            (0.0, 0.0),
            (59.5, 59.0),
            (60.0, 60.0),
            (60.5, 60.0),
            (119.5, 119.0),
            (120.0, 120.0),
        ];
        for transport in [json!({"span": "100s"}), json!({"frame_rate": [60, 1]})] {
            for (linear, shaped, emit, posed) in [
                (false, &once[..1], &bursts, &still),
                (false, &once[..], &rate, &one_step),
                (true, &once[..], &rate, &blended),
                (false, &always[..], &bursts, &around_births),
                (false, &always[..], &rate, &each_frame),
            ] {
                let mut doc = sparks_off_a_sheet(shaped, emit.clone());
                doc["transport"] = transport.clone();
                doc["arrays"]["weaver.sheet"]["linear"] = json!(linear);
                let found = frames_and_heights(&doc);
                assert_eq!(found.len(), posed.len(), "{transport}, {emit}");
                assert_eq!(&found, posed, "{transport}, linear {linear}");
            }
        }
    }

    #[test]
    fn each_sheet_of_a_set_is_where_its_own_steps_put_it_and_before_them_where_it_first_appears() {
        let early = [(0, FLAT), (30, up(1.0))];
        let late = [(90, up(3.0))];
        for linear in [false, true] {
            let sheets = [("early", &early[..]), ("late", &late[..])];
            let mut doc = sparks_off_sheets(&sheets, a_burst_at_1_s());
            let one_corner = json!({"step": 45, "changed": [[1, 2]], "values": [[1, [[1, 5, 0]]]]});
            let steps = doc["arrays"]["weaver.early"]["steps"].as_array_mut();
            steps.expect("steps").push(one_corner);
            for id in ["weaver.early", "weaver.late"] {
                doc["arrays"][id]["linear"] = json!(linear);
            }
            let surface = surface_of(&doc);
            let own = surface.members[1].1 as usize;
            let heights = |corners: &[[f64; 3]]| {
                let heights = corners.iter().map(|corner| corner[1]);
                heights.fold([f64::MAX, f64::MIN], |[low, high], y| {
                    [low.min(y), high.max(y)]
                })
            };
            let posed = surface.poses.iter();
            let posed =
                posed.map(|(t, at)| (frame_at(*t), heights(&at[..own]), heights(&at[own..])));
            let expected = [
                (0.0, [0.0, 0.0], [3.0, 3.0]),
                (59.5, [1.0, 5.0], [3.0, 3.0]),
            ];
            assert_eq!(posed.collect::<Vec<_>>(), expected, "linear {linear}");
        }
    }

    #[test]
    fn sparks_leave_a_sheet_its_program_loses_from_where_it_is_written() {
        let lost = up(20_000.0);
        for shaped in [[(0, lost), (60, FLAT)], [(0, FLAT), (60, lost)]] {
            let posed = frames_and_heights(&sparks_off_a_sheet(&shaped, a_burst_at_1_s()));
            assert!(posed.iter().all(|(_, height)| *height == 0.0), "{posed:?}");
        }
    }

    #[test]
    fn sparks_leave_a_sheet_that_jumps_or_is_lost_from_where_it_is_until_then() {
        let jump =
            json!({"step": 30, "changed": [[0, 4]], "values": [[0, up(3.0)]], "cut": [[0, 4]]});
        let nowhere = [[None::<f64>; 3]; 4];
        let loss = json!({"step": 30, "changed": [[0, 4]], "values": [[0, nowhere]]});
        let a_flick = 1.0 / 705_600_000.0;
        let films = [
            (60, 30, true),
            (30, 31, true),
            (24, 31, true),
            (24, 31, false),
        ];
        for (film, step, blended) in films {
            for (change, after) in [(&jump, 3.0), (&loss, 0.0)] {
                let mut doc = sparks_off_a_sheet(&[(0, up(1.0)), (30, FLAT)], json!({"rate": 1}));
                doc["transport"] = json!({"frame_rate": [film, 1]});
                let sheet = &mut doc["arrays"]["weaver.sheet"];
                sheet["linear"] = json!(blended);
                sheet["steps"][1] = change.clone();
                sheet["steps"][1]["step"] = json!(step);
                if !blended {
                    sheet["steps"][1]["cut"] = Value::Null;
                }
                let surface = surface_of(&doc);
                let height = |t: f64| surface.point_at(0, [1.0, 0.0, 0.0], t)[1];
                let jumps_at = f64::from(step) / 60.0;
                let heights = [0.0, jumps_at - 2.0 * a_flick, jumps_at, 9.0].map(height);
                assert_eq!(heights, [1.0, 1.0, after, after], "{change} at {film} fps");
            }
        }
    }

    #[test]
    fn sparks_leave_a_surface_that_only_a_layer_lifts_from_where_it_is() {
        let key = |t: &str, y: f64| json!({"t": t, "value": y, "interp": "linear"});
        let up = json!({"target": "slot:it/at/pos/1", "type": "f32",
            "keys": {"k0": key("0s", 0.0), "k1": key("2s", 3.0)}});
        let placed = json!([{"clip": "rise", "slots": {"it": "hall"}, "start": "0s"}]);
        for (mute, height) in [(false, 1.5), (true, 0.0)] {
            let mut doc = sparks_off("hall", a_burst_at_1_s());
            doc["clips"] = json!({"rise": {"span": "2s", "channels": {"up": up}}});
            doc["items"]["nod"] = json!({"id": "nod", "name": "nod", "order": "z", "layer": "main",
                "kind": "anim.layer@1", "params": {"target": "hall", "order": "a", "mute": mute,
                "placements": placed}});
            let surface = surface_of(&doc);
            let at = |t: f64| surface.point_at(0, [1.0, 0.0, 0.0], t)[1];
            assert_eq!(at(1.0) - at(0.0), height, "muted: {mute}");
        }
    }

    #[test]
    fn a_sheet_that_loses_a_row_at_a_time_counts_as_written_until_all_are_back() {
        let writes = |k: i64, row: usize, places: Value| {
            let past = row + places.as_array().map_or(0, Vec::len);
            json!({"step": k, "changed": [[row, past]], "values": [[row, places]]})
        };
        let nowhere = json!([[null, null, null]]);
        let mut doc = sparks_off_a_sheet(&[(0, up(1.0))], json!({"rate": 1}));
        doc["transport"] = json!({"frame_rate": [24, 1]});
        let sheet = &mut doc["arrays"]["weaver.sheet"];
        sheet["linear"] = json!(true);
        sheet["steps"] = json!([
            writes(0, 0, json!(up(1.0))),
            writes(31, 0, nowhere.clone()),
            writes(41, 1, nowhere),
            writes(51, 1, json!([[1, 1, 0]])),
            writes(61, 0, json!(up(4.0)))
        ]);
        let surface = surface_of(&doc);
        let height = |step: f64| surface.point_at(0, [1.0, 0.0, 0.0], step / 60.0)[1];
        let heights = [30.99, 31.0, 61.99, 62.0].map(height);
        assert_eq!(heights, [1.0, 0.0, 0.0, 4.0]);
    }

    #[test]
    fn what_leaves_a_sheet_as_it_jumps_stays_inside_bounds_that_hold_the_sheet_and_no_more() {
        let cut = |k: i64, by: f64| json!({"step": k, "changed": [[0, 4]], "values": [[0, up(by)]], "cut": [[0, 4]]});
        let mut doc = sparks_off_a_sheet(&[(0, up(1.0))], json!({"rate": 600}));
        doc["transport"] = json!({"frame_rate": [30, 1]});
        let sheet = &mut doc["arrays"]["weaver.sheet"];
        sheet["linear"] = json!(true);
        sheet["steps"] = json!([cut(0, 1.0), cut(1, 2.0), cut(2, 3.0)]);
        doc["items"]["first"]["params"]["count"] = json!(1024);
        doc["items"]["first"]["params"]["inherit"] = json!({"velocity": 1});
        let plain = Planted::default();
        let bake = item::baked(&doc, &drawn(&doc), "first", 1, plain, &mut Vec::new());
        let bake = bake.expect("bake");
        let surface = bake.surface.as_ref().expect("a surface");
        assert_eq!(surface.reach.map(|corner| corner[1]), [1.0, 3.0]);
        let [low, high] = crate::particles::bounds::bounds(&bake, 1.0).expect("bounds");
        let live = (0..1024).filter_map(|i| super::eval::state(&bake, i, 1.0));
        let heights: Vec<f64> = live.map(|spark| spark.pos[1]).collect();
        let highest = heights.iter().copied().fold(0.0, f64::max);
        assert!(
            (50.0..62.0).contains(&highest),
            "both jumps as speed: {highest}"
        );
        let inside = |y: &f64| (low[1]..=high[1]).contains(y);
        assert!(
            heights.iter().all(inside),
            "{highest} in {low:?} to {high:?}"
        );
    }

    fn sparks_off_a_ribbon() -> Value {
        let mut doc = sparks_off("hall", a_burst_at_1_s());
        for (id, x) in [("left", -1), ("right", 1)] {
            let post = json!({"size": [0.1, 0.1, 0.1], "paint": {"fill": {"role": "floor"}}});
            doc["items"][id] = json!({"id": id, "name": id, "order": id, "layer": "main",
                "kind": "mark.box@1", "at": {"pos": [x, 1, 0]}, "params": post});
        }
        doc["items"]["brass"] = json!({"id": "brass", "name": "brass", "order": "m", "layer": "main",
            "kind": "material@1", "params": {"base_color": [0.8, 0.6, 0.2]}});
        doc["items"]["hall"]["kind"] = json!("mesh.ribbon@1");
        doc["items"]["hall"]["material"] = json!("brass");
        doc["items"]["hall"]["params"] =
            json!({"from": "left", "to": "right", "value": 1, "scale": 0.1});
        doc
    }

    #[test]
    fn sparks_leave_a_ribbon_with_no_width_at_the_start_from_where_it_first_appears() {
        let mut doc = sparks_off_a_ribbon();
        doc["items"]["hall"]["params"]["value"] = json!(0);
        doc["channels"] = json!({"flow": {"target": "items/hall/params/value", "type": "f32", "keys": {
            "k0": {"t": "0s", "value": 0, "interp": "hold"},
            "k1": {"t": "0.5s", "value": 1, "interp": "hold"}}}});
        let poses = surface_of(&doc).poses;
        assert!(!poses[0].1.is_empty());
        assert!(poses.iter().all(|(_, at)| *at == poses[0].1));
    }

    #[test]
    fn a_sheet_rolled_up_when_the_film_starts_sheds_from_all_of_it() {
        for wide in [1.0, 4.0] {
            let flat = FLAT.map(|[x, y, z]| [wide * x, y, z]);
            let mut rolled = flat;
            rolled[3][2] = 0.001;
            let unrolls = [(0, rolled), (10, flat)];
            let surface = surface_of(&sparks_off_a_sheet(&unrolls, a_burst_at_1_s()));
            assert_eq!(surface.cdf, [1 << 31, u32::MAX], "half each, {wide} m wide");
        }
    }

    #[test]
    fn a_rope_written_short_sheds_from_all_along_it() {
        let mut doc = sparks_off_a_sheet(&[(0, FLAT)], a_burst_at_1_s());
        let short = json!({"path": [[0, 0, 0], [0.001, 0, 0], [0.002, 0, 0]], "radius": 0.1});
        doc["items"]["sheet"]["kind"] = json!("tube@1");
        doc["items"]["sheet"]["params"] = short;
        let stretched = json!([[0, [[0, 0, 0], [1, 0, 0], [2, 0, 0]]]]);
        doc["arrays"]["weaver.sheet"]["count"] = json!(3);
        doc["arrays"]["weaver.sheet"]["steps"] =
            json!([{"step": 0, "changed": [[0, 3]], "values": stretched}]);
        let surface = surface_of(&doc);
        let (mut before, mut along) = (0, 0.0);
        for (triangle, upto) in surface.tris.iter().zip(&surface.cdf) {
            let [a, b, c] = triangle.map(|i| surface.poses[0].1[i as usize][0].round());
            if a != b || b != c {
                along += f64::from(upto - before);
            }
            before = *upto;
        }
        assert!(along > 0.9 * f64::from(u32::MAX), "{along}");
    }

    #[test]
    fn sparks_leave_a_surface_that_is_hidden_or_see_through_when_the_film_starts() {
        let curtain = json!({"id": "curtain", "name": "curtain", "order": "a7",
            "kind": "group@1", "layer": "main", "visible": false, "params": {}});
        let later = json!({"target": "items/hall/visible", "type": "bool", "keys": {
            "k0": {"t": "0s", "value": false, "interp": "hold"},
            "k1": {"t": "1s", "value": true, "interp": "hold"}}});
        let unseen = [
            ("/items/hall/visible", json!(false)),
            ("/items/hall/parent", json!("curtain")),
            ("/items/hall/adjust", json!({"opacity": 0})),
            ("/channels", json!({"later": later})),
        ];
        for mut seen in [sparks_off("hall", a_burst_at_1_s()), sparks_off_a_ribbon()] {
            seen["items"]["curtain"] = curtain.clone();
            let place = surface_of(&seen).poses;
            for (path, value) in &unseen {
                let mut doc = seen.clone();
                let (at, field) = path.rsplit_once('/').expect("a field");
                doc.pointer_mut(at).expect("its place")[field] = value.clone();
                let what = &seen["items"]["hall"]["kind"];
                assert_eq!(surface_of(&doc).poses, place, "{what} {path}");
            }
        }
    }

    #[test]
    fn sparks_leave_a_surface_wherever_its_color_comes_from() {
        let roles = json!({"ink": "#202020", "muted": "#808080", "moss": "#4c8c4a"});
        let look = json!({"roles": roles, "materials": {"steel": {"metallic": 1}}});
        let look = Look3::read(&look).expect("look");
        let plate = json!({"grid": [1, 1], "size": [1, 1]});
        let wave = json!({"x": "u", "y": "0.3 * sin(2 * u)", "z": "v"});
        let hill = |colored: &str, by: Value| {
            let mut hill = json!({"fn": wave, "u": [-2, 2], "v": [-2, 2], "max": [16, 16]});
            hill[colored] = by;
            hill
        };
        let ramp = json!({"by": "y", "ramp": ["moss", "muted"], "domain": [-0.3, 0.3]});
        let checker = json!({"roles": ["moss", "muted"], "cells": [4, 4]});
        for (kind, params, from) in [
            ("plate@1", plate.clone(), None),
            ("surface@1", hill("color", ramp), None),
            ("surface@1", hill("checker", checker), None),
            (
                "surface@1",
                hill("grid_lines", json!({"u": 0.5, "v": 0.5})),
                None,
            ),
            ("plate@1", plate, Some("steel")),
        ] {
            let mut doc = sparks_off("hall", a_burst_at_1_s());
            doc["items"]["hall"]["kind"] = json!(kind);
            doc["items"]["hall"]["params"] = params;
            if let Some(from) = from {
                doc["items"]["hall"]["material"] = json!("skin");
                doc["items"]["skin"] = json!({"id": "skin", "name": "skin", "order": "s",
                    "layer": "main", "kind": "material@1", "params": {"from": from}});
            }
            let scene = evaluate(&doc, 0, &look, &mut Labels::new()).expect("the scene draws");
            assert!(!surface_in(&scene, &doc).tris.is_empty(), "{kind}");
        }
    }

    #[test]
    fn a_stretched_chip_is_as_long_as_its_shape_whatever_stands_beside_it() {
        let mut doc = hall_with_two_droplet_items(Value::Null);
        let lamp = json!({"distribution": "0".repeat(64)});
        for (id, kind, params) in [
            ("chip", "mark.box@1", json!({"size": [1, 1, 0.5]})),
            ("floor", "plate@1", json!({"grid": [1, 1], "size": [4, 4]})),
            ("lamp", "light.point@1", lamp),
        ] {
            doc["items"][id] = json!({"id": id, "name": id, "order": id, "layer": "main",
                "kind": kind, "params": params});
        }
        let long = draws::lengths(&doc, "first", &["chip".to_string()]);
        assert_eq!(long, Ok(vec![0.5]));
    }

    #[test]
    fn what_leaves_a_surface_asks_nothing_of_the_rest_of_the_picture() {
        let plain = sparks_off("hall", a_burst_at_1_s());
        let (scene, alone) = (drawn(&plain), surface_of(&plain));
        let glass = json!({"roughness": 0, "mirror": {"plane": "pond"}});
        let crowd = json!({"rows": {"instances": {"instancer": "crowd"}}});
        let painted = json!({"terrain": {"height": 0, "size": [2, 2]},
            "overlays": [{"grid": "fog.seen", "size": [1, 1], "roles": ["floor"]}]});
        let set_in = json!({"face": "pond#front", "size": [1, 1], "content": {}});
        for (id, kind, params) in [
            ("glass", "material@1", glass),
            ("herd", "gpu.compute@1", json!({"outputs": crowd})),
            ("moor", "plate@1", painted),
            ("poster", "inset@1", set_in),
        ] {
            let mut doc = plain.clone();
            if kind == "material@1" {
                doc["items"]["hall"]["material"] = json!(id);
            }
            doc["items"][id] = json!({"id": id, "name": id, "order": id, "layer": "main",
                "kind": kind, "params": params});
            assert_eq!(surface_in(&scene, &doc).poses, alone.poses, "beside {id}");
        }
    }

    #[test]
    fn what_leaves_a_wall_with_a_portal_in_it_leaves_it_wherever_the_portal_looks_out() {
        let mut doc = sparks_off("hall", a_burst_at_1_s());
        let alone = surface_of(&doc);
        doc["items"]["exit"] = doc["items"]["hall"].clone();
        doc["items"]["another"] = json!({"layer": "main", "kind": "inset@1",
            "params": {"face": "exit#front", "size": [1, 1], "content": {}}});
        doc["items"]["portal"] = json!({"layer": "main", "kind": "inset@1",
            "params": {"face": "hall#front", "size": [1, 1], "view": {"map": "eye"}}});
        for id in ["another", "exit", "portal"] {
            doc["items"][id]["id"] = json!(id);
            doc["items"][id]["name"] = json!(id);
            doc["items"][id]["order"] = json!(id);
        }
        for through in ["exit#front", "another#window"] {
            doc["items"]["portal"]["params"]["view"]["through"] = json!(through);
            assert_eq!(surface_of(&doc).poses, alone.poses, "through {through}");
        }
    }

    #[test]
    fn what_leaves_a_box_with_a_screen_set_into_it_leaves_the_box_as_it_is_cut() {
        let mut doc = deep_canvas_scene3d::module::recessed_screen();
        doc["items"]["first"] = sparks_off("monitor", a_burst_at_1_s())["items"]["first"].clone();
        let (mut hidden, mut uncut) = (doc.clone(), doc.clone());
        hidden["items"]["monitor"]["visible"] = json!(false);
        let screen = uncut["items"]["screen"]["params"].as_object_mut();
        screen.expect("params").remove("recess");
        let triangles = |doc: &Value| surface_of(doc).tris.len();
        assert!(triangles(&doc) > triangles(&uncut));
        assert_eq!(triangles(&hidden), triangles(&doc), "the box is hidden");
        doc["items"]["first"]["params"]["emit"]["shape"] = json!({"surface": {"of": "screen"}});
        assert_eq!(triangles(&doc), 2, "the screen's own window");
    }

    #[test]
    fn what_leaves_a_sheet_is_worked_out_again_after_another_run_of_what_shapes_it() {
        let key_of = |doc: &Value| {
            let scene = drawn(doc);
            let p = item::prepare(doc, &scene, "first").expect("first");
            let inputs = p.inputs(doc, &scene, 1, Planted::default(), None);
            super::key(&inputs, &p.spec)
        };
        let mut doc = sparks_off_a_sheet(&[(0, FLAT)], a_burst_at_1_s());
        doc["items"]["weaver"] = json!({"id": "weaver", "name": "weaver", "order": "w",
            "layer": "main", "kind": "logic@1", "params": {"program": "0"}});
        let (mut pressed, mut longer, mut corrected) = (doc.clone(), doc.clone(), doc.clone());
        pressed["arrays"]["weaver.other"] = json!({"compares": "a run after a press"});
        let steps = longer["arrays"]["weaver.sheet"]["steps"].as_array_mut();
        steps.expect("steps").push(json!({"step": 1}));
        corrected["arrays"]["weaver.sheet"]["steps"][0]["values"] = json!([[0, up(1.0)]]);
        assert_eq!(key_of(&doc.clone()), key_of(&doc));
        assert_ne!(key_of(&pressed), key_of(&doc), "another run");
        assert_ne!(key_of(&longer), key_of(&doc), "a longer run");
        assert_ne!(key_of(&corrected), key_of(&doc), "the same step again");
        let [calm, windy] = ["calm", "windy"].map(|run| {
            let mut doc = sparks_off("air.sheet", a_burst_at_1_s());
            let skin = json!({"item": "air.sheet", "hash": run});
            doc["arrays"] = json!({"air.sheet.positions": {"skin": skin}});
            doc
        });
        assert_ne!(key_of(&calm), key_of(&windy), "a world's own sheet");
    }

    #[test]
    fn what_leaves_or_lands_on_a_surface_keeps_its_key_until_something_the_surface_reads_changes() {
        let still = json!({"ballistic": {"velocity": [0, 0, 0], "gravity": [0, 0, 0], "drag": 0}});
        let landing = hall_with_two_droplet_items(Value::Null);
        let mut leaving = landing.clone();
        leaving["items"]["first"]["params"] = json!({"count": 4, "life": 1, "motion": still,
            "emit": {"shape": {"surface": {"of": "hall"}}, "bursts": [{"t": 0, "count": 4}]}});
        let height = json!({"target": "items/hall/at/pos/1", "expr": "h + w",
            "vars": {"h": "controls/height/value", "w": "data/wind/value"}});
        let wind =
            json!({"target": "data/wind", "expr": "x", "vars": {"x": "items/vane/at/pos/0"}});
        let apart =
            json!({"target": "items/second/at/pos/1", "follow": {"stagger": {"targets": ["arm"]}}});
        let swing = json!({"target": "assemblies/base/value", "expr": "x", "vars": {"x": "items/crank/at/pos/0"}});
        let sway = json!({"target": "items/second/at/pos/2", "expr": "x", "vars": {"x": "controls/volume/value"}});
        let lean = json!({"target": "placements/hop/influence", "expr": "x", "vars": {"x": "game.lean[1]"}});
        let nudge = json!({"target": "placements/nod.0/influence", "expr": "x", "vars": {"x": "game.lean[1]"}});
        let reach = json!({"owner": "upper", "chain": ["upper", "arm", "hand"], "target": "crank", "bend": 1});
        let one_step = json!({"steps": [{"step": 0}]});
        let slide = |of: &str| {
            json!({"target": format!("items/{of}/at/pos/0"), "type": "f32",
            "keys": {"k0": {"t": "0s", "value": 0, "interp": "hold"}}})
        };
        let hop = json!({"clip": "rise", "slots": {"it": "hall"}, "start_on": {"on": "bell.occurrences"}});
        let sections = json!({
            "controls": {"height": {"default": 0}, "volume": {"default": 0},
                "act": {"stages": {"one": {}, "two": {}}}},
            "data": {"wind": {"value": 0}},
            "match.me": 1,
            "lens": {"block": "code#line:1", "at": [0, 0]},
            "script": {"spoken": {"hello": [0, 10]}, "voice": "low"},
            "cue_align": {"beat": {"cue": "hit"}},
            "function_tables": {"curve": {"y": [0, 1]}},
            "markers": {"high": {"kind": "stage", "t": {"first": {"vars": {"y": "items/kite/at/pos/1"}}}}},
            "assemblies": {"arm": {"parent": "base"}, "base": {}},
            "drivers": {"lift": height, "blow": wind, "swing": swing, "sway": sway,
                "lean": lean, "nudge": nudge},
            "constraints": {"reach": reach},
            "channels": {"own": slide("hall"), "carrier": slide("vane"), "crank": slide("crank"),
                "climb": slide("kite"), "other": slide("second"), "apart": apart},
            "placements": {"hop": hop},
            "time_remaps": {"slow": {"target": "hop", "map": {"logic": {"rate": "game.speed"}}}},
            "arrays": {"rig.cloth.positions": {"skin": {"item": "hall", "as": "vertices"}},
                "game.speed": one_step, "game.lean": one_step, "game.score": one_step,
                "bell.count": one_step},
            "occurrences": {"bell.occurrences": [], "gong.occurrences": []},
            "track": [],
        });
        let look = look_for_places(&landing);
        let key_after = |plain: &Value, changes: &[(&str, Value)]| {
            let scene = evaluate(plain, 0, &look, &mut Labels::new()).expect("scene");
            let p = item::prepare(plain, &scene, "first").expect("first");
            let mut doc = plain.clone();
            for (section, value) in entries_in(Some(&sections)) {
                doc[section.as_str()] = value.clone();
            }
            doc["items"]["hall"]["skin"] = json!({"positions": [[0, 0, 0]]});
            doc["items"]["hall"]["parent"] = json!("arm");
            doc["items"]["poster"] =
                json!({"kind": "inset@1", "params": {"face": "hall#top", "recess": 0}});
            doc["items"]["game"] = json!({"kind": "logic@1", "params": {"program": "0"}});
            doc["items"]["stage"] =
                json!({"kind": "mark.box@1", "params": {"size": {"array": "game.score"}}});
            let placed = json!([{"clip": "rise", "slots": {"it": "hall"}}]);
            doc["items"]["nod"] = json!({"kind": "anim.layer@1",
                "params": {"target": "cam", "order": "a", "influence": 0, "placements": placed}});
            doc["items"]["doze"] = json!({"kind": "anim.layer@1",
                "params": {"target": "hall", "order": "b", "influence": 0, "mute": true, "placements": []}});
            for (path, value) in changes {
                *doc.pointer_mut(path).expect("a place in the document") = value.clone();
            }
            let inputs = p.inputs(&doc, &scene, 1, Planted::default(), None);
            super::key(&inputs, &p.spec)
        };
        let rung = json!([{"t": 0, "kind": "hit"}]);
        let picked = |control: &str| json!([{"t": 0, "control": control, "value": 1, "seq": 1}]);
        let before = key_after(&leaving, &[]);
        for (path, value, kept) in [
            ("/items/cam/params/position", json!([5, 20, 60]), true),
            ("/items/hall/skin/positions", json!([[0, 1, 0]]), true),
            ("/channels/other/keys/k0/value", json!(1), true),
            ("/channels/own/keys/k0/value", json!(1), false),
            ("/channels/carrier/keys/k0/value", json!(1), false),
            ("/channels/crank/keys/k0/value", json!(1), false),
            ("/channels/apart/follow/stagger/targets", json!([]), false),
            ("/data/wind/value", json!(1), false),
            ("/match.me", json!(2), false),
            ("/lens/block", json!("code#line:2"), false),
            ("/lens/at", json!([1, 1]), true),
            ("/script/spoken/hello/1", json!(20), false),
            ("/script/voice", json!("high"), true),
            ("/cue_align/beat/cue", json!("miss"), false),
            ("/function_tables/curve/y/1", json!(2), false),
            ("/channels/climb/keys/k0/value", json!(1), false),
            ("/drivers/lean/expr", json!("x * 2"), false),
            ("/constraints/reach/bend", json!(-1), false),
            ("/drivers/nudge/expr", json!("x * 2"), false),
            ("/items/nod/params/influence", json!(1), false),
            ("/items/doze/params/influence", json!(1), true),
            ("/items/doze/params/mute", json!(false), false),
            ("/items/game/params/program", json!("1"), false),
            ("/arrays/game.speed/steps/0/step", json!(1), false),
            ("/arrays/game.lean/steps/0/step", json!(1), false),
            ("/arrays/game.score/steps/0/step", json!(1), true),
            ("/arrays/bell.count/steps/0/step", json!(1), true),
            ("/items/poster/params/recess", json!(1), false),
            ("/controls/volume/default", json!(1), true),
            ("/controls/height/default", json!(1), false),
            ("/controls/act/stages/one", json!({"set": {}}), false),
            ("/occurrences/gong.occurrences", rung.clone(), true),
            ("/track", picked("volume"), true),
            ("/occurrences/bell.occurrences", rung, false),
            ("/track", picked("height"), false),
            ("/track", picked("act"), false),
            ("/track", json!([{"t": 0, "present": {"p1": true}}]), false),
            ("/items/hall/at/pos/0", json!(1), false),
        ] {
            let after = key_after(&leaving, &[(path, value.clone())]);
            assert_eq!(before == after, kept, "{path} becomes {value}");
        }
        let unread = vec![("/drivers", json!({}))];
        let rate = vec![("/drivers/lift/vars/w", json!("channels/other.rate"))];
        let replay = json!({"replay": {"on": "bell.occurrences"}});
        let replay = vec![
            ("/time_remaps/slow/map", replay),
            ("/track", picked("volume")),
        ];
        let mut scrolls = replay.clone();
        scrolls.push(("/controls/volume", json!({"kind": "scroll"})));
        let mut of_the_view = replay.clone();
        of_the_view.push(("/controls/volume", json!({"default": 0, "class": "view"})));
        let on_an_instance = vec![
            ("/time_remaps/slow/target", json!("city.tower")),
            ("/items/hall/parent", json!("city.tower.wall")),
        ];
        let numbers = [json!(0), json!(1)];
        let kinds = [json!("scroll"), json!("slider")];
        for (given, path, values, kept) in [
            (unread, "/data/wind/value", &numbers, true),
            (rate, "/channels/other/keys/k0/value", &numbers, false),
            (replay.clone(), "/track/0/t", &numbers, false),
            (replay, "/controls/volume/default", &numbers, true),
            (scrolls.clone(), "/track/0/t", &numbers, true),
            (scrolls, "/controls/volume/kind", &kinds, false),
            (of_the_view, "/track/0/t", &numbers, true),
            (
                on_an_instance,
                "/arrays/game.speed/steps/0/step",
                &numbers,
                false,
            ),
        ] {
            let [before, after] = values.clone().map(|value| {
                let mut changes = given.clone();
                changes.push((path, value));
                key_after(&leaving, &changes)
            });
            assert_eq!(before == after, kept, "{path} after {given:?}");
        }
        let landed = |x: f64| {
            key_after(
                &landing,
                &[("/items/cam/params/position", json!([x, 20, 60]))],
            )
        };
        assert_eq!(landed(5.0), landed(0.0), "the camera moves over a landing");
        let on = |x: f64| key_after(&landing, &[("/items/hall/at/pos/0", json!(x))]);
        assert_ne!(on(1.0), on(0.0), "what is landed on moves");
    }
}
