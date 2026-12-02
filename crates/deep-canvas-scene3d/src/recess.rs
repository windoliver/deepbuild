use std::sync::Arc;

use deep_canvas::schedule::{Canonical, Hasher};
use serde_json::Value;

use crate::cut::inverse;
use crate::geom::{cross, dot, sub, unit, Mesh, V2, V3};
use crate::scene::{matmul, Affine3, Refused, Shape, Solid};

const FLAT: f64 = 1e-6;
const PROUD_REACH: f64 = 2e-4;
const LEAST_AREA: f64 = 1e-12;
const WHOLE_SHARE: f64 = 1.0 - 1e-12;

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Recess {
    pub depth: f64,
    pub bezel: f64,
}

impl Recess {
    pub(crate) fn read(given: Option<&Value>, path: &str) -> Result<Option<Recess>, Refused> {
        let Some(given) = given.filter(|v| !v.is_null()) else {
            return Ok(None);
        };
        let refused = |at: String| Refused {
            code: "out_of_range",
            path: at,
        };
        if !given.is_object() {
            return Err(refused(format!("{path}/recess")));
        }
        let length = |name: &str, least: f64, missing: Option<f64>| match given.get(name) {
            None => missing.ok_or_else(|| refused(format!("{path}/recess/{name}"))),
            Some(v) => v
                .as_f64()
                .filter(|x| x.is_finite() && *x >= least)
                .ok_or_else(|| refused(format!("{path}/recess/{name}"))),
        };
        let depth = length("depth", f64::MIN_POSITIVE, None)?;
        let bezel = length("bezel", 0.0, Some(0.0))?;
        Ok(Some(Recess { depth, bezel }))
    }

    fn reach(&self, height: f64) -> f64 {
        self.bezel * (1.0 + height / self.depth).clamp(0.0, 1.0)
    }
}

pub(crate) fn floor(at: &Affine3, recess: Recess) -> Affine3 {
    let mut out = *at;
    for row in &mut out {
        row[3] -= recess.depth * row[2];
    }
    out
}

fn apply(m: &Affine3, p: V3) -> V3 {
    std::array::from_fn(|r| m[r][0] * p[0] + m[r][1] * p[1] + m[r][2] * p[2] + m[r][3])
}

#[derive(Clone, Copy, PartialEq)]
struct Corner {
    at: V2,
    share: V3,
}

fn between(a: &Corner, b: &Corner, t: f64) -> Corner {
    Corner {
        at: std::array::from_fn(|k| a.at[k] + t * (b.at[k] - a.at[k])),
        share: std::array::from_fn(|k| a.share[k] + t * (b.share[k] - a.share[k])),
    }
}

fn area(polygon: &[Corner]) -> f64 {
    let twice: f64 = (0..polygon.len())
        .map(|k| {
            let (a, b) = (polygon[k].at, polygon[(k + 1) % polygon.len()].at);
            a[0] * b[1] - b[0] * a[1]
        })
        .sum();
    twice.abs() / 2.0
}

fn split(polygon: &[Corner], axis: usize, bound: f64, toward: f64) -> [Vec<Corner>; 2] {
    let side = |c: &Corner| toward * (c.at[axis] - bound);
    let mut halves = [Vec::new(), Vec::new()];
    for (k, a) in polygon.iter().enumerate() {
        let b = &polygon[(k + 1) % polygon.len()];
        let (da, db) = (side(a), side(b));
        if da >= 0.0 {
            halves[0].push(*a);
        }
        if da <= 0.0 {
            halves[1].push(*a);
        }
        if da * db < 0.0 {
            let crossing = between(a, b, da / (da - db));
            halves[0].push(crossing);
            halves[1].push(crossing);
        }
    }
    halves
}

fn outside_opening(triangle: [Corner; 3], half: V2) -> Option<Vec<Vec<Corner>>> {
    let mut inside = triangle.to_vec();
    let mut outside = Vec::new();
    for (axis, bound, toward) in [
        (0, -half[0], 1.0),
        (0, half[0], -1.0),
        (1, -half[1], 1.0),
        (1, half[1], -1.0),
    ] {
        let [kept, cut] = split(&inside, axis, bound, toward);
        if cut.len() >= 3 && area(&cut) > LEAST_AREA {
            outside.push(cut);
        }
        inside = kept;
        if inside.len() < 3 {
            return None;
        }
    }
    (area(&inside) > LEAST_AREA).then_some(outside)
}

