use std::sync::Mutex;

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use deep_canvas::gauge::{once, Gauge, Kept, Place};
use deep_canvas_physics::built::{
    self, content_hash, fit::Fit, fit::Fitted, Each, Hulled, Made, Plan, Source,
};
use deep_canvas_physics::doc::Refusal;
use serde_json::{json, Value};

use crate::glb;

const KEPT: &str = "physics.assets";
// cache: entries 64, bytes 16_777_216
static WORKED: Gauge = Gauge::new("shapes::MADE", Place::Heap, 64, 16 << 20);
// cache: entries 64, bytes 16_777_216
static MADE: Mutex<Option<Kept<String, Made>>> = Mutex::new(None);

pub const PLANTED: [&str; 5] = [
    "part_from_lod1",
    "decompose_thread_order",
    "box_axis_aligned",
    "inset_declared_zero",
    "hull_dropped_quietly",
];

thread_local! {
    static THREADS: std::cell::Cell<usize> = const { std::cell::Cell::new(1) };
}

pub fn planted() -> Option<&'static str> {
    static PLANT: std::sync::OnceLock<Option<&'static str>> = std::sync::OnceLock::new();
    *PLANT.get_or_init(|| {
        if !cfg!(feature = "env-plants") {
            return None;
        }
        let named = std::env::var("DEEP_927_PLANT").ok()?;
        PLANTED.into_iter().find(|p| *p == named)
    })
}

pub fn with_threads<T>(n: usize, f: impl FnOnce() -> T) -> T {
    let before = THREADS.with(|t| t.replace(n.max(1)));
    let out = f();
    THREADS.with(|t| t.set(before));
    out
}

#[cfg(not(target_arch = "wasm32"))]
fn spread(jobs: &[Vec<[f64; 3]>], each: Each) -> Vec<Hulled> {
    let threads = THREADS.with(|t| t.get());
    if threads <= 1 || jobs.len() <= 1 {
        return built::in_order(jobs, each);
    }
    let lanes = threads.min(jobs.len());
    let done: Vec<Vec<(usize, Hulled)>> = std::thread::scope(|s| {
        let handles: Vec<_> = (0..lanes)
            .map(|lane| {
                s.spawn(move || {
                    (lane..jobs.len())
                        .step_by(lanes)
                        .map(|k| (k, each(&jobs[k])))
                        .collect::<Vec<_>>()
                })
            })
            .collect();
        handles
            .into_iter()
            .map(|h| h.join().expect("a decomposition lane"))
            .collect()
    });
    let plant = planted() == Some("decompose_thread_order");
    let mut all: Vec<(usize, Hulled)> = match plant {
        true => done.into_iter().rev().flatten().collect(),
        false => done.into_iter().flatten().collect(),
    };
    if !plant {
        all.sort_by_key(|(k, _)| *k);
    }
    all.into_iter().map(|(_, t)| t).collect()
}

#[cfg(target_arch = "wasm32")]
fn spread(jobs: &[Vec<[f64; 3]>], each: Each) -> Vec<Hulled> {
    built::in_order(jobs, each)
}

