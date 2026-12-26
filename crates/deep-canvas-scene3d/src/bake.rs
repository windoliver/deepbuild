use deep_canvas::camera::Vec3;
use deep_canvas::ops::acos;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::light::LightKind;
use crate::probe::{Irradiance, Probe};
use crate::scene::{Scene, Solid};

pub const SEED: u32 = 1;
pub const OMITS_CONTENT: &str = "bake_key_omits_content";
pub const NO_VISIBILITY: &str = "probe_grid_no_visibility";
pub const PLANTED: [&str; 2] = [OMITS_CONTENT, NO_VISIBILITY];
pub const TRACED: &str = "traced:";
pub const OPEN: f32 = 1.0e4;
pub const VISIBILITY: usize = 8;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Grid {
    pub cells: [u32; 3],
    pub lo: Vec3,
    pub hi: Vec3,
}

pub fn grid(p: &Probe, g: &Irradiance) -> Grid {
    let half = p.size.map(|s| s * 0.5);
    Grid {
        cells: p.size.map(|s| ((s / g.spacing).round() as u32).max(1)),
        lo: std::array::from_fn(|k| p.pos[k] - half[k]),
        hi: std::array::from_fn(|k| p.pos[k] + half[k]),
    }
}

pub struct Inputs {
    pub key: String,
    pub scene: Vec<u8>,
    pub probe: Vec<u8>,
    pub params: Value,
}

struct Seen<'a> {
    solid: &'a Solid,
    triangles: Vec<[Vec3; 3]>,
    outward: Vec<Vec3>,
    albedo: [f64; 3],
}

fn albedo(s: &Solid) -> [f64; 3] {
    match &s.material {
        Some(m) => [m.base[0], m.base[1], m.base[2]],
        None => s
            .color
            .map(|c| deep_canvas::color::srgb_decode(f64::from(c) / 255.0)),
    }
}

fn holds(include: &[String], id: &str) -> bool {
    let item = id.split('#').next().unwrap_or(id);
    include.iter().any(|m| m == item)
}

fn seen<'a>(scene: &'a Scene, p: &Probe, g: &Irradiance) -> Vec<Seen<'a>> {
    let reach = p.size.iter().copied().fold(0.0, f64::max);
    let grid = grid(p, g);
    let cutaway = scene.cutaway.as_ref().filter(|c| c.document);
    let mut out: Vec<Seen<'a>> = scene
        .layers
        .iter()
        .flat_map(|l| &l.solids)
        .filter(|s| !s.cast_only && g.include.as_ref().is_none_or(|i| holds(i, &s.id)))
        .filter_map(|s| {
            let mut faces = crate::shore::faces(s);
            if let Some(c) = cutaway.filter(|_| s.cut) {
                faces = (faces.into_iter())
                    .flat_map(|(t, n)| c.kept(t).into_iter().map(move |t| (t, n)))
                    .collect();
            }
            let (triangles, outward): (Vec<[Vec3; 3]>, Vec<Vec3>) = faces.into_iter().unzip();
            let near = triangles
                .iter()
                .flatten()
                .any(|q| (0..3).all(|k| q[k] >= grid.lo[k] - reach && q[k] <= grid.hi[k] + reach));
            (near && !triangles.is_empty()).then(|| Seen {
                solid: s,
                albedo: albedo(s),
                triangles,
                outward,
            })
        })
        .collect();
    out.sort_by(|a, b| a.solid.id.cmp(&b.solid.id));
    out
}

fn sky(scene: &Scene) -> [f64; 3] {
    scene.sky.as_ref().map_or([0.0; 3], |s| {
        std::array::from_fn(|k| (s.ambient[0][k] + s.ambient[1][k]) * 0.5)
    })
}

fn probe_bytes(grid: &Grid) -> Vec<u8> {
    json!({"cells": grid.cells, "bounds": {"min": grid.lo, "max": grid.hi}})
        .to_string()
        .into_bytes()
}

fn params(p: &Probe, g: &Irradiance) -> Value {
    json!({"probe": p.id, "rays": g.rays, "bounces": g.bounces, "seed": SEED})
}

fn bits(h: &mut Sha256, v: &[f64]) {
    for x in v {
        h.update(x.to_bits().to_le_bytes());
    }
}

