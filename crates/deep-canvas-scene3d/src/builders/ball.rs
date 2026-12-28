use deep_canvas::ops::{atan2, cos, sin, sqrt};
use serde_json::Value;

use super::{count, positive, text, tri_facing, Fault, Plants};
use crate::geom::{add, cross, dot, length, scale, sub, unit, Mesh, V3};
fn base_solid(base: &str) -> (Vec<V3>, Vec<[usize; 3]>) {
    let phi = (1.0 + sqrt(5.0)) / 2.0;
    if base == "dodeca" {
        return dodeca(phi);
    }
    let corners: Vec<V3> = if base == "tetra" {
        vec![
            [1.0, 1.0, 1.0],
            [-1.0, -1.0, 1.0],
            [-1.0, 1.0, -1.0],
            [1.0, -1.0, -1.0],
        ]
    } else if base == "octa" {
        vec![
            [1.0, 0.0, 0.0],
            [-1.0, 0.0, 0.0],
            [0.0, 1.0, 0.0],
            [0.0, -1.0, 0.0],
            [0.0, 0.0, 1.0],
            [0.0, 0.0, -1.0],
        ]
    } else {
        let mut c = Vec::new();
        for a in [-1.0, 1.0] {
            for b in [-phi, phi] {
                c.push([0.0, a, b]);
                c.push([a, b, 0.0]);
                c.push([b, 0.0, a]);
            }
        }
        c
    };
    let edge = corners
        .iter()
        .skip(1)
        .map(|c| length(sub(*c, corners[0])))
        .fold(f64::INFINITY, f64::min);
    let near = |a: usize, b: usize| (length(sub(corners[a], corners[b])) - edge).abs() < 1e-9;
    let mut faces = Vec::new();
    for i in 0..corners.len() {
        for j in i + 1..corners.len() {
            for k in j + 1..corners.len() {
                if near(i, j) && near(j, k) && near(i, k) {
                    faces.push([i, j, k]);
                }
            }
        }
    }
    (corners.iter().map(|c| unit(*c)).collect(), faces)
}

const BASES: &[&str] = &["tetra", "octa", "icosa", "dodeca"];

fn dodeca(phi: f64) -> (Vec<V3>, Vec<[usize; 3]>) {
    let r = 1.0 / phi;
    let mut c: Vec<V3> = Vec::new();
    for x in [-1.0, 1.0] {
        for y in [-1.0, 1.0] {
            for z in [-1.0, 1.0] {
                c.push([x, y, z]);
            }
        }
    }
    for a in [-1.0, 1.0] {
        for b in [-1.0, 1.0] {
            c.push([0.0, a * r, b * phi]);
            c.push([a * r, b * phi, 0.0]);
            c.push([b * phi, 0.0, a * r]);
        }
    }
    let mut faces = Vec::new();
    for a in [-1.0, 1.0] {
        for b in [-phi, phi] {
            for d in [[0.0, a, b], [a, b, 0.0], [b, 0.0, a]] {
                let d = unit(d);
                let mut near: Vec<(f64, usize)> = c
                    .iter()
                    .enumerate()
                    .map(|(i, v)| (-dot(unit(*v), d), i))
                    .collect();
                near.sort_by(|x, y| x.0.total_cmp(&y.0).then(x.1.cmp(&y.1)));
                let five: Vec<usize> = near[..5].iter().map(|n| n.1).collect();
                let e1 = unit(sub(unit(c[five[0]]), scale(d, dot(unit(c[five[0]]), d))));
                let e2 = cross(d, e1);
                let mut around: Vec<(f64, usize)> = five
                    .iter()
                    .map(|&i| {
                        let v = unit(c[i]);
                        (atan2(dot(v, e2), dot(v, e1)), i)
                    })
                    .collect();
                around.sort_by(|x, y| x.0.total_cmp(&y.0));
                for k in 1..4 {
                    faces.push([around[0].1, around[k].1, around[k + 1].1]);
                }
            }
        }
    }
    (c.iter().map(|v| unit(*v)).collect(), faces)
}

