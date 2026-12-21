//! Fixture kinds that stand in for modules this build lacks, so motion blur can be proven against
//! them (#419): `fixture.skin@1` for skinned playback (#526), `fixture.world@1` for the physics
//! module's baked worlds (#97) and `mesh.sequence@1` in its per-frame glTF form (#529). Each is a
//! pure function of its params and t: a pre-skin per time, a bake read at t, a frame by t.

use deep_canvas::ops;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::geom::{Mesh, V3};
use crate::scene::Refused;
use crate::spec::{item, p, Spec, G, PAINT, S};

const FLICKS: i128 = deep_canvas::camera::FLICKS_PER_SECOND as i128;

/// A time literal's flicks: `"2s"`, `"250ms"` or a number of seconds.
pub(crate) fn time(v: &Value) -> Option<i64> {
    let secs = match v {
        Value::Number(n) => n.as_f64()?,
        Value::String(s) => match s.strip_suffix("ms") {
            Some(ms) => ms.trim().parse::<f64>().ok()? / 1000.0,
            None => s.strip_suffix('s')?.trim().parse::<f64>().ok()?,
        },
        _ => return None,
    };
    Some((secs * FLICKS as f64).round() as i64)
}

fn bad<T>(path: impl Into<String>) -> Result<T, Refused> {
    Err(Refused {
        code: "out_of_range",
        path: path.into(),
    })
}

fn v3(v: Option<&Value>) -> Option<V3> {
    let a = v?.as_array()?;
    if a.len() != 3 {
        return None;
    }
    Some([a[0].as_f64()?, a[1].as_f64()?, a[2].as_f64()?])
}

/// A mesh of `positions` and `triangles`, each vertex's normal the mean of its faces'.
fn mesh(positions: Vec<V3>, triangles: &[[u32; 3]]) -> Mesh {
    let mut m = Mesh {
        normals: vec![[0.0; 3]; positions.len()],
        positions,
        ..Mesh::default()
    };
    for (f, t) in triangles.iter().enumerate() {
        let [a, b, c] = t.map(|i| m.positions[i as usize]);
        let n = crate::geom::cross(crate::geom::sub(b, a), crate::geom::sub(c, a));
        for i in t {
            let s = &mut m.normals[*i as usize];
            *s = crate::geom::add(*s, n);
        }
        m.indices.extend(t);
        m.faces.push(f as u32);
    }
    for n in &mut m.normals {
        *n = crate::geom::unit(*n);
    }
    m
}

type M34 = [[f64; 4]; 3];

fn mul(a: &M34, b: &M34) -> M34 {
    let mut o = [[0.0; 4]; 3];
    for r in 0..3 {
        for c in 0..4 {
            o[r][c] =
                (0..3).map(|k| a[r][k] * b[k][c]).sum::<f64>() + if c == 3 { a[r][3] } else { 0.0 };
        }
    }
    o
}

fn apply(m: &M34, p: V3) -> V3 {
    [0, 1, 2].map(|r| m[r][0] * p[0] + m[r][1] * p[1] + m[r][2] * p[2] + m[r][3])
}

/// T(pos) × Rz·Ry·Rx(rot in degrees).
fn bone_local(pos: V3, rot: V3) -> M34 {
    let [x, y, z] = rot.map(f64::to_radians);
    let rx = [
        [1.0, 0.0, 0.0, 0.0],
        [0.0, ops::cos(x), -ops::sin(x), 0.0],
        [0.0, ops::sin(x), ops::cos(x), 0.0],
    ];
    let ry = [
        [ops::cos(y), 0.0, ops::sin(y), 0.0],
        [0.0, 1.0, 0.0, 0.0],
        [-ops::sin(y), 0.0, ops::cos(y), 0.0],
    ];
    let rz = [
        [ops::cos(z), -ops::sin(z), 0.0, 0.0],
        [ops::sin(z), ops::cos(z), 0.0, 0.0],
        [0.0, 0.0, 1.0, 0.0],
    ];
    let mut m = mul(&rz, &mul(&ry, &rx));
    for r in 0..3 {
        m[r][3] = pos[r];
    }
    m
}

