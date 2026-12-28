//! #449: particles@1 items that use a closed-form field (emit regions, bursts, bounces, kill,
//! turbulence, landing), baked once per content key from the document and its evaluated scene
//! (deep_canvas_effects::particles::bake), then each frame packed into the closed-form kernel's
//! uniform and drawn as the shipped graph's items are; and #508's film effects, whose particles,
//! footprints and hazes join a frame's settings here. Every host of a 3D frame reads them (#1719).

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

use deep_canvas_effects::particles::bake;
use deep_canvas_effects::particles::draws::Draws;
use deep_canvas_effects::particles::eval::{self, Baked};
use deep_canvas_effects::particles::item;
use deep_canvas_effects::particles::pack::{self, Tables};
use deep_canvas_effects::particles::{self as closed, bounds, rule, spec::Refusal, Planted};
use deep_canvas_scene3d::geom::cross;
use deep_canvas_scene3d::scene::{Other, Scene};
use serde_json::{json, Map, Value};

use crate::docops::item_seed;
use crate::frame::Settings;
use crate::scene::{effect_seed, Seeding};

/// What a frame's host adds to its particles: nothing, or a proof surface's planted programs and
/// its report on each item.
pub trait Host {
    fn plants(&self) -> Planted {
        Planted::default()
    }
    /// The closed-form kernel's flag word.
    fn flags(&self) -> u32 {
        0
    }
    /// Whether an item whose closed-form bounds lie outside the view is culled.
    fn culls(&self) -> bool {
        true
    }
    /// The bake `o` draws at `t` (s) with, from the one it has.
    fn held(&mut self, held: Held, _scene: &Scene, _o: &Other, _t: f64) -> Held {
        held
    }
    /// An item readied, with its bake, the surface it follows and its ribbon.
    fn readied(
        &mut self,
        _id: &str,
        _b: &Baked,
        _now: Option<&[[f64; 3]]>,
        _draws: &Draws,
        _culled: bool,
    ) {
    }
}

pub fn drawn(id: &str, params: &Value, plants: Planted) -> Result<Draws, Refusal> {
    let mut draws = closed::draws::read(id, params)?;
    if let (Some(hz), Some(m)) = (plants.stretch_frame_hz, draws.mesh.as_mut()) {
        m.stretch = m.stretch.map(|_| 1.0 / f64::from(hz));
    }
    Ok(draws)
}

/// A host with nothing to add.
pub struct Plain;

impl Host for Plain {}

/// #508: a plume's and an airflow's particles follow their effect's params as evaluated at t, so
/// a driver on a reach, a heat or a speed moves them: each particles item `effect::lower` wrote
/// takes the params its effect's evaluated params lower to (an airflow's paths read from `doc`).
/// The bake, the draw, the footprint and the readings all read them from the scene. A driven
/// value out of its range refuses the frame as view3d refuses such a document, naming the field.
pub fn follow_effects(scene: &mut Scene, doc: &Value) -> Result<(), Value> {
    use deep_canvas_effects::effect;
    let mut items = Map::new();
    let mut broken = Vec::new();
    for o in scene.others.iter().filter(|o| o.kind == "effect@1") {
        let mut item = doc["items"][&o.id].clone();
        item["params"] = o.params.clone();
        broken.extend(effect::item_issues(doc, &o.id, &item));
        let paths: Vec<&str> = o.params["airflow"]["paths"]
            .as_array()
            .map_or(Vec::new(), |a| a.iter().filter_map(Value::as_str).collect());
        if effect::kind_of(&item).is_none() || paths.iter().any(|c| doc["items"].get(c).is_none()) {
            continue;
        }
        for c in paths {
            items.insert(c.to_string(), doc["items"][c].clone());
        }
        items.insert(o.id.clone(), item);
    }
    if !broken.is_empty() {
        return Err(json!({"code": "refused", "issues": broken}));
    }
    if items.is_empty() {
        return Ok(());
    }
    let mut lowered = json!({ "items": items });
    effect::lower(&mut lowered);
    for o in scene.others.iter_mut().filter(|o| o.kind == "particles@1") {
        if let Some(d) = lowered["items"]
            .get(&o.id)
            .filter(|d| d.get("lowered").is_some())
        {
            o.params = d["params"].clone();
        }
    }
    Ok(())
}

/// Vertices as the kernel's `now` buffer reads them.
pub fn flat(v: Option<&[[f64; 3]]>) -> Vec<f32> {
    v.into_iter()
        .flatten()
        .flatten()
        .map(|x| *x as f32)
        .collect()
}

/// A bake and its packed tables.
pub type Held = Arc<(Baked, Tables)>;

/// Bakes kept by content key, so a frame packs only its uniform.
// cache: entries 16, bytes 16 bakes with their packed tables
static BAKED: Mutex<Recent<Held>> = Mutex::new(Recent(Vec::new()));

/// At most this many bakes are kept.
const KEPT: usize = 16;

struct Recent<T>(Vec<(String, T)>);

impl<T: Clone> Recent<T> {
    fn get(&mut self, key: &str) -> Option<T> {
        let at = self.0.iter().position(|(kept, _)| kept == key)?;
        self.0[at..].rotate_left(1);
        self.0.last().map(|(_, held)| held.clone())
    }

    fn keep(&mut self, key: String, held: T) {
        if self.0.len() >= KEPT {
            self.0.remove(0);
        }
        self.0.push((key, held));
    }
}