type Found = Result<Source, (&'static str, String)>;

pub struct Resolved {
    pub id: String,
    pub kind: &'static str,
    pub source: String,
    pub inset: f64,
    pub listed: bool,
    pub made: Made,
    pub drawn: Vec<[[f64; 3]; 3]>,
}

fn named(from: &Value) -> String {
    match (
        from.get("item").and_then(Value::as_str),
        from.get("asset").and_then(Value::as_str),
    ) {
        (Some(item), _) => format!("item {item}"),
        (None, Some(asset)) => format!("asset {asset}"),
        _ => "its source".to_string(),
    }
}

fn asset_bytes(scene: Option<&Value>, sha: &str) -> Option<Vec<u8>> {
    STANDARD.decode(scene?.get(KEPT)?.get(sha)?.as_str()?).ok()
}

fn glb_parts(bytes: &[u8], who: &str) -> Result<Vec<glb::Part>, (&'static str, String)> {
    let parts = glb::parts(bytes)
        .ok_or_else(|| ("asset_unreadable", format!("{who} reads as no binary glTF")))?;
    match parts.iter().find(|p| p.skinned) {
        Some(p) => Err((
            "physics.source_moves",
            format!(
                "{who}'s node {} is skinned, so its mesh moves with its joints",
                p.name
            ),
        )),
        None => Ok(parts),
    }
}

fn of_asset(bytes: &[u8], who: &str, lod: bool) -> Found {
    let mut s = Source::default();
    for p in glb_parts(bytes, who)? {
        let base = s.vertices.len() as u32;
        let first = s.triangles.len() as u32;
        s.vertices
            .extend(p.local.iter().map(|q| glb::placed(&p.world, *q)));
        s.triangles
            .extend(p.triangles.iter().map(|t| t.map(|i| i + base)));
        s.parts
            .push((p.name, (first..s.triangles.len() as u32).collect()));
    }
    if lod {
        let coarse = s.parts.clone();
        for (name, list) in &mut s.parts {
            if let Some((_, l)) = coarse.iter().find(|(n, _)| *n == format!("{name}_LOD1")) {
                list.clone_from(l);
            }
        }
    }
    Ok(s)
}

fn moving(scene: &Value, id: &str) -> Option<String> {
    deep_canvas_scene3d::shore::moving_member(scene.as_object()?, [id]).map(|m| match m == id {
        true => format!("item {id} has a channel, driver, clip, constraint or logic column on its transform or its vertices"),
        false => format!("item {id} moves with {m}, which a channel, driver, clip, constraint or logic column moves"),
    })
}

fn of_item(scene: &Value, id: &str, item: &Value, who: &str) -> Found {
    use deep_canvas_scene3d::{build, scene::placed_at, stack};
    if item.get("kind").and_then(Value::as_str) == Some("mesh.logic@1") {
        return Err((
            "physics.source_moves",
            format!("{who} is a mesh.logic@1 item, whose vertices its logic writes during the run"),
        ));
    }
    if let Some(why) = moving(scene, id) {
        return Err((
            "physics.source_moves",
            format!("{who} moves, so a collider built from it would drift from it: {why}"),
        ));
    }
    let placed = placed_at(scene, 0).map_err(|r| {
        (
            "ref_unresolved",
            format!(
                "{who} isn't placed: the scene is refused, {} at {}",
                r.code, r.path
            ),
        )
    })?;
    let (_, value, a) = placed.iter().find(|(i, _, _)| i == id).ok_or_else(|| {
        (
            "ref_unresolved",
            format!("{who} is not an item of the world's scene"),
        )
    })?;
    let place =
        |q: [f64; 3]| [0, 1, 2].map(|r| a[r][0] * q[0] + a[r][1] * q[1] + a[r][2] * q[2] + a[r][3]);
    if value["kind"] == "mesh.asset@1" {
        let sha = value
            .pointer("/params/sha256")
            .and_then(Value::as_str)
            .unwrap_or_default();
        let node = value
            .pointer("/params/node")
            .and_then(Value::as_u64)
            .unwrap_or(0) as usize;
        let bytes = asset_bytes(Some(scene), sha).ok_or_else(|| ("asset_missing", format!("{who} is the mesh asset {sha}, which the asset store this world is read with doesn't hold")))?;
        let part = glb_parts(&bytes, who)?
            .into_iter()
            .find(|p| p.node == node)
            .ok_or_else(|| {
                (
                    "ref_unresolved",
                    format!("{who}'s node {node} holds no mesh"),
                )
            })?;
        return Ok(Source {
            vertices: part.local.iter().map(|q| place(*q)).collect(),
            triangles: part.triangles,
            parts: Vec::new(),
        });
    }
    let mesh = build::built(scene, id, value, &stack::Run::default(), 0.0)
        .ok()
        .and_then(|b| b.mesh)
        .ok_or_else(|| ("ref_unresolved", format!("{who} builds no mesh")))?;
    Ok(Source {
        vertices: mesh.positions.iter().map(|p| place(*p)).collect(),
        triangles: mesh.indices.as_chunks::<3>().0.to_vec(),
        parts: mesh
            .parts
            .iter()
            .map(|(n, l)| (n.clone(), l.clone()))
            .collect(),
    })
}

fn source(scene: Option<&Value>, from: &Value, lod: bool) -> Option<Found> {
    let who = named(from);
    match (
        from.get("item").and_then(Value::as_str),
        from.get("asset").and_then(Value::as_str),
    ) {
        (Some(id), _) => {
            let scene = scene?;
            Some(match scene.get("items").and_then(|i| i.get(id)) {
                None => Err((
                    "ref_unresolved",
                    format!("{who} is not an item of the world's scene"),
                )),
                Some(item) => of_item(scene, id, item, &who),
            })
        }
        (None, Some(sha)) => Some(match asset_bytes(scene, sha) {
            None => Err((
                "asset_missing",
                format!("{who} isn't held by the asset store this world is read with"),
            )),
            Some(bytes) => of_asset(&bytes, &who, lod),
        }),
        _ => None,
    }
}

fn parts_of(from: &Value) -> (Vec<String>, bool) {
    match from.get("part") {
        Some(Value::String(p)) => (vec![p.clone()], false),
        Some(Value::Array(a)) => (
            a.iter()
                .filter_map(Value::as_str)
                .map(String::from)
                .collect(),
            true,
        ),
        _ => (Vec::new(), false),
    }
}

struct Asked<'a> {
    kind: &'static str,
    found: Source,
    hash: String,
    parts: Vec<String>,
    listed: bool,
    plan: Plan<'a>,
}