/// `fixture.skin@1` at its evaluated params: every vertex pre-skinned by linear blend,
/// Σ wᵢ · world(bᵢ) · bind(bᵢ)⁻¹ · p, in the item's own space.
pub fn skin(params: &Value, path: &str) -> Result<Mesh, Refused> {
    let list = |k: &str| {
        params
            .get(k)
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default()
    };
    let positions: Vec<V3> = list("positions")
        .iter()
        .enumerate()
        .map(|(i, p)| v3(Some(p)).ok_or(format!("{path}/positions/{i}")))
        .collect::<Result<_, _>>()
        .or_else(bad)?;
    let n = positions.len() as u64;
    let triangles: Vec<[u32; 3]> = list("triangles")
        .iter()
        .enumerate()
        .map(|(i, t)| {
            let a = t.as_array().filter(|a| a.len() == 3);
            a.and_then(|a| {
                let v: Option<Vec<u32>> = a
                    .iter()
                    .map(|x| x.as_u64().filter(|x| *x < n).map(|x| x as u32))
                    .collect();
                v.map(|v| [v[0], v[1], v[2]])
            })
            .ok_or(format!("{path}/triangles/{i}"))
        })
        .collect::<Result<_, _>>()
        .or_else(bad)?;
    let bones = list("bones");
    // Each bone's world at t and in the bind pose (every rot zero), parents first.
    let mut world: Vec<M34> = Vec::new();
    let mut bind: Vec<M34> = Vec::new();
    for (i, b) in bones.iter().enumerate() {
        let at = format!("{path}/bones/{i}");
        let pos = v3(b.get("pos")).ok_or(format!("{at}/pos")).or_else(bad)?;
        let rot = v3(b.get("rot")).unwrap_or([0.0; 3]);
        let (w, z) = (bone_local(pos, rot), bone_local(pos, [0.0; 3]));
        match b.get("parent").and_then(Value::as_u64) {
            Some(p) if (p as usize) < i => {
                world.push(mul(&world[p as usize], &w));
                bind.push(mul(&bind[p as usize], &z));
            }
            Some(_) => return bad(format!("{at}/parent")),
            None => {
                world.push(w);
                bind.push(z);
            }
        }
    }
    // world(b) · bind(b)⁻¹: the bind pose is a pure translation chain, so its inverse negates it.
    let skins: Vec<M34> = world
        .iter()
        .zip(&bind)
        .map(|(w, b)| {
            let inv = [
                [1.0, 0.0, 0.0, -b[0][3]],
                [0.0, 1.0, 0.0, -b[1][3]],
                [0.0, 0.0, 1.0, -b[2][3]],
            ];
            mul(w, &inv)
        })
        .collect();
    let (joints, weights) = (list("joints"), list("weights"));
    let mut out = Vec::with_capacity(positions.len());
    for (i, p) in positions.iter().enumerate() {
        let (j, w) = (
            joints.get(i).and_then(Value::as_array),
            weights.get(i).and_then(Value::as_array),
        );
        let (Some(j), Some(w)) = (j, w) else {
            return bad(format!("{path}/joints/{i}"));
        };
        let mut q = [0.0; 3];
        for (b, wt) in j.iter().zip(w) {
            let (Some(b), Some(wt)) = (b.as_u64(), wt.as_f64()) else {
                return bad(format!("{path}/weights/{i}"));
            };
            if wt == 0.0 {
                continue;
            }
            let Some(m) = skins.get(b as usize) else {
                return bad(format!("{path}/joints/{i}"));
            };
            let s = apply(m, *p);
            q = [0, 1, 2].map(|k| q[k] + wt * s[k]);
        }
        out.push(q);
    }
    Ok(mesh(out, &triangles))
}