fn blended(mesh: &mut Mesh, ids: [u32; 3], share: V3) -> u32 {
    if let Some(k) = share.iter().position(|s| *s >= WHOLE_SHARE) {
        return ids[k];
    }
    let at = ids.map(|i| i as usize);
    let mix3 = |values: &[V3]| -> V3 {
        std::array::from_fn(|c| (0..3).map(|k| share[k] * values[at[k]][c]).sum())
    };
    let mix2 = |values: &[V2]| -> V2 {
        std::array::from_fn(|c| (0..3).map(|k| share[k] * values[at[k]][c]).sum())
    };
    let count = mesh.positions.len();
    let (p, n) = (mix3(&mesh.positions), unit(mix3(&mesh.normals)));
    let uv0 = (mesh.uv0.len() == count).then(|| mix2(&mesh.uv0));
    let uv1 = (mesh.uv1.len() == count).then(|| mix2(&mesh.uv1));
    let attributes: Vec<f64> = mesh
        .attributes
        .values()
        .map(|values| (0..3).map(|k| share[k] * values[at[k]]).sum())
        .collect();
    let id = mesh.vertex(p, n);
    mesh.uv0.extend(uv0);
    mesh.uv1.extend(uv1);
    for (values, v) in mesh.attributes.values_mut().zip(attributes) {
        values[id as usize] = v;
    }
    id
}

fn opened(mesh: &Mesh, to_face: &Affine3, half: V2, recess: Recess) -> Mesh {
    let mut out = mesh.clone();
    let mut indices = Vec::with_capacity(mesh.indices.len());
    let mut pieces: Vec<Vec<u32>> = Vec::with_capacity(mesh.triangles());
    for t in 0..mesh.triangles() {
        let ids: [u32; 3] = std::array::from_fn(|k| mesh.indices[3 * t + k]);
        let seen = ids.map(|i| apply(to_face, mesh.positions[i as usize]));
        let heights = seen.map(|q| q[2]);
        let (low, high) = (
            heights.iter().copied().fold(f64::INFINITY, f64::min),
            heights.iter().copied().fold(f64::NEG_INFINITY, f64::max),
        );
        let layer = high - low <= FLAT && high <= PROUD_REACH && low >= -recess.depth - FLAT;
        let grown = recess.reach(low);
        let corners: [Corner; 3] = std::array::from_fn(|k| Corner {
            at: [seen[k][0], seen[k][1]],
            share: std::array::from_fn(|c| f64::from(u8::from(c == k))),
        });
        let cut = layer
            .then(|| outside_opening(corners, [half[0] + grown, half[1] + grown]))
            .flatten();
        let first = (indices.len() / 3) as u32;
        match cut {
            None => indices.extend(ids),
            Some(outside) => {
                for polygon in outside {
                    let fan: Vec<u32> = polygon
                        .iter()
                        .map(|c| blended(&mut out, ids, c.share))
                        .collect();
                    for k in 1..fan.len() - 1 {
                        indices.extend([fan[0], fan[k], fan[k + 1]]);
                    }
                }
            }
        }
        pieces.push((first..(indices.len() / 3) as u32).collect());
    }
    let spread = |tris: &[u32]| -> Vec<u32> {
        tris.iter()
            .flat_map(|t| pieces[*t as usize].iter().copied())
            .collect()
    };
    let per_triangle = |values: &[f64]| -> Vec<f64> {
        (pieces.iter().zip(values))
            .flat_map(|(made, v)| std::iter::repeat_n(*v, made.len()))
            .collect()
    };
    out.faces = (pieces.iter().zip(&mesh.faces))
        .flat_map(|(made, f)| std::iter::repeat_n(*f, made.len()))
        .collect();
    out.weak = (pieces.iter().zip(&mesh.weak))
        .flat_map(|(made, w)| std::iter::repeat_n(*w, made.len()))
        .collect();
    for values in out.face_attributes.values_mut() {
        *values = per_triangle(values);
    }
    for tris in out.parts.values_mut() {
        *tris = spread(tris);
    }
    for (tris, _) in out.closed.values_mut() {
        *tris = spread(tris);
    }
    out.indices = indices;
    out.tangents.clear();
    out.lods.clear();
    out
}

fn lining(owner: &Mesh, at: &Affine3, model: &Affine3, half: V2, recess: Recess) -> Mesh {
    let mut out = Mesh::default();
    let from_face = matmul(&inverse(model), at);
    let (uv0, uv1) = (
        owner.uv0.len() == owner.positions.len(),
        owner.uv1.len() == owner.positions.len(),
    );
    let ring = |grow: f64, z: f64| -> [V3; 4] {
        let (x, y) = (half[0] + grow, half[1] + grow);
        [[-x, y, z], [x, y, z], [x, -y, z], [-x, -y, z]]
    };
    let (lip, bed) = (ring(recess.bezel, 0.0), ring(0.0, -recess.depth));
    let mut face = |corners: [V3; 4], normal: V3| {
        let toward: V3 = std::array::from_fn(|r| (0..3).map(|c| at[r][c] * normal[c]).sum());
        let n = unit(std::array::from_fn(|c| {
            (0..3).map(|r| model[r][c] * toward[r]).sum()
        }));
        let placed = corners.map(|q| apply(&from_face, q));
        let ids = placed.map(|p| out.vertex(p, n));
        if uv0 {
            out.uv0.extend(corners.map(|q| [q[0], q[1]]));
        }
        if uv1 {
            out.uv1.extend([[0.0; 2]; 4]);
        }
        let wound = dot(
            cross(sub(placed[1], placed[0]), sub(placed[2], placed[0])),
            n,
        ) >= 0.0;
        let id = out.next_face();
        match wound {
            true => out.quad(ids[0], ids[1], ids[2], ids[3], id),
            false => out.quad(ids[3], ids[2], ids[1], ids[0], id),
        }
    };
    let slope = |across: V3| -> V3 {
        std::array::from_fn(|c| {
            -recess.depth * across[c] + f64::from(u8::from(c == 2)) * recess.bezel
        })
    };
    for (k, across) in [
        [0.0, 1.0, 0.0],
        [1.0, 0.0, 0.0],
        [0.0, -1.0, 0.0],
        [-1.0, 0.0, 0.0],
    ]
    .into_iter()
    .enumerate()
    {
        let next = (k + 1) % 4;
        face([lip[k], lip[next], bed[next], bed[k]], slope(across));
    }
    face(bed, [0.0, 0.0, 1.0]);
    out
}