/// #265: each world-space emitter's anchors, by item, anchor, span and document hash.
// cache: entries 16, bytes 16 anchor lists
static ANCHORS: Mutex<Recent<eval::Anchors>> = Mutex::new(Recent(Vec::new()));

/// Item `id`'s bake: kept, or baked now with every particles item it bursts at baked first; a
/// chain of `emit.on.particles` that comes back to an item is refused, naming its items. The
/// orchestration is the effects crate's (#2485, `particles::item`); this keeps bakes by key.
pub fn baked(
    doc: &Value,
    scene: &Scene,
    id: &str,
    seed: u32,
    plants: Planted,
    chain: &mut Vec<String>,
) -> Result<Held, Refusal> {
    baked_with_key(doc, scene, id, seed, plants, chain).map(|(_, held)| held)
}

fn baked_with_key(
    doc: &Value,
    scene: &Scene,
    id: &str,
    seed: u32,
    plants: Planted,
    chain: &mut Vec<String>,
) -> Result<(String, Held), Refusal> {
    item::cycle(chain, id)?;
    let p = item::prepare(doc, scene, id)?;
    chain.push(id.to_string());
    let doc_seed = deep_canvas::document::seed(doc);
    let (parent_key, parent) = match p.parent {
        Some(pid) => Some(baked_with_key(
            doc,
            scene,
            pid,
            item_seed(doc_seed, pid),
            plants,
            chain,
        )?),
        None => None,
    }
    .unzip();
    chain.pop();
    let inputs = p.inputs(doc, scene, seed, plants, parent.as_ref().map(|h| &h.0));
    let key = format!(
        "{}{:?}{}{}",
        bake::key(&inputs, &p.spec),
        plants,
        p.moved,
        parent_key.unwrap_or_default()
    );
    if let Some(h) = BAKED.lock().unwrap_or_else(|e| e.into_inner()).get(&key) {
        return Ok((key, h));
    }
    let (span, moved) = (p.emits(), &p.moved);
    let b = item::finish(&inputs, &p, &mut |anchor| {
        // #265: the anchors are the document's, whatever frame asks: kept by its hash, so a
        // moving anchor that rekeys the bake each frame never reads its buckets again.
        let kept = format!("{id}#{anchor}#{span}#{moved}");
        let held = ANCHORS.lock().unwrap_or_else(|e| e.into_inner()).get(&kept);
        if let Some(a) = held {
            return Ok(a);
        }
        let a = item::anchors(doc, id, anchor, span)?;
        let mut all = ANCHORS.lock().unwrap_or_else(|e| e.into_inner());
        all.keep(kept, a.clone());
        Ok(a)
    })?;
    let tables = pack::tables(&b);
    let held: Held = Arc::new((b, tables));
    let mut kept = BAKED.lock().unwrap_or_else(|e| e.into_inner());
    kept.keep(key.clone(), held.clone());
    Ok((key, held))
}

/// Whether `bx`, grown by `reach` m and by `pad` px across the view, lies wholly outside what
/// the camera draws: past one side of the view or behind the eye, where the draw hides a
/// particle (particles.wgsl). Clip coordinates are linear in world ones, so a box all of whose
/// corners lie past one such plane lies past it whole.
fn outside(scene: &Scene, bx: [[f64; 3]; 2], reach: f64, pad: f64) -> bool {
    let camera = scene.camera.flat();
    let m = camera.clip(deep_canvas_scene3d::scene::Depth::Reversed);
    let [w, h] = camera.size;
    let pad = pad * scene.camera.mapping.widening();
    let (kx, ky) = (1.0 + 2.0 * pad / w.max(1.0), 1.0 + 2.0 * pad / h.max(1.0));
    // Each corner's clip x, y and w.
    let corners: Vec<[f64; 3]> = (0..8)
        .map(|c: usize| {
            let p = [0, 1, 2].map(|k| {
                if c >> k & 1 == 1 {
                    bx[1][k] + reach
                } else {
                    bx[0][k] - reach
                }
            });
            [0, 1, 3].map(|r| m[r][0] * p[0] + m[r][1] * p[1] + m[r][2] * p[2] + m[r][3])
        })
        .collect();
    let all = |f: &dyn Fn(&[f64; 3]) -> bool| corners.iter().all(f);
    all(&|c| c[2] <= 0.0)
        || all(&|c| c[0] > kx * c[2])
        || all(&|c| -c[0] > kx * c[2])
        || all(&|c| c[1] > ky * c[2])
        || all(&|c| -c[1] > ky * c[2])
}

fn slowed(doc: &Value, item: &str, t: f64) -> Option<f64> {
    let flicks = deep_canvas::grammar::FLICKS_PER_SECOND as f64;
    let at = (t * flicks).round() as i64;
    let own = deep_canvas_motion::remap::item_time(doc, item, at);
    (own != at).then_some(own as f64 / flicks)
}