pub fn resolve(
    scene: Option<&Value>,
    doc: &Value,
    lod: bool,
) -> Result<Vec<Resolved>, Vec<Refusal>> {
    let mut out = Vec::new();
    each(scene, doc, lod, |id, s| {
        let (made, drawn) = built::make(s.kind, &s.found, &s.parts, s.plan)?;
        out.push(Resolved {
            id: id.to_string(),
            kind: s.kind,
            source: s.hash,
            inset: s.plan.inset,
            listed: s.listed,
            made,
            drawn,
        });
        Ok(())
    })?;
    Ok(out)
}

fn each(
    scene: Option<&Value>,
    doc: &Value,
    lod: bool,
    mut take: impl FnMut(&str, Asked<'_>) -> Result<(), String>,
) -> Result<(), Vec<Refusal>> {
    let mut refused = Vec::new();
    let shapes = doc
        .get("shapes")
        .and_then(Value::as_object)
        .into_iter()
        .flatten();
    for (id, s) in shapes.filter(|(_, s)| s.get("from").is_some()) {
        let from = &s["from"];
        let who = named(from);
        let mut refuse = |code: &'static str, key: &str, actual: &Value, what: String| {
            refused.push(Refusal {
                code,
                path: format!("shapes/{id}/{key}"),
                actual: actual.clone(),
                what,
            });
        };
        let kind = s.get("kind").and_then(Value::as_str).unwrap_or("");
        let Some(kind) = built::KINDS.iter().find(|k| **k == kind).copied() else {
            refuse(
                "out_of_range",
                "kind",
                &s["kind"],
                format!(
                    "a shape built from a source is one of {}",
                    built::KINDS.join(", ")
                ),
            );
            continue;
        };
        let found = match source(scene, from, lod) {
            None => continue,
            Some(Err((code, what))) => {
                refuse(code, "from", from, format!("shape {id}'s {what}"));
                continue;
            }
            Some(Ok(f)) => f,
        };
        let now = content_hash(&found);
        if let Some(old) = s
            .get("source")
            .and_then(Value::as_str)
            .filter(|h| *h != now)
        {
            refuse(
                "physics.stale_source",
                "source",
                &json!(old),
                format!(
                    "shape {id} names the source hash {old} for its {who}, whose content hashes to {now} now; build the shape again"
                ),
            );
            continue;
        }
        let axis = match s.get("axis").and_then(Value::as_str) {
            Some("x") => Some(0),
            Some("y") => Some(1),
            Some("z") => Some(2),
            _ => None,
        };
        let inset = s
            .get("inset")
            .and_then(Value::as_f64)
            .filter(|i| *i >= 0.0)
            .unwrap_or(0.0);
        let plan = Plan {
            max_hulls: s
                .get("max_hulls")
                .and_then(Value::as_u64)
                .filter(|n| *n >= 1)
                .map(|n| n as usize),
            axis,
            inset,
            axis_aligned: planted() == Some("box_axis_aligned"),
            spread: &spread,
        };
        let (parts, listed) = parts_of(from);
        let asked = Asked {
            kind,
            found,
            hash: now,
            parts,
            listed,
            plan,
        };
        if let Err(what) = take(id, asked) {
            refuse(
                "out_of_range",
                "from",
                from,
                format!("shape {id}'s {who}: {what}"),
            );
        }
    }
    match refused.is_empty() {
        true => Ok(()),
        false => Err(refused),
    }
}