pub(crate) fn cut(owner: &mut Solid, at: &Affine3, size: V2, recess: Recess) -> bool {
    let Some(mesh) = owner.mesh.clone() else {
        return false;
    };
    let plain = mesh.typed.is_empty()
        && mesh.sway.is_none()
        && mesh.cycle.is_none()
        && mesh.terrain.is_none()
        && mesh.horizon.is_none();
    if !plain {
        return false;
    }
    let half = [size[0] / 2.0, size[1] / 2.0];
    let to_face = matmul(&inverse(at), &owner.model);
    let mut dented = opened(&mesh, &to_face, half, recess);
    dented.append(&lining(&mesh, at, &owner.model, half, recess), "");
    let mut key = Hasher::new("scene3d.mesh");
    key.bytes(&dented.canonical_bytes());
    let key = key.finish().0;
    owner.shape = Shape::Built(u64::from_le_bytes([
        key[0], key[1], key[2], key[3], key[4], key[5], key[6], key[7],
    ]));
    owner.mesh = Some(Arc::new(dented));
    owner.lod = None;
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    const IN_PLACE: Affine3 = [
        [1.0, 0.0, 0.0, 0.0],
        [0.0, 1.0, 0.0, 0.0],
        [0.0, 0.0, 1.0, 0.0],
    ];
    const RECESS: Recess = Recess {
        depth: 0.25,
        bezel: 0.125,
    };
    const HALF_WINDOW: V2 = [0.5, 0.25];

    fn face_two_metres_square() -> Mesh {
        let mut m = Mesh::default();
        m.polygon(
            &[
                [-1.0, -1.0, 0.0],
                [1.0, -1.0, 0.0],
                [1.0, 1.0, 0.0],
                [-1.0, 1.0, 0.0],
            ],
            &[],
        );
        m
    }

    fn area_where(mesh: &Mesh, keeps: impl Fn([V3; 3]) -> bool) -> f64 {
        (0..mesh.triangles())
            .map(|t| [0, 1, 2].map(|k| mesh.positions[mesh.indices[3 * t + k] as usize]))
            .filter(|corners| keeps(*corners))
            .map(|[a, b, c]| crate::geom::length(cross(sub(b, a), sub(c, a))) / 2.0)
            .sum()
    }

    #[test]
    fn a_cut_face_loses_the_window_grown_by_the_bezel_and_keeps_the_rest() {
        let cut = opened(&face_two_metres_square(), &IN_PLACE, HALF_WINDOW, RECESS);
        let opening = 1.25 * 0.75;
        assert!((area_where(&cut, |_| true) - (4.0 - opening)).abs() < 1e-12);
        let in_opening = |[a, b, c]: [V3; 3]| {
            let middle: V3 = std::array::from_fn(|k| (a[k] + b[k] + c[k]) / 3.0);
            middle[0].abs() < 0.625 && middle[1].abs() < 0.375
        };
        assert_eq!(area_where(&cut, in_opening), 0.0);
    }

    #[test]
    fn the_lining_is_a_floor_the_window_wide_and_four_walls_leaning_out_to_the_opening() {
        let lined = lining(
            &face_two_metres_square(),
            &IN_PLACE,
            &IN_PLACE,
            HALF_WINDOW,
            RECESS,
        );
        let on_floor = |corners: [V3; 3]| corners.iter().all(|p| (p[2] + 0.25).abs() < 1e-12);
        assert!((area_where(&lined, on_floor) - 0.5).abs() < 1e-12);
        let slant = deep_canvas::ops::sqrt(0.25 * 0.25 + 0.125 * 0.125);
        let walls = slant * (1.0 + 1.25 + 0.5 + 0.75);
        assert!((area_where(&lined, |c| !on_floor(c)) - walls).abs() < 1e-12);
    }
}