/// Readies a frame's particles at `t`: every closed-form item in `settings` gets its frame's
/// words (the rest keep the shipped graph), and an item whose closed-form bounds, grown by its
/// sprites' size, lie outside the view is culled: neither dispatched nor drawn, unless `host`
/// culls nothing.
pub fn frame(
    settings: &mut Settings,
    doc: &Value,
    scene: &Scene,
    t: f64,
    host: &mut dyn Host,
) -> Result<(), Refusal> {
    let (plants, flags) = (host.plants(), host.flags());
    let mut kept = Vec::new();
    for mut sp in std::mem::take(&mut settings.sparks) {
        // #853: a stepped item's draw reads its own operator's rows, never a closed form.
        let closed_form = |o: &&Other| o.id == sp.item && sp.rows.is_none();
        let Some(o) = scene.others.iter().find(closed_form) else {
            kept.push(sp);
            continue;
        };
        let extended = closed::extended(&o.params);
        sp.local = slowed(doc, &sp.item, t);
        let t = sp.local.unwrap_or(t);
        // A closed-form item's bake refuses the frame; a shipped-graph item it can't read is
        // drawn without culling, as before.
        let held = match baked(doc, scene, &sp.item, sp.seed, plants, &mut Vec::new()) {
            Ok(h) => Some(host.held(h, scene, o, t)),
            Err(r) if extended => return Err(r),
            Err(_) => None,
        };
        let mut culled = false;
        let now = held
            .as_ref()
            .and_then(|h| h.0.surface.as_ref().filter(|_| h.0.spec.follow))
            .map(|sf| sf.now(scene, t));
        // #450: a ribbon's rows back along its length, one dispatch a segment end.
        let draws = drawn(&sp.item, &o.params, plants)?;
        let ribbon = draws.ribbon;
        if let Some(h) = &held {
            let (b, tables) = &**h;
            let now = now.as_deref();
            if extended {
                sp.count = b.spec.count;
                let uniforms = match &ribbon {
                    Some(r) => pack::ribbon(b, r, t, tables, flags, true),
                    None => vec![pack::uniform(b, t, tables, flags)],
                };
                sp.ribbon = ribbon
                    .as_ref()
                    .map(|r| (r.segments, r.width, r.taper, r.fade));
                // Its rows draw as a ribbon's quads, never as sprites (particles.wgsl: kind 4).
                if sp.ribbon.is_some() {
                    sp.draw = 4;
                }
                sp.closed = Some((uniforms, tables.words.clone(), flat(now)));
            }
            if host.culls() {
                let pad = 0.5 * sp.size[0].max(sp.size[1]).max(1.0) * sp.size_px + 2.0;
                // A streak reaches a 30th of a second ahead, a ribbon its length behind (#450).
                let reach = match (&ribbon, sp.draw) {
                    (Some(r), _) => {
                        bounds::speed(b, t).max(bounds::speed(b, t - r.length)) * r.length
                    }
                    (None, 3) => bounds::speed(b, t) / 30.0,
                    _ => 0.0,
                };
                culled = bounds::bounds(b, t).is_none_or(|bx| outside(scene, bx, reach, pad));
            }
            host.readied(&sp.item, b, now, &draws, culled);
        }
        // A mesh draw's particles draw as its instancer's elements (#450), never as sprites.
        if !culled && draws.mesh.is_none() {
            kept.push(sp);
        }
    }
    settings.sparks = kept;
    Ok(())
}

/// #508: the rect (px, x0 y0 x1 y1) holding a projected world box grown by `pad` px, clamped to
/// the frame; the whole frame when a corner is behind the eye; `None` when it's empty.
fn rect_of(
    cam: &deep_canvas_scene3d::scene::Camera,
    corners: &[[f64; 3]],
    pad: f64,
) -> Option<[f64; 4]> {
    let [w, h] = cam.size;
    let projected: Option<Vec<[f64; 3]>> = corners.iter().map(|c| cam.project(*c)).collect();
    let r = match projected.filter(|_| !cam.mapping.bends()) {
        Some(c) => {
            let (xs, ys) = (c.iter().map(|p| p[0]), c.iter().map(|p| p[1]));
            [
                xs.clone().fold(f64::INFINITY, f64::min) - pad,
                ys.clone().fold(f64::INFINITY, f64::min) - pad,
                xs.fold(f64::NEG_INFINITY, f64::max) + pad,
                ys.fold(f64::NEG_INFINITY, f64::max) + pad,
            ]
        }
        None => [0.0, 0.0, w, h],
    };
    let r = [
        r[0].floor().clamp(0.0, w),
        r[1].floor().clamp(0.0, h),
        r[2].ceil().clamp(0.0, w),
        r[3].ceil().clamp(0.0, h),
    ];
    (r[2] > r[0] && r[3] > r[1]).then_some(r)
}

/// A box's eight corners.
fn corners_of([lo, hi]: [[f64; 3]; 2]) -> Vec<[f64; 3]> {
    (0..8usize)
        .map(|c| [0, 1, 2].map(|k| if c >> k & 1 == 1 { hi[k] } else { lo[k] }))
        .collect()
}

fn unit(a: [f64; 3]) -> [f64; 3] {
    let l = deep_canvas::ops::sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]).max(1e-12);
    a.map(|x| x / l)
}

fn union(a: Option<[f64; 4]>, b: [f64; 4]) -> [f64; 4] {
    a.map_or(b, |a| {
        [
            a[0].min(b[0]),
            a[1].min(b[1]),
            a[2].max(b[2]),
            a[3].max(b[3]),
        ]
    })
}