fn made_once(s: &Asked<'_>) -> Result<Made, String> {
    let (hash, parts, p) = (&s.hash, &s.parts, &s.plan);
    let key = format!(
        "{hash} {} {parts:?} {:?} {:?} {} {}",
        s.kind, p.max_hulls, p.axis, p.inset, p.axis_aligned
    );
    once((&MADE, &WORKED), key, || {
        let (made, _) = built::make(s.kind, &s.found, &s.parts, s.plan)?;
        let bytes = match &made {
            Made::Mesh {
                vertices,
                triangles,
            } => size_of_val(&vertices[..]) + size_of_val(&triangles[..]),
            Made::Convex { points, .. } => size_of_val(&points[..]),
            Made::Hulls(hulls) => hulls
                .iter()
                .map(|(points, _)| size_of_val(&points[..]))
                .sum(),
            Made::Fits(fits) => size_of_val(&fits[..]),
        };
        Ok((made, bytes as u64))
    })
}

fn pose(f: &Fitted) -> Value {
    json!({"pos": f.centre, "rot": f.rot})
}

fn fitted(f: &Fitted) -> Value {
    match f.kind {
        Fit::Box { half } => json!({"kind": "box", "half": half}),
        Fit::Sphere { radius } => json!({"kind": "sphere", "radius": radius}),
        Fit::Capsule {
            half_height,
            radius,
        } => json!({"kind": "capsule", "half_height": half_height, "radius": radius}),
    }
}

pub fn planted_lod() -> bool {
    planted() == Some("part_from_lod1")
}

pub fn built(scene: Option<&Value>, doc: &Value) -> Result<Value, Vec<Refusal>> {
    let mut all = Vec::new();
    each(scene, doc, planted_lod(), |id, s| {
        all.push((id.to_string(), made_once(&s)?, s.hash));
        Ok(())
    })?;
    let mut out = doc.clone();
    let identity = json!({"pos": [0.0, 0.0, 0.0], "rot": [0.0, 0.0, 0.0, 1.0]});
    for (id, made, hash) in all {
        let mut put = |name: String, mut shape: Value| {
            shape["source"] = json!(hash);
            out["shapes"][&name] = shape;
            name
        };
        let shape = match &made {
            Made::Mesh {
                vertices,
                triangles,
            } => json!({"kind": "mesh", "vertices": vertices, "triangles": triangles}),
            Made::Convex { points, radius } => {
                json!({"kind": "convex", "points": points, "radius": radius})
            }
            Made::Hulls(hulls) => {
                let children: Vec<Value> = hulls
                    .iter()
                    .enumerate()
                    .map(|(k, (points, radius))| {
                        let name = put(
                            format!("{id}#{k}"),
                            json!({"kind": "convex", "points": points, "radius": radius}),
                        );
                        json!({"shape": name, "pose": identity})
                    })
                    .collect();
                json!({"kind": "compound", "children": children})
            }
            Made::Fits(fits) => {
                let children: Vec<Value> = fits
                    .iter()
                    .enumerate()
                    .map(|(k, (_, f))| json!({"shape": put(format!("{id}#{k}"), fitted(f)), "pose": pose(f)}))
                    .collect();
                json!({"kind": "compound", "children": children})
            }
        };
        put(id.clone(), shape);
    }
    Ok(out)
}

pub fn reply(r: &Resolved) -> Value {
    let posed = |f: &Fitted| {
        let mut one = fitted(f);
        one["pose"] = pose(f);
        one
    };
    let mut v = match &r.made {
        Made::Mesh {
            vertices,
            triangles,
        } => json!({"kind": "mesh", "vertices": vertices, "triangles": triangles}),
        Made::Convex { points, radius } => {
            json!({"kind": "convex", "points": points, "radius": radius})
        }
        Made::Hulls(hulls) => {
            let children: Vec<Value> = hulls.iter().map(|(points, radius)| json!({"kind": "convex", "points": points, "radius": radius})).collect();
            json!({"kind": "compound", "children": children})
        }
        Made::Fits(fits) if !r.listed && fits.len() == 1 => posed(&fits[0].1),
        Made::Fits(fits) => {
            json!({"kind": "compound", "children": fits.iter().map(|(_, f)| posed(f)).collect::<Vec<_>>()})
        }
    };
    v["source"] = json!(r.source);
    v["distance"] = json!(built::distance(&r.made, &r.drawn));
    v
}