type Frames = Vec<Vec<(String, usize)>>;

pub(crate) struct Played {
    pub rate: f64,
    pub start: i64,
    pub hashes: Vec<String>,
    file: Option<(Vec<u8>, Frames)>,
}

impl Played {
    pub(crate) fn len(&self) -> usize {
        match &self.file {
            Some((_, frames)) => frames.len(),
            None => self.hashes.len(),
        }
    }

    pub(crate) fn pairs(&self, a: usize, b: usize) -> bool {
        self.file.as_ref().is_none_or(|(_, frames)| {
            let paths = |k: usize| frames[k].iter().map(|n| &n.0);
            paths(a).eq(paths(b))
        })
    }

    pub(crate) fn at(&self, k: usize) -> String {
        match self.file {
            Some(_) => "asset".into(),
            None => format!("frames/{k}"),
        }
    }

    pub(crate) fn load(
        &self,
        k: usize,
        path: &str,
        read: &dyn Fn(&str) -> Option<Vec<u8>>,
    ) -> Result<Mesh, Refused> {
        let at = format!("{path}/{}", self.at(k));
        if let Some((bytes, frames)) = &self.file {
            return crate::gltf::frame(bytes, &frames[k]).map_err(|fault| unread(&fault, at));
        }
        let bytes = read(&self.hashes[k]).ok_or(Refused {
            code: "asset_missing",
            path: at.clone(),
        })?;
        crate::gltf::mesh(&bytes, &Value::from(0)).or_else(|_| bad(at))
    }
}

fn unread(fault: &str, at: String) -> Refused {
    Refused {
        code: crate::gltf::code(fault),
        path: at,
    }
}

pub(crate) fn played(
    params: &Value,
    path: &str,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
) -> Result<Played, Refused> {
    let listed: Vec<String> = params
        .get("frames")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(Value::as_str)
                .map(String::from)
                .collect()
        })
        .unwrap_or_default();
    let (hashes, file, rate, start) = match params.get("asset").and_then(Value::as_str) {
        Some(_) if !listed.is_empty() => return bad(format!("{path}/asset")),
        Some(sha) => {
            let bytes = read(sha).ok_or(Refused {
                code: "asset_missing",
                path: format!("{path}/asset"),
            })?;
            let seq = crate::gltf::sequence(&bytes)
                .map_err(|fault| unread(&fault, format!("{path}/asset")))?;
            for (f, nodes) in seq.frames.iter().enumerate() {
                let doubled = |w: &&[(String, usize)]| !w[0].0.is_empty() && w[0].0 == w[1].0;
                if let Some(twice) = nodes.windows(2).find(doubled) {
                    let object = twice[0].0.trim_start_matches('/');
                    return bad(format!("{path}/asset/frames/{f}/{object}"));
                }
            }
            let start = time(&Value::from(seq.start))
                .ok_or(format!("{path}/asset"))
                .or_else(bad)?;
            (
                vec![sha.to_string()],
                Some((bytes, seq.frames)),
                seq.frame_rate,
                start,
            )
        }
        None if listed.is_empty() => return bad(format!("{path}/frames")),
        None => (listed, None, 24.0, 0),
    };
    let rate = match params.get("frame_rate").filter(|v| !v.is_null()) {
        Some(v) => v
            .as_f64()
            .filter(|r| r.is_finite() && *r > 0.0)
            .ok_or(format!("{path}/frame_rate"))
            .or_else(bad)?,
        None => rate,
    };
    let start = match params.get("start") {
        Some(v) => time(v).ok_or(format!("{path}/start")).or_else(bad)?,
        None => start,
    };
    Ok(Played {
        rate,
        start,
        hashes,
        file,
    })
}

pub fn stored_frames(
    params: &Value,
    path: &str,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
) -> Result<(f64, i64, Vec<Mesh>), Refused> {
    let played = played(params, path, read)?;
    let frames = (0..played.len())
        .map(|k| played.load(k, path, read))
        .collect::<Result<Vec<_>, _>>()?;
    Ok((played.rate, played.start, frames))
}