/// #508: each film effect's screen footprint this frame (Surfaces this job invents, 5), by item:
/// the rect (px) holding everything it draws or displaces. A plume's or an airflow's is its
/// particles' closed-form bounds at `t` projected and grown by their sprites' size; a wave
/// field's its disc of `radius` on its plane; an arc's its ends' box grown by its jitter and its
/// glow's reach. Each plume with a haze adds the haze over its footprint to `settings`, with its
/// cell (its `scale` in px at the bounds' centre) and its flow (the plume's speed along its axis
/// on screen, px/s). An effect that draws nothing in view this frame has no footprint.
pub fn effects(
    settings: &mut Settings,
    doc: &Value,
    scene: &Scene,
    t: f64,
    plants: Planted,
    seeding: Seeding,
) -> Result<Map<String, Value>, Refusal> {
    use deep_canvas_effects::effect;
    let cam = &scene.camera;
    let doc_seed = deep_canvas::document::seed(doc);
    let mut out = Map::new();
    let effects = scene.others.iter().filter(|o| o.kind == "effect@1");
    for o in effects.filter(|o| cam.draws(&o.id)) {
        let Some(kind) = o.params["kind"]
            .as_str()
            .filter(|k| effect::KINDS.contains(k))
        else {
            continue;
        };
        let p = &o.params;
        let n = |f: &str| effect::num(p, kind, f);
        let mut rect = None;
        let mut centre = None;
        match kind {
            "plume" | "airflow" => {
                for sp in settings
                    .sparks
                    .iter()
                    .filter(|s| s.effect.as_deref() == Some(&o.id))
                {
                    let pad = 0.5 * sp.size[0].max(sp.size[1]).max(1.0) * sp.size_px + 2.0;
                    let held = baked(doc, scene, &sp.item, sp.seed, plants, &mut Vec::new())?;
                    let Some(bx) = bounds::bounds(&held.0, t) else {
                        continue;
                    };
                    centre = Some([0, 1, 2].map(|k| 0.5 * (bx[0][k] + bx[1][k])));
                    if let Some(r) = rect_of(cam, &corners_of(bx), pad) {
                        rect = Some(union(rect, r));
                    }
                }
            }
            "wave_field" | "arc" => {
                let Some(e) = settings.emits.iter().find(|e| e.item == o.id) else {
                    continue;
                };
                let v3 = |k: &str| -> [f64; 3] {
                    let v = &e.params[k];
                    [0, 1, 2].map(|i| v[i].as_f64().unwrap_or(0.0))
                };
                if kind == "wave_field" {
                    let (c, a, r) = (v3("wave.point"), v3("wave.normal"), n("radius"));
                    // Two directions across the axis.
                    let other = if a[0].abs() < 0.9 {
                        [1.0, 0.0, 0.0]
                    } else {
                        [0.0, 1.0, 0.0]
                    };
                    let u = unit(cross(a, other));
                    let w = cross(a, u);
                    let disc: Vec<[f64; 3]> = [(1.0, 1.0), (1.0, -1.0), (-1.0, 1.0), (-1.0, -1.0)]
                        .iter()
                        .map(|(i, j)| [0, 1, 2].map(|k| c[k] + r * (i * u[k] + j * w[k])))
                        .collect();
                    rect = rect_of(cam, &disc, 2.0);
                } else {
                    let reach = n("jitter") + 4.0 * n("width") + 2.0;
                    rect = rect_of(cam, &[v3("arc.from"), v3("arc.to")], reach);
                }
            }
            _ => {}
        }
        let Some(rect) = rect else {
            continue;
        };
        if let (true, Some(centre)) = (kind == "plume" && n("haze/strength") > 0.0, centre) {
            let at = cam.project(centre);
            let px_per_m = at.map_or(1.0, |q| cam.shown_px_per_m(q));
            let a = effect::axis(&p["axis"]);
            let speed = n("reach") / effect::PLUME_LIFE;
            let ahead = cam.project([0, 1, 2].map(|k| centre[k] + a[k] * speed));
            let flow = match (at, ahead) {
                (Some(q), Some(r)) => [r[0] - q[0], r[1] - q[1]],
                _ => [0.0, 0.0],
            };
            settings.hazes.push(crate::frame::Haze {
                item: o.id.clone(),
                params: BTreeMap::from([
                    ("haze.strength".to_string(), json!(n("haze/strength"))),
                    (
                        "haze.cell".to_string(),
                        json!((n("haze/scale") * px_per_m).max(1.0)),
                    ),
                    ("haze.flow".to_string(), json!(flow)),
                    ("haze.rect".to_string(), json!(rect)),
                ]),
                seed: effect_seed(doc_seed, o, seeding),
            });
        }
        out.insert(o.id.clone(), json!({"box": rect}));
    }
    Ok(out)
}