pub fn key(scene: &Scene, p: &Probe, g: &Irradiance, omit_content: bool) -> String {
    key_of(scene, p, g, &seen(scene, p, g), omit_content)
}

fn key_of(scene: &Scene, p: &Probe, g: &Irradiance, seen: &[Seen<'_>], omit: bool) -> String {
    let mut h = Sha256::new();
    h.update(b"light-inputs@1\0");
    h.update(probe_bytes(&grid(p, g)));
    h.update(params(p, g).to_string());
    for s in seen {
        h.update(s.solid.id.as_bytes());
        h.update([0]);
        if omit {
            bits(&mut h, &s.solid.model.map(|r| r[3]));
            continue;
        }
        bits(&mut h, &s.albedo);
        for t in &s.triangles {
            for q in t {
                bits(&mut h, q);
            }
        }
    }
    for l in &scene.lights {
        h.update(l.id.as_bytes());
        h.update([0, kind_tag(l.kind)]);
        bits(&mut h, &l.pos);
        bits(&mut h, &l.dir);
        bits(&mut h, &l.color);
        bits(&mut h, &[l.intensity, l.cone[0], l.cone[1]]);
    }
    bits(&mut h, &sky(scene));
    hex(&h.finalize())
}

fn kind_tag(k: LightKind) -> u8 {
    match k {
        LightKind::Sun => 1,
        LightKind::Point => 2,
        LightKind::Spot => 3,
        _ => 4,
    }
}

pub fn hex(b: &[u8]) -> String {
    deep_canvas::canon::hex(b)
}

pub fn inputs(scene: &Scene, p: &Probe, g: &Irradiance, omit_content: bool) -> Inputs {
    let seen = seen(scene, p, g);
    Inputs {
        key: key_of(scene, p, g, &seen, omit_content),
        scene: glb(scene, &seen),
        probe: probe_bytes(&grid(p, g)),
        params: params(p, g),
    }
}

fn basis(z: Vec3) -> [f64; 16] {
    let t = if z[0].abs() > 0.9 {
        [0.0, 1.0, 0.0]
    } else {
        [1.0, 0.0, 0.0]
    };
    let x = crate::geom::unit(cross(t, z));
    let y = cross(z, x);
    [
        x[0], x[1], x[2], 0.0, y[0], y[1], y[2], 0.0, z[0], z[1], z[2], 0.0, 0.0, 0.0, 0.0, 1.0,
    ]
}

fn cross(a: Vec3, b: Vec3) -> Vec3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn glb(scene: &Scene, seen: &[Seen<'_>]) -> Vec<u8> {
    let mut bin: Vec<u8> = Vec::new();
    let (mut views, mut accessors, mut meshes, mut materials, mut nodes) =
        (Vec::new(), Vec::new(), Vec::new(), Vec::new(), Vec::new());
    for s in seen {
        let positions: Vec<f32> = s
            .triangles
            .iter()
            .flatten()
            .flatten()
            .map(|v| *v as f32)
            .collect();
        let mut lo = [f32::INFINITY; 3];
        let mut hi = [f32::NEG_INFINITY; 3];
        for q in positions.chunks(3) {
            for k in 0..3 {
                lo[k] = lo[k].min(q[k]);
                hi[k] = hi[k].max(q[k]);
            }
        }
        let at = bin.len();
        bin.extend(positions.iter().flat_map(|v| v.to_le_bytes()));
        views.push(json!({"buffer": 0, "byteOffset": at, "byteLength": positions.len() * 4}));
        accessors.push(json!({"bufferView": views.len() - 1, "componentType": 5126, "count": positions.len() / 3, "type": "VEC3", "min": lo, "max": hi}));
        materials.push(json!({"name": s.solid.id, "pbrMetallicRoughness": {"baseColorFactor": [s.albedo[0], s.albedo[1], s.albedo[2], 1.0]}}));
        meshes.push(json!({"name": s.solid.id, "primitives": [{"attributes": {"POSITION": accessors.len() - 1}, "material": materials.len() - 1}]}));
        nodes.push(json!({"name": s.solid.id, "mesh": meshes.len() - 1}));
    }
    let mut lights = Vec::new();
    for l in &scene.lights {
        let color = l.color;
        let (kind, matrix) = match l.kind {
            LightKind::Sun => ("directional", basis(l.dir.map(|v| -v))),
            LightKind::Spot => ("spot", {
                let mut m = basis(l.dir.map(|v| -v));
                m[12..15].copy_from_slice(&l.pos);
                m
            }),
            _ => ("point", {
                let mut m = basis([0.0, 0.0, 1.0]);
                m[12..15].copy_from_slice(&l.pos);
                m
            }),
        };
        let mut def = json!({"name": l.id, "type": kind, "color": color, "intensity": l.intensity});
        if l.kind == LightKind::Spot {
            def["spot"] = json!({"innerConeAngle": acos(l.cone[1].clamp(-1.0, 1.0)), "outerConeAngle": acos(l.cone[0].clamp(-1.0, 1.0))});
        }
        lights.push(def);
        nodes.push(json!({"name": l.id, "matrix": matrix, "extensions": {"KHR_lights_punctual": {"light": lights.len() - 1}}}));
    }
    let doc = json!({
        "asset": {"version": "2.0", "generator": "deep-canvas-scene3d light inputs"},
        "extensionsUsed": ["KHR_lights_punctual"],
        "extensions": {"KHR_lights_punctual": {"lights": lights}},
        "scene": 0,
        "scenes": [{"nodes": (0..nodes.len()).collect::<Vec<_>>(), "extras": {"sky": sky(scene)}}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": materials,
        "accessors": accessors,
        "bufferViews": views,
        "buffers": [{"byteLength": bin.len()}],
    });
    let mut text = doc.to_string().into_bytes();
    while !text.len().is_multiple_of(4) {
        text.push(b' ');
    }
    while !bin.len().is_multiple_of(4) {
        bin.push(0);
    }
    let total = 12 + 8 + text.len() + 8 + bin.len();
    let mut out = Vec::with_capacity(total);
    out.extend_from_slice(b"glTF");
    out.extend_from_slice(&2u32.to_le_bytes());
    out.extend_from_slice(&(total as u32).to_le_bytes());
    out.extend_from_slice(&(text.len() as u32).to_le_bytes());
    out.extend_from_slice(b"JSON");
    out.extend_from_slice(&text);
    out.extend_from_slice(&(bin.len() as u32).to_le_bytes());
    out.extend_from_slice(b"BIN\0");
    out.extend_from_slice(&bin);
    out
}

type Face<'a> = (&'a [Vec3; 3], &'a Vec3);

const MARGIN: f64 = 1e-6;

fn beside_each_line<'a>(seen: &'a [Seen<'_>], grid: &Grid, axis: usize) -> Vec<Vec<Face<'a>>> {
    let [a, b] = [(axis + 1) % 3, (axis + 2) % 3];
    let mut lines = vec![Vec::new(); (grid.cells[a] * grid.cells[b]) as usize];
    for face in seen.iter().flat_map(|s| s.triangles.iter().zip(&s.outward)) {
        let [across, down] = [a, b].map(|k| {
            let cells = f64::from(grid.cells[k]) / (grid.hi[k] - grid.lo[k]);
            let line = |v: f64| (v - grid.lo[k]) * cells - 0.5;
            let along = face.0.map(|q| q[k]);
            let lo = along.into_iter().fold(f64::INFINITY, f64::min) - MARGIN;
            let hi = along.into_iter().fold(f64::NEG_INFINITY, f64::max) + MARGIN;
            line(lo).ceil() as u32..grid.cells[k].min((line(hi).floor() + 1.0) as u32)
        });
        for j in down {
            for i in across.clone() {
                lines[(j * grid.cells[a] + i) as usize].push(face);
            }
        }
    }
    lines
}

fn nearest(faces: &[Face<'_>], o: Vec3, d: Vec3) -> Option<(f64, bool)> {
    let mut best: Option<(f64, bool)> = None;
    for (t, n) in faces {
        let e1 = sub(t[1], t[0]);
        let e2 = sub(t[2], t[0]);
        let h = cross(d, e2);
        let det = dot(e1, h);
        if det.abs() < 1e-14 {
            continue;
        }
        let s = sub(o, t[0]);
        let u = dot(s, h) / det;
        if !(0.0..=1.0).contains(&u) {
            continue;
        }
        let q = cross(s, e1);
        let v = dot(d, q) / det;
        if v < 0.0 || u + v > 1.0 {
            continue;
        }
        let dist = dot(e2, q) / det;
        if dist > 1e-9 && best.is_none_or(|(b, _)| dist < b) {
            best = Some((dist, dot(**n, d) > 0.0));
        }
    }
    best
}

fn sub(a: Vec3, b: Vec3) -> Vec3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn dot(a: Vec3, b: Vec3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

pub fn visibility(scene: &Scene, p: &Probe, g: &Irradiance) -> Vec<[f32; VISIBILITY]> {
    let seen = seen(scene, p, g);
    let grid = grid(p, g);
    let [nx, ny, nz] = grid.cells;
    let lines: [_; 3] = std::array::from_fn(|axis| beside_each_line(&seen, &grid, axis));
    let mut out = Vec::with_capacity((nx * ny * nz) as usize);
    for z in 0..nz {
        for y in 0..ny {
            for x in 0..nx {
                let at: Vec3 = std::array::from_fn(|k| {
                    let i = [x, y, z][k];
                    grid.lo[k]
                        + (f64::from(i) + 0.5) / f64::from(grid.cells[k])
                            * (grid.hi[k] - grid.lo[k])
                });
                let mut cell = [0.0f32; VISIBILITY];
                let mut backs = 0;
                for (slot, d) in [
                    [1.0, 0.0, 0.0],
                    [-1.0, 0.0, 0.0],
                    [0.0, 1.0, 0.0],
                    [0.0, -1.0, 0.0],
                    [0.0, 0.0, 1.0],
                    [0.0, 0.0, -1.0],
                ]
                .into_iter()
                .enumerate()
                {
                    let axis = slot / 2;
                    let [a, b] = [(axis + 1) % 3, (axis + 2) % 3];
                    let line = [x, y, z][b] * grid.cells[a] + [x, y, z][a];
                    cell[slot] = match nearest(&lines[axis][line as usize], at, d) {
                        Some((dist, back)) => {
                            backs += usize::from(back);
                            (dist as f32).min(OPEN)
                        }
                        None => OPEN,
                    };
                }
                cell[6] = if backs as f64 / 6.0 <= g.validity {
                    1.0
                } else {
                    0.0
                };
                out.push(cell);
            }
        }
    }
    out
}

pub const CELL: usize = 12 + VISIBILITY;

#[derive(Clone, Debug, PartialEq)]
pub struct Ready {
    pub id: String,
    pub sha: String,
    pub grid: Grid,
    pub bias: f64,
    pub cells: Vec<f32>,
}

pub fn ready(
    scene: &Scene,
    p: &Probe,
    g: &Irradiance,
    sha: &str,
    bytes: &[u8],
) -> Result<Ready, String> {
    let grid = grid(p, g);
    let len = bytes
        .get(..4)
        .map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]) as usize)
        .ok_or("the grid holds no header length")?;
    let head: Value = bytes
        .get(4..4 + len)
        .and_then(|h| serde_json::from_slice(h).ok())
        .ok_or("the grid's header isn't JSON")?;
    if head["cells"] != json!(grid.cells) {
        return Err(format!(
            "the grid holds cells {}, not the probe's {:?}",
            head["cells"], grid.cells
        ));
    }
    let n = grid.cells.iter().product::<u32>() as usize;
    let body = &bytes[4 + len..];
    if body.len() != n * 12 * 4 {
        return Err(format!(
            "the grid holds {} bytes of values, not {}",
            body.len(),
            n * 48
        ));
    }
    let vis = visibility(scene, p, g);
    let mut cells = Vec::with_capacity(n * CELL);
    for (c, v) in vis.iter().enumerate() {
        cells.extend(
            body[c * 48..(c + 1) * 48]
                .as_chunks::<4>()
                .0
                .iter()
                .map(|b| f32::from_le_bytes(*b)),
        );
        cells.extend_from_slice(v);
    }
    Ok(Ready {
        id: p.id.clone(),
        sha: sha.to_string(),
        grid,
        bias: g.bias,
        cells,
    })
}

pub fn traced(scene: &Scene, p: &Probe, g: &Irradiance, key: &str) -> Ready {
    let cells = (visibility(scene, p, g).iter())
        .flat_map(|v| [0.0; 12].into_iter().chain(v.iter().copied()))
        .collect();
    Ready {
        id: p.id.clone(),
        sha: format!("{TRACED}{key}"),
        grid: grid(p, g),
        bias: g.bias,
        cells,
    }
}

#[cfg(test)]
mod tests;