pub fn sequence(
    params: &Value,
    t: i64,
    path: &str,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
) -> Result<Mesh, Refused> {
    let played = played(params, path, read)?;
    let frames = played.len();
    let at = (t - played.start) as f64 / FLICKS as f64 * played.rate;
    let whole = (at + 1e-9).floor();
    let f = whole.clamp(0.0, (frames - 1) as f64) as usize;
    let frac = if whole >= 0.0 && f + 1 < frames && at - whole > 1e-9 {
        at - whole
    } else {
        0.0
    };
    let a = played.load(f, path, read)?;
    let linear = params.get("interpolate").and_then(Value::as_str) == Some("linear");
    if linear && frac > 0.0 && played.pairs(f, f + 1) {
        let b = played.load(f + 1, path, read)?;
        if b.positions.len() == a.positions.len() && b.indices == a.indices {
            let mut m = a.clone();
            for (p, q) in m.positions.iter_mut().zip(&b.positions) {
                *p = [0, 1, 2].map(|k| p[k] + (q[k] - p[k]) * frac);
            }
            return Ok(m);
        }
    }
    Ok(a)
}

/// One body of a baked world.
#[derive(Clone, Debug, PartialEq)]
pub struct Body {
    pub id: String,
    pub radius: f64,
    /// kg/m³, which buoyancy reads (#166).
    pub density: f64,
}

/// #166: an input track entry `{step, kind: "poke", target, data: {push}}`: at the start of step
/// `step` the push adds to the target body's velocity, before that step's forces.
#[derive(Clone, Debug, PartialEq)]
pub struct Poke {
    pub step: usize,
    pub body: usize,
    pub push: V3,
}

/// `fixture.world@1`'s bake: every body's position and velocity after each step, step 0 the
/// initial state, from step 0 through its span.
#[derive(Clone, Debug, PartialEq)]
pub struct World {
    pub step_hz: f64,
    pub gravity: f64,
    pub floor: f64,
    pub restitution: f64,
    pub bodies: Vec<Body>,
    pub states: Vec<Vec<(V3, V3)>>,
    /// #166: the fluid's plane and density, when the world has buoyancy.
    pub buoyancy: Option<(f64, f64)>,
}

impl World {
    /// One step of `dt` from `s`: for each body in ID order, its buoyancy, v.y += g·dt, p += v·dt,
    /// and a bounce off the floor. Buoyancy (#166) lifts a sphere by its submerged share
    /// φ = h² (3r − h) ÷ (4r³), h = clamp(level − (p.y − r), 0, 2r): v.y −= g (ρ_fluid ÷ ρ_body) φ dt.
    pub fn step(&self, s: &[(V3, V3)], dt: f64) -> Vec<(V3, V3)> {
        s.iter()
            .zip(&self.bodies)
            .map(|((p, v), b)| {
                let mut v = *v;
                if let Some((level, fluid)) = self.buoyancy {
                    let r = b.radius;
                    let h = (level - (p[1] - r)).clamp(0.0, 2.0 * r);
                    let share = h * h * (3.0 * r - h) / (4.0 * r * r * r);
                    v[1] -= self.gravity * (fluid / b.density) * share * dt;
                }
                v[1] += self.gravity * dt;
                let mut p = [0, 1, 2].map(|k| p[k] + v[k] * dt);
                if p[1] - b.radius < self.floor {
                    p[1] = 2.0 * (self.floor + b.radius) - p[1];
                    v[1] *= -self.restitution;
                }
                (p, v)
            })
            .collect()
    }