/// #450: the document with each `draw: mesh` particles item's live particles at `t` (s) as the
/// columns of an instancer of its prototypes, `<item>_mesh`, in the item's layer and order: its
/// rows each live particle's slot, place, rotation and scale from the f64 closed form. `None`
/// when no item draws meshes, so the scene drawn first stands.
pub fn meshes(
    doc: &Value,
    written: &Value,
    scene: &Scene,
    t: f64,
    plants: Planted,
) -> Result<Option<Value>, Refusal> {
    let doc_seed = deep_canvas::document::seed(doc);
    let mut out: Option<Value> = None;
    let mut own = None;
    for (id, item) in rule::items(doc) {
        let Some(m) = drawn(id, &item["params"], plants)?.mesh else {
            continue;
        };
        let t = slowed(doc, id, t).unwrap_or(t);
        let held = baked(
            own.get_or_insert_with(|| closed::surface::as_written(doc, written)),
            scene,
            id,
            item_seed(doc_seed, id),
            plants,
            &mut Vec::new(),
        )?;
        let b = &held.0;
        let now = b
            .surface
            .as_ref()
            .filter(|_| b.spec.follow)
            .map(|sf| sf.now(scene, t));
        let rows: Vec<(u32, closed::draws::Instance)> = (0..b.spec.count)
            .filter_map(|e| Some((e, closed::draws::instance(b, &m, e, t, now.as_deref())?)))
            .collect();
        let col = |f: &dyn Fn(&closed::draws::Instance) -> Value| {
            rows.iter().map(|(_, i)| f(i)).collect::<Vec<_>>()
        };
        let scaled = |i: &closed::draws::Instance| match m.stretch {
            Some(_) => json!([i.scale, i.scale, i.scale * i.lengthened]),
            None => json!(i.scale),
        };
        let instancer = json!({"id": format!("{id}_mesh"), "kind": "instance@1", "layer": item["layer"], "order": item["order"],
            "params": {"of": m.of, "ids": rows.iter().map(|(e, _)| e).collect::<Vec<_>>(), "pos": col(&|i| json!(i.pos)),
                       "rot": col(&|i| json!(i.rot)), "scale": col(&scaled), "proto": col(&|i| json!(i.proto))}});
        let fed = out.get_or_insert_with(|| doc.clone());
        fed["items"][format!("{id}_mesh")] = instancer;
    }
    Ok(out)
}

pub const NORMALS_BY_SCALE: &str = "stretch_normals_by_scale";

pub fn normals_by_scale(scene: &mut Scene, fed: &Value) {
    let instancers = fed["items"].as_object().into_iter().flatten();
    for (id, item) in
        instancers.filter(|(id, v)| v["kind"] == "instance@1" && id.ends_with("_mesh"))
    {
        let p = &item["params"];
        let rows = p["ids"].as_array().map_or(0, Vec::len);
        for row in 0..rows {
            let number = |column: &str, k: usize| p[column][row][k].as_f64();
            let (Some(wide), Some(long)) = (number("scale", 0), number("scale", 2)) else {
                continue;
            };
            let Some([x, y, z, w]) = [0, 1, 2, 3]
                .map(|k| number("rot", k))
                .into_iter()
                .collect::<Option<Vec<f64>>>()
                .and_then(|q| <[f64; 4]>::try_from(q).ok())
            else {
                continue;
            };
            let along = [
                2.0 * (x * z + y * w),
                2.0 * (y * z - x * w),
                1.0 - 2.0 * (x * x + y * y),
            ];
            let more = (long / wide) * (long / wide) - 1.0;
            let own = format!("{id}#{}", p["ids"][row]);
            let part = format!("{own}#");
            let drawn = scene.layers.iter_mut().flat_map(|l| l.solids.iter_mut());
            for solid in drawn.filter(|s| s.id == own || s.id.starts_with(&part)) {
                let Some(mesh) = solid.mesh.as_deref() else {
                    continue;
                };
                let m = solid.model;
                let column = |c: usize| [m[0][c], m[1][c], m[2][c]];
                let rows_of = [0, 1, 2].map(|r| [m[r][0], m[r][1], m[r][2]]);
                let cofactors = [
                    cross(rows_of[1], rows_of[2]),
                    cross(rows_of[2], rows_of[0]),
                    cross(rows_of[0], rows_of[1]),
                ];
                let mirrored = dot3(rows_of[0], cofactors[0]) < 0.0;
                let mut skewed = mesh.clone();
                for n in &mut skewed.normals {
                    let world = [0, 1, 2].map(|r| dot3(cofactors[r], *n));
                    let pushed = dot3(along, world) * more;
                    let stretched = [0, 1, 2].map(|k| world[k] + along[k] * pushed);
                    let back = [0, 1, 2].map(|c| dot3(column(c), stretched));
                    *n = unit(if mirrored { back.map(|v| -v) } else { back });
                }
                let mut h = deep_canvas::schedule::Hasher::new("scene3d.mesh");
                h.bytes(&deep_canvas::schedule::Canonical::canonical_bytes(&skewed));
                let key = h.finish().0;
                solid.shape = deep_canvas_scene3d::scene::Shape::Built(u64::from_le_bytes([
                    key[0], key[1], key[2], key[3], key[4], key[5], key[6], key[7],
                ]));
                solid.mesh = Some(Arc::new(skewed));
            }
        }
    }
}