fn ball_kind(p: &Value) -> Result<(&str, f64), Fault> {
    let t = text(p, "tessellation", "uv", &["uv", "geodesic"])?;
    Ok((t, positive(p, "radius", 0.5)?))
}

pub(super) fn ball_count(p: &Value) -> Result<(u64, u64), Fault> {
    let (t, _) = ball_kind(p)?;
    if t == "uv" {
        let s = count(p, "segments", 32, 4, 1024)?;
        let h = (s / 2).max(2);
        return Ok(((s + 1) * (h + 1), 2 * s * (h - 1)));
    }
    let base = text(p, "base", "icosa", BASES)?;
    let d = count(p, "detail", 0, 0, 5)?;
    let faces = match base {
        "tetra" => 4,
        "octa" => 8,
        "dodeca" => 36,
        _ => 20,
    };
    let tris = faces * (d + 1) * (d + 1);
    Ok((3 * tris, tris))
}

pub(super) fn ball(p: &Value, plants: Plants) -> Result<Mesh, Fault> {
    let (t, radius) = ball_kind(p)?;
    let mut m = Mesh::default();
    if t == "uv" {
        let s = count(p, "segments", 32, 4, 1024)? as usize;
        let h = (s / 2).max(2);
        let pi = core::f64::consts::PI;
        for j in 0..=h {
            let phi = pi * j as f64 / h as f64;
            for i in 0..=s {
                let th = 2.0 * pi * i as f64 / s as f64;
                let n = [sin(phi) * cos(th), cos(phi), sin(phi) * sin(th)];
                m.vertex(scale(n, radius), n);
            }
        }
        let at = |j: usize, i: usize| (j * (s + 1) + i) as u32;
        for j in 0..h {
            for i in 0..s {
                let face = (j * s + i) as u32;
                let (a, b, c, d) = (at(j, i), at(j + 1, i), at(j + 1, i + 1), at(j, i + 1));
                let mid = unit(add(m.positions[a as usize], m.positions[c as usize]));
                tri_facing(&mut m, a, b, c, mid, face);
                tri_facing(&mut m, a, c, d, mid, face);
            }
        }
        m.close("solid", 0, 0);
        return Ok(m);
    }
    let base = text(p, "base", "icosa", BASES)?;
    let d = count(p, "detail", 0, 0, 5)? as usize;
    let r = if plants.ball_scaled {
        radius * 1.01
    } else {
        radius
    };
    let (corners, faces) = base_solid(base);
    let n = d + 1;
    for [a, b, c] in &faces {
        let (pa, pb, pc) = (corners[*a], corners[*b], corners[*c]);
        let at = |i: usize, j: usize| -> V3 {
            let k = (n - i - j) as f64;
            let q = scale(
                add(add(scale(pa, k), scale(pb, i as f64)), scale(pc, j as f64)),
                1.0 / n as f64,
            );
            unit(q)
        };
        let flat = d == 0;
        let tri = |m: &mut Mesh, x: V3, y: V3, z: V3| {
            let face_n = unit(cross(sub(y, x), sub(z, x)));
            let out = unit(add(add(x, y), z));
            let face_n = if crate::geom::dot(face_n, out) < 0.0 {
                scale(face_n, -1.0)
            } else {
                face_n
            };
            let ids = [x, y, z].map(|q| m.vertex(scale(q, r), if flat { face_n } else { q }));
            let face = m.triangles() as u32;
            tri_facing(m, ids[0], ids[1], ids[2], out, face);
        };
        for i in 0..n {
            for j in 0..n - i {
                tri(&mut m, at(i, j), at(i + 1, j), at(i, j + 1));
                if i + j + 2 <= n {
                    tri(&mut m, at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
                }
            }
        }
    }
    m.close("solid", 0, 0);
    Ok(m)
}