    /// Step k's hash: the first 8 bytes of SHA-256 over every body's p then v, f64 little-endian,
    /// bodies in ID order, as 16 hex digits.
    pub fn hashes(&self) -> Vec<String> {
        self.states
            .iter()
            .map(|s| {
                let mut h = Sha256::new();
                for (p, v) in s {
                    for x in p.iter().chain(v) {
                        h.update(x.to_le_bytes());
                    }
                }
                h.finalize()[..8]
                    .iter()
                    .map(|b| format!("{b:02x}"))
                    .collect()
            })
            .collect()
    }

    /// Each body's position at `t` flicks, read from the bake: linear between step ⌊t · step_hz⌋
    /// and the next, held past the last.
    pub fn at(&self, t: i64) -> Vec<V3> {
        let x = t as f64 / FLICKS as f64 * self.step_hz;
        let last = self.states.len() - 1;
        let k = (x.floor().max(0.0) as usize).min(last);
        let f = if k < last {
            (x - k as f64).clamp(0.0, 1.0)
        } else {
            0.0
        };
        let (a, b) = (&self.states[k], &self.states[(k + 1).min(last)]);
        a.iter()
            .zip(b)
            .map(|((p, _), (q, _))| [0, 1, 2].map(|i| p[i] + (q[i] - p[i]) * f))
            .collect()
    }
}

pub(crate) fn world_spec() -> Spec {
    let ball = |radius: f64| json!({"ball": {"radius": radius, "pos": [0, 1, 0]}});
    let param =
        |name, form, class, from: Value, to: Value| p(name, form, "", Value::Null, class, from, to);
    let poke = json!([{"step": 5, "kind": "poke", "target": "ball", "data": {"push": [1, 0, 0]}}]);
    Spec {
        kind: "fixture.world@1",
        module: "scene3d",
        params: vec![
            param("step_hz", "Hz", G, json!(60), json!(120)),
            param("span", "s | time", G, json!("1s"), json!("2s")),
            param("gravity", "number (m/s²)", G, json!(-9.81), json!(-5)),
            param("floor", "m", G, json!(0), json!(0.5)),
            param("restitution", "f32", G, json!(0.5), json!(0.8)),
            param(
                "bodies",
                "{ID → {radius: m, pos: [x, y, z], vel: [x, y, z], density: f32}}",
                G,
                ball(0.2),
                ball(0.3),
            ),
            param(
                "buoyancy",
                "{level: m, density: f32}",
                G,
                Value::Null,
                json!({"level": 0.5, "density": 1000}),
            ),
            param(
                "inputs",
                "[{step: u32, kind: poke, target: ID, data: {push: [x, y, z]}}]",
                G,
                json!([]),
                poke,
            ),
            param(
                "paint",
                PAINT,
                S,
                json!({"fill": {"role": "accent"}}),
                json!({"fill": {"role": "muted"}}),
            ),
        ],
        reads: None,
        fixture: json!({"it": item("fixture.world@1", json!({"bodies": ball(0.2), "span": "1s"}))}),
    }
}