fn dot3(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

#[cfg(test)]
mod tests {
    use super::*;
    use deep_canvas::document::entries_in;
    use deep_canvas::grammar::FLICKS_PER_SECOND;
    use deep_canvas_scene3d::scene::{evaluate, Labels};

    #[test]
    fn what_is_still_drawn_stays_kept_while_others_come_and_go() {
        let mut kept = Recent(Vec::new());
        kept.keep("still drawn".into(), 0);
        for other in 1..=3 * KEPT {
            kept.keep(other.to_string(), other);
            assert_eq!(kept.get("still drawn"), Some(0), "after {other} others");
        }
        assert_eq!(kept.0.len(), KEPT);
        assert_eq!(kept.get("1"), None);
    }

    fn glints_at_moving_embers(embers_stop: &str) -> Value {
        let still = json!({"ballistic": {"velocity": [0, 0, 0], "gravity": [0, 0, 0], "drag": 0}});
        json!({
            "format": 1, "profile": "scene", "size": [320, 240], "camera": "cam", "seed": 7,
            "transport": {"span": "3s"},
            "channels": {
                "carry": {"target": "items/embers/at/pos/0", "type": "f32", "keys": {
                    "k0": {"t": "0s", "value": 0, "interp": "linear"},
                    "k1": {"t": "2s", "value": 2, "interp": "linear"}}},
                "stop": {"target": "items/embers/params/emit/rate", "type": "f32", "keys": {
                    "k0": {"t": "0s", "value": 4, "interp": "hold"},
                    "k1": {"t": embers_stop, "value": 0, "interp": "hold"}}}},
            "items": {
                "cam": {"id": "cam", "kind": "camera@1", "params": {"projection": "perspective",
                    "position": [0, 0, 6], "target": [0, 0, 0], "fov": 40}},
                "embers": {"id": "embers", "kind": "particles@1", "at": {"pos": [0, 0, 0]},
                    "params": {"count": 16, "life": 1, "motion": still,
                        "emit": {"shape": "point", "rate": 4, "span": 3}}},
                "glints": {"id": "glints", "kind": "particles@1", "at": {"pos": [0, 0, 0]},
                    "params": {"count": 64, "life": 1, "motion": still,
                        "emit": {"shape": "point",
                            "on": {"particles": "embers", "at": "birth", "count": 3}}}}}})
    }

    fn drawn_with(doc: &Value, id: &str, t: i64) -> Held {
        let look = closed::look_for_places(doc);
        let scene = evaluate(doc, t, &look, &mut Labels::new()).expect("scene");
        let seed = item_seed(deep_canvas::document::seed(doc), id);
        baked(doc, &scene, id, seed, Planted::default(), &mut Vec::new()).expect("bake")
    }

    #[test]
    fn an_edit_to_when_an_items_rate_stops_changes_how_many_particles_it_draws_with() {
        let born = |stop: &str| {
            let held = drawn_with(&glints_at_moving_embers(stop), "embers", 0);
            eval::records(&held.0, 3.0).len()
        };
        assert_eq!([born("1s"), born("2s")], [4, 8]);
    }

    #[test]
    fn a_burst_at_another_items_births_comes_where_that_item_is_in_the_frame_drawn() {
        let doc = glints_at_moving_embers("1s");
        let first_burst = |t: i64| {
            let held = drawn_with(&doc, "glints", t);
            held.0.bursts.as_ref().expect("bursts").rows[0].point[0]
        };
        assert_eq!([first_burst(0), first_burst(FLICKS_PER_SECOND)], [0.0, 1.0]);
    }

    fn filings_off(of: &str, items: Value, sections: Value) -> Value {
        let mut doc = json!({
            "format": 1, "profile": "scene", "size": [320, 240], "camera": "cam", "seed": 7,
            "transport": {"span": "2s"},
            "items": {
                "cam": {"kind": "camera@1", "params": {"projection": "perspective",
                    "position": [0, 0, 6], "target": [0, 0, 0], "fov": 40}},
                "filings": {"kind": "particles@1", "at": {"pos": [0, 0, 0]},
                    "params": {"count": 256, "life": 1,
                        "motion": {"ballistic": {"velocity": [0, 0, 0], "gravity": [0, 0, 0], "drag": 0}},
                        "emit": {"shape": {"surface": {"of": of}},
                            "bursts": [{"t": "60f", "count": 256}]}}}}});
        for (name, section) in entries_in(Some(&sections)) {
            doc[name.as_str()] = section.clone();
        }
        for (id, item) in entries_in(Some(&items)) {
            doc["items"][id.as_str()] = item.clone();
        }
        for (id, item) in doc["items"].as_object_mut().expect("items") {
            item["id"] = json!(id);
        }
        doc
    }

    fn block(at: f64, tall: f64) -> Value {
        json!({"kind": "mark.box@1", "at": {"pos": [at, 0, 0]},
            "params": {"size": [0.8, tall, 0.8], "paint": {"fill": {"role": "block"}}}})
    }

    fn farthest(doc: &Value) -> [f64; 2] {
        let held = drawn_with(doc, "filings", 0);
        let born = (0..256).map(|k| eval::state(&held.0, k, 1.0).expect("live").pos);
        let far = born.fold([0.0_f64; 2], |far, [x, y, _]| {
            [far[0].max(x), far[1].max(y)]
        });
        far.map(f64::round)
    }

    #[test]
    fn an_edit_to_where_a_surface_stands_or_is_carried_moves_where_its_particles_leave_it() {
        let leaves_at = |bench: f64, anvil: f64, bench_rises_to: f64| {
            let mut items = json!({"bench": block(bench, 0.8), "anvil": block(anvil, 0.8)});
            items["anvil"]["parent"] = json!("bench");
            let lift = json!({"target": "items/bench/at/pos/1", "type": "f32", "keys": {
                "k0": {"t": "0s", "value": 0, "interp": "linear"},
                "k1": {"t": "1s", "value": bench_rises_to, "interp": "linear"}}});
            farthest(&filings_off(
                "anvil",
                items,
                json!({"channels": {"lift": lift}}),
            ))
        };
        assert_eq!(
            [
                leaves_at(0.0, 0.0, 0.0),
                leaves_at(0.0, 10.0, 0.0),
                leaves_at(20.0, 10.0, 0.0),
                leaves_at(20.0, 10.0, 5.0)
            ],
            [[0.0, 0.0], [10.0, 0.0], [30.0, 0.0], [30.0, 5.0]]
        );
    }

    #[test]
    fn an_edit_to_what_a_surface_is_built_from_moves_where_its_particles_leave_it() {
        let reaches = |wall: Value, reach: f64| {
            let rail = json!({"kind": "curve@1", "params": {"points": [[0, 0, 0], [reach, 0, 0]], "mode": "linear"}});
            let mut items = json!({"rail": rail, "wall": wall});
            items["wall"]["params"]["paint"] = json!({"fill": {"role": "block"}});
            let controls = json!({"controls": {"reach": {"default": reach}}});
            farthest(&filings_off("wall", items, controls))[0]
        };
        let walls = |reach: f64| {
            let tube =
                |path: Value| json!({"kind": "tube@1", "params": {"path": path, "radius": 0.1}});
            [
                tube(json!([[0, 0, 0], [reach, 0, 0]])),
                tube(json!("rail")),
                json!({"kind": "slab@1", "params": {"size": [0.2, 0.2, 0.2]}, "modifiers": [
                    {"kind": "mod.array@1", "params": {"count": 2, "along": "rail"}}]}),
                formula_wall(),
            ]
        };
        let reached = [1.0, 11.0].map(|reach| walls(reach).map(|wall| reaches(wall, reach)));
        assert_eq!(reached, [[1.0; 4], [11.0; 4]]);
    }

    fn formula_wall() -> Value {
        json!({"kind": "surface@1", "params": {"u": [0, 1], "v": [0, 1], "max": [4, 4],
            "fn": {"x": "u * reach", "y": "0.1 * v", "z": "0"},
            "vars": {"reach": "controls/reach/value"},
            "paint": {"fill": {"role": "block"}}}})
    }

    #[test]
    fn an_edit_to_what_carries_props_drives_or_sets_a_surface_moves_where_its_particles_leave_it() {
        let carried = |by: &str| {
            let group = json!({"kind": "group@1", "params": {}, "at": {"pos": [0, 0, 0]}});
            let mut items = json!({"low": group, "high": group, "anvil": block(0.0, 0.8)});
            items["anvil"]["parent"] = json!(by);
            let lift = json!({"target": "items/high/at/pos/1", "type": "f32", "keys": {
                "k0": {"t": "0s", "value": 0, "interp": "linear"},
                "k1": {"t": "1s", "value": 5, "interp": "linear"}}});
            filings_off("anvil", items, json!({"channels": {"lift": lift}}))
        };
        let propped = |table: f64| {
            let mut items = json!({"table": block(0.0, table), "anvil": block(0.0, 0.8)});
            items["anvil"]["at"]["pos"][1] = json!(4);
            let rest = json!({"owner": "anvil", "kind": "rest_on", "on": "table"});
            filings_off("anvil", items, json!({"constraints": {"rest": rest}}))
        };
        let driven = |lead: f64| {
            let items = json!({"lead": block(lead, 0.8), "anvil": block(0.0, 0.8)});
            let after = json!({"target": "items/anvil/at/pos/0", "expr": "x",
                "vars": {"x": "items/lead/at/pos/0"}});
            filings_off("anvil", items, json!({"drivers": {"after": after}}))
        };
        let set = |picks: Value| {
            let reach =
                json!({"kind": "slider", "class": "document", "range": [0, 20], "default": 1});
            let sections = json!({"controls": {"reach": reach}, "track": picks});
            filings_off("wall", json!({"wall": formula_wall()}), sections)
        };
        let edits = [
            [carried("low"), carried("high")],
            [propped(1.2), propped(5.2)],
            [driven(0.0), driven(10.0)],
            [
                set(json!([])),
                set(json!([{"t": 0, "control": "reach", "value": 11}])),
            ],
        ];
        assert_eq!(
            edits.map(|edit| edit.map(|doc| farthest(&doc))),
            [
                [[0.0, 0.0], [0.0, 5.0]],
                [[0.0, 1.0], [0.0, 3.0]],
                [[0.0, 0.0], [10.0, 0.0]],
                [[1.0, 0.0], [11.0, 0.0]]
            ]
        );
    }

    #[test]
    fn an_edit_to_when_a_surface_is_lifted_moves_where_its_particles_leave_it() {
        let lifted_from = |t: i64| {
            let emits = json!({"ring": {"fields": {}, "max_per_step": 1}});
            let bell = json!({"kind": "logic@1", "params": {"emits": emits}});
            let up = json!({"target": "slot:it/at/pos/1", "type": "f32", "keys": {
                "k0": {"t": "0s", "value": 5, "interp": "linear"}, "k1": {"t": "1s", "value": 5}}});
            let rise = json!({"slots": {"it": {"type": "mark.box@1", "required": true}},
                "span": "1s", "channels": {"up": up}});
            let lift = json!({"clip": "rise", "slots": {"it": "anvil"},
                "start_on": {"on": "bell.occurrences", "policy": "restart"}});
            let rung = json!({"bell.occurrences": [{"t": t, "kind": "ring"}]});
            let sections = json!({"clips": {"rise": rise}, "placements": {"lift": lift},
                "occurrences": rung});
            let items = json!({"anvil": block(0.0, 0.8), "bell": bell});
            farthest(&filings_off("anvil", items, sections))
        };
        let before_the_burst_and_after = [FLICKS_PER_SECOND / 5, FLICKS_PER_SECOND * 3 / 2];
        assert_eq!(
            before_the_burst_and_after.map(lifted_from),
            [[0.0, 5.0], [0.0, 0.0]]
        );
    }

    #[test]
    fn what_a_program_shapes_or_moves_sheds_its_particles_where_each_run_put_it() {
        let after_a_press = |surface: &str, height: f64| {
            let steps = |ty: &str, rows: Vec<Value>| {
                let count = rows.len();
                json!({"type": ty, "count": count, "every": FLICKS_PER_SECOND / 60, "linear": false,
                    "steps": [{"step": 0, "changed": [[0, count]], "values": [[0, rows]]}]})
            };
            let corner = |[x, z]: [i32; 2]| json!([x, height, z]);
            let corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(corner).to_vec();
            let skin = json!({"logic": "weaver", "positions": "points", "item": "sheet"});
            let items = json!({
                "weaver": {"kind": "logic@1", "params": {"reads": ["press"]}},
                "drape": {"kind": "mesh.logic@1", "params": {"skin": skin}},
                "sheet": {"kind": "plate@1", "params": {"grid": [1, 1], "size": [1, 1],
                    "paint": {"fill": {"role": "block"}}}},
                "anvil": block(0.0, 0.8)});
            let sections = json!({
                "arrays": {"weaver.points": steps("vec3", corners), "weaver.lift": steps("f64", vec![json!(height)])},
                "drivers": {"lift": {"target": "items/anvil/at/pos/1", "expr": "h", "vars": {"h": "weaver.lift[0]"}}},
                "controls": {"press": {"kind": "slider", "class": "document", "range": [0, 20], "default": 1}},
                "track": [{"t": 0, "control": "press", "value": height}]});
            farthest(&filings_off(surface, items, sections))[1]
        };
        let heights = [1.0, 11.0];
        let shed_at = |surface: &str| heights.map(|height| after_a_press(surface, height));
        assert_eq!(["sheet", "anvil"].map(shed_at), [heights; 2]);
    }

    #[test]
    fn what_leaves_or_rides_a_hidden_surface_is_where_the_surface_is() {
        let anvil_rising_until_hidden = |hidden: &str| {
            let rise = json!({"target": "items/anvil/at/pos/1", "type": "f32", "keys": {
                "k0": {"t": "0s", "value": 0, "interp": "linear"},
                "k1": {"t": "1s", "value": 10, "interp": "linear"}}});
            let shown = json!({"target": "items/anvil/visible", "type": "bool", "keys": {
                "k0": {"t": "0s", "value": true, "interp": "hold"},
                "k1": {"t": hidden, "value": false, "interp": "hold"}}});
            let items = json!({"anvil": block(0.0, 0.8), "chip": block(0.0, 0.1)});
            let channels = json!({"channels": {"rise": rise, "shown": shown}});
            filings_off("anvil", items, channels)
        };
        let left_at = |hidden: &str| farthest(&anvil_rising_until_hidden(hidden))[1];
        assert_eq!(["30f", "90f"].map(left_at), [10.0, 10.0]);
        let rides_at = |hidden: &str| {
            let mut doc = anvil_rising_until_hidden(hidden);
            doc["items"]["filings"]["params"]["follow"] = json!(true);
            doc["items"]["filings"]["params"]["draw"] = json!({"mesh": {"of": ["chip"]}});
            let look = closed::look_for_places(&doc);
            let t = FLICKS_PER_SECOND * 5 / 4;
            let scene = evaluate(&doc, t, &look, &mut Labels::new()).expect("scene");
            let fed = meshes(&doc, &doc, &scene, 1.25, Planted::default()).expect("meshes");
            let chips = &fed.expect("chips")["items"]["filings_mesh"]["params"]["pos"];
            let heights = chips.as_array().expect("places").iter();
            let highest = heights.fold(0.0_f64, |top, p| top.max(p[1].as_f64().unwrap_or(0.0)));
            highest.round()
        };
        assert_eq!(["30f", "90f"].map(rides_at), [10.0, 10.0]);
    }

    #[test]
    fn an_edit_to_a_surfaces_items_a_frames_length_or_a_prototypes_size_is_drawn_with() {
        let scrap = |id: &str| {
            let sections = json!({"collections": {"scrap": {"members": [id]}}});
            let doc = filings_off("scrap", json!({id: block(0.0, 0.8)}), sections);
            let held = drawn_with(&doc, "filings", 0);
            held.0.surface.as_ref().expect("a surface").members.clone()
        };
        assert_eq!(
            [scrap("anvil"), scrap("twin")],
            ["anvil", "twin"].map(|id| vec![(id.to_string(), 0)])
        );
        let goes_off = |frames_a_second: u32| {
            let sections = json!({"transport": {"span": "2s", "frame_rate": frames_a_second}});
            let mut doc = filings_off("", json!({}), sections);
            doc["items"]["filings"]["params"]["emit"]["shape"] = json!("point");
            let held = drawn_with(&doc, "filings", 0);
            held.0.bursts.as_ref().expect("bursts").rows[0].t
        };
        assert_eq!([goes_off(60), goes_off(120)], [1.0, 0.5]);
        let streaks = |long: f64| {
            let mut chip = block(0.0, 0.1);
            chip["params"]["size"][2] = json!(long);
            let mut doc = filings_off("", json!({"chip": chip}), json!({}));
            doc["items"]["filings"]["params"]["emit"]["shape"] = json!("point");
            doc["items"]["filings"]["params"]["draw"] = json!({"mesh": {"of": ["chip"],
                "orient": "velocity", "stretch": {"shutter": 0.1}}});
            (drawn_with(&doc, "filings", 0).0.lengths[0] * 1e6).round() / 1e6
        };
        assert_eq!([streaks(0.5), streaks(0.75)], [0.5, 0.75]);
    }
}