/// A `fixture.world@1`'s bake at check.
pub fn bake(params: &Value, path: &str) -> Result<World, Refused> {
    let num = |k: &str, d: f64| params.get(k).and_then(Value::as_f64).unwrap_or(d);
    let step_hz = num("step_hz", 60.0);
    if !(step_hz > 0.0 && step_hz <= 10_000.0) {
        return bad(format!("{path}/step_hz"));
    }
    let span = match params.get("span") {
        Some(v) => time(v).ok_or(format!("{path}/span")).or_else(bad)?,
        None => FLICKS as i64,
    };
    let steps = (span as f64 / FLICKS as f64 * step_hz).round() as usize;
    if steps > 1_000_000 {
        return bad(format!("{path}/span"));
    }
    let mut bodies = Vec::new();
    let mut initial = Vec::new();
    let mut ids: Vec<(&String, &Value)> = params
        .get("bodies")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .collect();
    ids.sort_by(|a, b| a.0.cmp(b.0));
    for (id, b) in ids {
        let at = format!("{path}/bodies/{id}");
        let radius = b
            .get("radius")
            .and_then(Value::as_f64)
            .ok_or(format!("{at}/radius"))
            .or_else(bad)?;
        let p = v3(b.get("pos")).ok_or(format!("{at}/pos")).or_else(bad)?;
        let v = v3(b.get("vel")).unwrap_or([0.0; 3]);
        let density = b.get("density").and_then(Value::as_f64).unwrap_or(1000.0);
        if !(density > 0.0 && density.is_finite()) {
            return bad(format!("{at}/density"));
        }
        bodies.push(Body {
            id: id.clone(),
            radius,
            density,
        });
        initial.push((p, v));
    }
    let mut w = World {
        step_hz,
        gravity: num("gravity", -9.81),
        floor: num("floor", 0.0),
        restitution: num("restitution", 0.5),
        bodies,
        states: vec![initial],
        buoyancy: None,
    };
    if let Some(b) = params.get("buoyancy") {
        let level = b.get("level").and_then(Value::as_f64);
        let density = b.get("density").and_then(Value::as_f64).unwrap_or(1000.0);
        match level {
            Some(l) if l.is_finite() && density > 0.0 && density.is_finite() => {
                w.buoyancy = Some((l, density));
            }
            _ => return bad(format!("{path}/buoyancy")),
        }
    }
    let mut pokes = Vec::new();
    for (k, e) in params
        .get("inputs")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .enumerate()
    {
        let at = format!("{path}/inputs/{k}");
        let step = e.get("step").and_then(Value::as_u64);
        let body = e
            .get("target")
            .and_then(Value::as_str)
            .and_then(|t| w.bodies.iter().position(|b| b.id == t));
        let push = v3(e.pointer("/data/push"));
        match (e.get("kind").and_then(Value::as_str), step, body, push) {
            (Some("poke"), Some(step), Some(body), Some(push)) => pokes.push(Poke {
                step: step as usize,
                body,
                push,
            }),
            _ => return bad(at),
        }
    }
    // Entries apply in (kind, target) order: one kind, so by target.
    pokes.sort_by_key(|p| (p.step, p.body));
    let dt = 1.0 / step_hz;
    for k in 0..steps {
        let mut now = w.states.last().expect("step 0").clone();
        for p in pokes.iter().filter(|p| p.step == k) {
            let v = &mut now[p.body].1;
            *v = [0, 1, 2].map(|i| v[i] + p.push[i]);
        }
        let next = w.step(&now, dt);
        w.states.push(next);
    }
    Ok(w)
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use serde_json::json;

    pub(crate) const SHA: &str = "c0ffee00c0ffee00c0ffee00c0ffee00c0ffee00c0ffee00c0ffee00c0ffee00";

    pub(crate) fn convert_sequence(frames: usize, frame_rate: f64, start: f64) -> Vec<u8> {
        let shapes = ["/cloth/clothShape", "/flag/flagShape"];
        let mut bin: Vec<u8> = [0u32, 1, 2].iter().flat_map(|i| i.to_le_bytes()).collect();
        let mut views = vec![json!({"buffer": 0, "byteOffset": 0, "byteLength": 12})];
        let mut accessors =
            vec![json!({"bufferView": 0, "componentType": 5125, "count": 3, "type": "SCALAR"})];
        let (mut nodes, mut meshes, mut roots) = (Vec::new(), Vec::new(), Vec::new());
        for f in 0..frames {
            let mut children = Vec::new();
            for (s, name) in shapes.iter().enumerate() {
                let x = f as f32 + 10.0 * s as f32;
                let points = [[x, 0.0, 0.0], [x + 1.0, 0.0, 0.0], [x, 1.0, 0.0]];
                views.push(json!({"buffer": 0, "byteOffset": bin.len(), "byteLength": 36}));
                bin.extend(points.iter().flatten().flat_map(|v| v.to_le_bytes()));
                accessors.push(json!({"bufferView": views.len() - 1, "componentType": 5126, "count": 3, "type": "VEC3",
                    "min": [x, 0.0, 0.0], "max": [x + 1.0, 1.0, 0.0]}));
                meshes.push(json!({"primitives": [{"attributes": {"POSITION": accessors.len() - 1}, "indices": 0}]}));
                nodes.push(json!({"name": name, "mesh": meshes.len() - 1}));
                children.push(nodes.len() - 1);
            }
            nodes.push(json!({"name": format!("frame {f}"), "children": children}));
            roots.push(nodes.len() - 1);
        }
        let doc = json!({
            "asset": {"version": "2.0"},
            "extras": {"sequence": {"frame_rate": frame_rate, "start": start, "frames": frames}},
            "scene": 0, "scenes": [{"nodes": roots}], "nodes": nodes, "meshes": meshes,
            "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": bin.len()}],
        });
        glb(&doc, &bin)
    }

    fn glb(doc: &Value, bin: &[u8]) -> Vec<u8> {
        let mut text = serde_json::to_vec(doc).unwrap();
        while !text.len().is_multiple_of(4) {
            text.push(b' ');
        }
        let mut out = b"glTF".to_vec();
        out.extend(2u32.to_le_bytes());
        out.extend(((12 + 8 + text.len() + 8 + bin.len()) as u32).to_le_bytes());
        out.extend((text.len() as u32).to_le_bytes());
        out.extend(0x4E4F_534Au32.to_le_bytes());
        out.extend(text);
        out.extend((bin.len() as u32).to_le_bytes());
        out.extend(0x004E_4942u32.to_le_bytes());
        out.extend(bin);
        out
    }

    pub(crate) fn edited(file: &[u8], edit: impl Fn(&mut Value)) -> Vec<u8> {
        let len = u32::from_le_bytes(file[12..16].try_into().unwrap()) as usize;
        let mut doc: Value = serde_json::from_slice(&file[20..20 + len]).unwrap();
        edit(&mut doc);
        glb(&doc, &file[28 + len..])
    }

    fn requiring(file: &[u8], extension: &str) -> Vec<u8> {
        edited(file, |doc| doc["extensionsRequired"] = json!([extension]))
    }

    pub(crate) fn third_frame_flag_renamed(frames: usize) -> Vec<u8> {
        edited(&convert_sequence(frames, 30.0, 1.0), |doc| {
            doc["nodes"][7]["name"] = json!("/pole/poleShape")
        })
    }

    fn played_at(params: Value, seconds: f64, file: &[u8]) -> Result<Mesh, Refused> {
        let read = |sha: &str| (sha == SHA).then(|| file.to_vec());
        let t = (seconds * FLICKS as f64).round() as i64;
        sequence(&params, t, "items/cloth/params", &read)
    }

    fn first_x(mesh: &Mesh) -> [f64; 2] {
        [mesh.positions[0][0], mesh.positions[3][0]]
    }

    #[test]
    fn a_converts_one_file_sequence_plays_the_floor_frame_of_its_own_rate_and_start() {
        let file = convert_sequence(4, 24.0, 0.5);
        let at = |s: f64| played_at(json!({"asset": SHA}), s, &file).unwrap();
        let frame = at(0.5 + 1.0 / 24.0);
        assert_eq!(frame.positions.len(), 6);
        assert_eq!(frame.triangles(), 2);
        assert_eq!(first_x(&frame), [1.0, 11.0]);
        assert_eq!(first_x(&at(0.5 + 2.75 / 24.0)), [2.0, 12.0]);
        assert_eq!(first_x(&at(0.5)), [0.0, 10.0]);
        assert_eq!(first_x(&at(0.25)), [0.0, 10.0]);
        assert_eq!(first_x(&at(9.0)), [3.0, 13.0]);
    }

    #[test]
    fn a_converts_one_file_sequence_mixes_linearly_toward_the_next_frame() {
        let file = convert_sequence(4, 30.0, 1.0);
        let linear = json!({"asset": SHA, "interpolate": "linear"});
        let mixed = played_at(linear, 1.0 + 1.25 / 30.0, &file).unwrap();
        let [a, b] = first_x(&mixed);
        assert!(
            (a - 1.25).abs() < 1e-9 && (b - 11.25).abs() < 1e-9,
            "{a} {b}"
        );
    }

    #[test]
    fn a_one_file_sequence_missing_unreadable_or_beside_frames_is_refused_at_its_asset() {
        let refused = |params: Value, file: &[u8]| {
            played_at(params, 0.0, file).err().map(|r| (r.code, r.path))
        };
        let at = |code| Some((code, "items/cloth/params/asset".to_string()));
        let file = convert_sequence(2, 24.0, 0.0);
        assert_eq!(
            refused(json!({"asset": "0".repeat(64)}), &file),
            at("asset_missing")
        );
        assert_eq!(
            refused(json!({"asset": SHA}), b"not a glb"),
            at("out_of_range")
        );
        assert_eq!(
            refused(json!({"asset": SHA, "frames": [SHA]}), &file),
            at("out_of_range")
        );
        assert_eq!(
            refused(
                json!({"asset": SHA}),
                &requiring(&file, "KHR_draco_mesh_compression")
            ),
            at("extension_required")
        );
    }

    #[test]
    fn a_ntsc_rate_sequence_plays_the_checks_frame_at_each_frame_boundary() {
        let rate = 24000.0 / 1001.0;
        let file = convert_sequence(8, rate, 0.0);
        for k in 1..8 {
            for interpolate in ["none", "linear"] {
                let params = json!({"asset": SHA, "interpolate": interpolate});
                let mesh = played_at(params, k as f64 / rate, &file).unwrap();
                assert_eq!(
                    first_x(&mesh),
                    [k as f64, k as f64 + 10.0],
                    "{k} {interpolate}"
                );
            }
        }
    }

    #[test]
    fn a_huge_frame_rate_plays_the_last_frame_and_a_null_one_keeps_the_default() {
        let file = convert_sequence(3, 24.0, 0.0);
        let huge = played_at(json!({"asset": SHA, "frame_rate": 1e300}), 1.0, &file).unwrap();
        assert_eq!(first_x(&huge), [2.0, 12.0]);
        let null = played_at(json!({"asset": SHA, "frame_rate": null}), 1.5 / 24.0, &file).unwrap();
        assert_eq!(first_x(&null), [1.0, 11.0]);
        let listed = played_at(json!({"frames": [SHA], "frame_rate": null}), 0.0, &file);
        assert!(listed.is_ok(), "{listed:?}");
    }

    #[test]
    fn a_frame_holding_other_object_paths_is_held_instead_of_mixed() {
        let file = third_frame_flag_renamed(4);
        let linear = json!({"asset": SHA, "interpolate": "linear"});
        let held = played_at(linear.clone(), 1.0 + 1.25 / 30.0, &file).unwrap();
        assert_eq!(first_x(&held), [1.0, 11.0]);
        let [a, b] = first_x(&played_at(linear, 1.0 + 0.25 / 30.0, &file).unwrap());
        assert!(
            (a - 0.25).abs() < 1e-9 && (b - 10.25).abs() < 1e-9,
            "{a} {b}"
        );
    }

    #[test]
    fn unnamed_parts_play_in_their_file_order_instead_of_being_refused() {
        let file = edited(&convert_sequence(4, 30.0, 1.0), |doc| {
            for node in doc["nodes"].as_array_mut().unwrap() {
                node.as_object_mut().unwrap().remove("name");
            }
        });
        let linear = json!({"asset": SHA, "interpolate": "linear"});
        let mixed = played_at(linear, 1.0 + 1.25 / 30.0, &file);
        let [a, b] = first_x(&mixed.unwrap());
        assert!(
            (a - 1.25).abs() < 1e-9 && (b - 11.25).abs() < 1e-9,
            "{a} {b}"
        );
    }
}
