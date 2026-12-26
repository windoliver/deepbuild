use std::ops::Range;
use std::sync::{Arc, Mutex, OnceLock};

use deep_canvas::ops::sqrt;

use crate::geom::{cross, dot, sub, Mesh, V3};

const ROUND_WITHIN_COS: f64 = 0.7547;
const FLAT_WITHIN_COS: f64 = 0.9976;
const STRAIGHT_WITHIN_COS: f64 = 0.99996;
const BENDS_FAR_TIGHTER: f64 = 8.0;
const BULGES_PAST_THE_ERROR: f64 = 1.5;
const STEPS_BETWEEN_NORMALS: f64 = 1024.0;

#[derive(Debug)]
struct Rounding {
    sharp: Vec<bool>,
    bulges: Vec<f64>,
}

#[derive(Debug)]
struct Whole {
    meshes: Mutex<Vec<Arc<Mesh>>>,
    rounding: OnceLock<Rounding>,
}

#[derive(Clone, Debug)]
pub struct RoundedAs {
    whole: Arc<Whole>,
    own: Range<usize>,
    off: f64,
}

impl PartialEq for RoundedAs {
    fn eq(&self, other: &RoundedAs) -> bool {
        (&self.own, self.off) == (&other.own, other.off)
    }
}

impl RoundedAs {
    pub fn of(mesh: &Arc<Mesh>) -> RoundedAs {
        (mesh.rounded_as.clone()).unwrap_or_else(|| RoundedAs::one_whole(vec![mesh.clone()]))
    }

    pub fn one_whole(meshes: Vec<Arc<Mesh>>) -> RoundedAs {
        RoundedAs {
            own: 0..meshes.iter().map(|m| m.positions.len()).sum(),
            off: 0.0,
            whole: Arc::new(Whole {
                meshes: Mutex::new(meshes),
                rounding: OnceLock::new(),
            }),
        }
    }

    pub fn within(&self, own: Range<usize>) -> RoundedAs {
        RoundedAs {
            own,
            ..self.clone()
        }
    }

    pub fn off_by(&self, off: f64) -> RoundedAs {
        RoundedAs {
            off,
            ..self.clone()
        }
    }

    pub fn meshes(&self) -> Vec<Arc<Mesh>> {
        (self.whole.meshes.lock()).map_or_else(|_| Vec::new(), |meshes| meshes.clone())
    }

    fn rounding(&self) -> &Rounding {
        self.whole.rounding.get_or_init(|| {
            let meshes = (self.whole.meshes.lock())
                .map_or_else(|_| Vec::new(), |mut meshes| std::mem::take(&mut *meshes));
            Rounding::of(&meshes.iter().map(|m| &**m).collect::<Vec<_>>())
        })
    }
}

pub fn sharp_corners(m: &Mesh) -> Vec<bool> {
    match &m.rounded_as {
        Some(part) if part.own.len() == m.positions.len() => {
            part.rounding()
                .sharp_in(part.own.clone(), (m, &m.indices), part.off)
        }
        _ => Rounding::of(&[m]).sharp,
    }
}

pub fn sharp_at_any_level(m: &Arc<Mesh>) -> Vec<bool> {
    let part = RoundedAs::of(m);
    let coarse = (m.lods.iter()).map(|(level, error)| (level, error * m.lod_extent));
    let levels = std::iter::once((&m.indices, 0.0)).chain(coarse);
    let marks =
        levels.map(|(level, off)| (part.rounding()).sharp_in(part.own.clone(), (m, level), off));
    marks.fold(vec![false; m.positions.len()], |held, level| {
        held.iter().zip(level).map(|(a, b)| *a || b).collect()
    })
}

type Point<'a> = (&'a V3, &'a V3);

impl Rounding {
    fn of(meshes: &[&Mesh]) -> Rounding {
        let count = meshes.iter().map(|m| m.positions.len()).sum();
        if (meshes.iter()).any(|m| m.terrain.is_some() || m.normals.len() != m.positions.len()) {
            return Rounding {
                sharp: vec![true; count],
                bulges: vec![0.0; count],
            };
        }
        let points: Vec<Point> = meshes.iter().flat_map(|m| points(m)).collect();
        let one_of_each = one_of_each(&points);
        let mut faces: Vec<[usize; 3]> = Vec::new();
        let mut from = 0;
        for m in meshes {
            let own = corners(&m.indices, m.positions.len());
            faces.extend(own.map(|face| face.map(|i| one_of_each[from + i])));
            from += m.positions.len();
        }
        let leans: Vec<(f64, [f64; 3])> = (faces.iter())
            .map(|face| (bend(&points, *face), facing(&points, *face)))
            .collect();
        let mut sharp = vec![false; count];
        let mut bulges = vec![0.0_f64; count];
        let mut tightest = vec![0.0_f64; count];
        let mut straightest = vec![1.0_f64; count];
        for (face, (bend, facing)) in faces.iter().zip(&leans) {
            for (i, cos) in face.iter().zip(facing) {
                tightest[*i] = tightest[*i].max(*bend);
                straightest[*i] = straightest[*i].min(*cos);
            }
            for (p, q) in sides(*face) {
                let bulge = bulge(points[p], points[q]);
                for i in [p, q] {
                    bulges[i] = bulges[i].max(bulge);
                }
            }
        }
        for (face, (bend, facing)) in faces.iter().zip(&leans) {
            let on_a_flat_side = face.iter().any(|i| straightest[*i] > STRAIGHT_WITHIN_COS);
            for (i, cos) in face.iter().zip(facing) {
                let flat = on_a_flat_side || bend * BENDS_FAR_TIGHTER < tightest[*i];
                let within = [ROUND_WITHIN_COS, FLAT_WITHIN_COS][usize::from(flat)];
                sharp[*i] |= *cos < within;
            }
        }
        Rounding {
            sharp: one_of_each.iter().map(|i| sharp[*i]).collect(),
            bulges: one_of_each.iter().map(|i| bulges[*i]).collect(),
        }
    }

    fn sharp_in(&self, own: Range<usize>, (m, indices): (&Mesh, &[u32]), off: f64) -> Vec<bool> {
        let (Some(sharp), Some(bulges)) = (self.sharp.get(own.clone()), self.bulges.get(own))
        else {
            return Rounding::of(&[m]).sharp;
        };
        let mut sharp = sharp.to_vec();
        let points: Vec<Point> = points(m).collect();
        for (p, q) in corners(indices, points.len()).flat_map(sides) {
            let meant = off + bulges[p].max(bulges[q]);
            if bulge(points[p], points[q]) > BULGES_PAST_THE_ERROR * meant {
                (sharp[p], sharp[q]) = (true, true);
            }
        }
        sharp
    }
}

fn points(m: &Mesh) -> impl Iterator<Item = Point<'_>> {
    m.positions.iter().zip(&m.normals)
}

fn one_of_each(points: &[Point]) -> Vec<usize> {
    let place = |p: &V3| p.map(|x| (x + 0.0).to_bits());
    let leaning = |n: &V3| n.map(|x| (x * STEPS_BETWEEN_NORMALS).round() as i32);
    let mut in_order: Vec<_> = (points.iter().enumerate())
        .map(|(i, (p, n))| ((place(p), leaning(n)), i))
        .collect();
    in_order.sort_unstable();
    let mut first = vec![0; points.len()];
    for equal in in_order.chunk_by(|a, b| a.0 == b.0) {
        for (_, i) in equal {
            first[*i] = equal[0].1;
        }
    }
    first
}

fn corners(indices: &[u32], count: usize) -> impl Iterator<Item = [usize; 3]> + '_ {
    let faces = indices.as_chunks::<3>().0.iter();
    let faces = faces.map(|face| face.map(|i| i as usize));
    faces.filter(move |face| face.iter().all(|i| *i < count))
}

fn sides([a, b, c]: [usize; 3]) -> [(usize, usize); 3] {
    [(a, b), (b, c), (c, a)]
}

fn facing(points: &[Point], face: [usize; 3]) -> [f64; 3] {
    let [a, b, c] = face.map(|i| *points[i].0);
    let across = cross(sub(b, a), sub(c, a));
    face.map(|i| {
        let n = *points[i].1;
        let straight = sqrt(dot(across, across) * dot(n, n));
        match straight > 0.0 {
            true => dot(across, n).abs() / straight,
            false => 1.0,
        }
    })
}

fn bend(points: &[Point], face: [usize; 3]) -> f64 {
    let squared = sides(face).map(|(p, q)| {
        let ((from, before), (to, after)) = (points[p], points[q]);
        let (along, turned) = (sub(*to, *from), sub(*after, *before));
        dot(turned, turned) / dot(along, along).max(f64::MIN_POSITIVE)
    });
    sqrt(squared.into_iter().fold(0.0, f64::max))
}

fn bulge((from, before): Point, (to, after): Point) -> f64 {
    dot(sub(*to, *from), sub(*after, *before)).abs() / 8.0
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::geom::unit;
    use crate::lod::coarser;
    use deep_canvas::ops::{cos, rad, sin};

    fn column(sides: u32, rings: u32, tall: f64) -> Mesh {
        let around = |k: u32| std::f64::consts::TAU * f64::from(k) / f64::from(sides);
        let out = |k: u32| [cos(around(k)), 0.0, -sin(around(k))];
        let up = |r: u32| tall * f64::from(r) / f64::from(rings);
        let (positions, normals): (Vec<V3>, Vec<V3>) = (0..=rings)
            .flat_map(|r| (0..sides).map(move |k| ([out(k)[0], up(r), out(k)[2]], out(k))))
            .unzip();
        let faces: Vec<[u32; 3]> = (0..rings * sides)
            .flat_map(|k| {
                let beside = k / sides * sides + (k + 1) % sides;
                [[k, beside, beside + sides], [k, beside + sides, k + sides]]
            })
            .collect();
        Mesh {
            positions,
            normals,
            indices: faces.concat(),
            ..Mesh::default()
        }
    }

    #[test]
    fn a_corner_is_sharp_where_faces_meet_at_a_right_angle_and_not_on_a_column_of_five_sides() {
        assert_eq!(sharp_corners(&column(4, 1, 30.0)), [true; 8]);
        assert_eq!(sharp_corners(&column(5, 1, 30.0)), [false; 10]);
    }

    fn a_board(profile: &[([f64; 2], f64)]) -> Mesh {
        let normal = |lean: f64| [sin(rad(lean)), cos(rad(lean)), 0.0];
        let (positions, normals) = ([0.0, 1.0].iter())
            .flat_map(|deep| {
                (profile.iter()).map(|([x, y], lean)| ([*x, *y, *deep], normal(*lean)))
            })
            .unzip();
        let across = profile.len() as u32;
        Mesh {
            positions,
            normals,
            indices: (0..across - 1)
                .flat_map(|k| [k, k + 1, k + across + 1, k, k + across + 1, k + across])
                .collect(),
            ..Mesh::default()
        }
    }

    fn a_board_with_one_beveled_edge() -> Mesh {
        a_board(&[
            ([0.0, 0.0], 0.0),
            ([1.0, 0.0], 22.5),
            ([1.02, -0.02], 67.5),
            ([1.02, -1.02], 100.0),
            ([0.0, -1.02], 180.0),
        ])
    }

    #[test]
    fn a_flat_side_is_sharp_where_a_tight_bevel_or_a_hard_edge_leans_its_normals() {
        let sharp = sharp_corners(&a_board_with_one_beveled_edge());
        assert_eq!(sharp, [false, true, true, true, false].repeat(2));
    }

    #[test]
    fn a_flat_side_in_cells_is_sharp_where_a_wide_bevel_leans_its_last_cell() {
        let in_cells = a_board(&[
            ([0.0, 0.0], 0.0),
            ([0.25, 0.0], 0.0),
            ([0.5, 0.0], 22.5),
            ([0.6, -0.1], 67.5),
            ([0.6, -0.35], 90.0),
        ]);
        let expected = [false, false, true, true, false].repeat(2);
        assert_eq!(sharp_corners(&in_cells), expected);
    }

    #[test]
    fn a_seam_between_two_faces_changes_no_corner() {
        let whole = a_board_with_one_beveled_edge();
        let marks = sharp_corners(&whole);
        let of = |i: &u32| *i as usize;
        let rounded_by_the_exporter =
            |(k, i): (usize, &u32)| whole.normals[of(i)].map(|x| x + [6e-8, -6e-8][k % 2]);
        let every_face_apart = Mesh {
            positions: whole
                .indices
                .iter()
                .map(|i| whole.positions[of(i)])
                .collect(),
            normals: (whole.indices.iter().enumerate())
                .map(rounded_by_the_exporter)
                .collect(),
            indices: (0..).take(whole.indices.len()).collect(),
            ..Mesh::default()
        };
        let as_in_the_whole: Vec<bool> = whole.indices.iter().map(|i| marks[of(i)]).collect();
        assert_eq!(sharp_corners(&every_face_apart), as_in_the_whole);
    }

    fn level_of(finest: &Mesh, indices: &[u32], off: f64) -> Arc<Mesh> {
        let finest = Arc::new(finest.clone());
        let whole = RoundedAs::of(&finest);
        coarser((&finest, &whole), indices, off, 1.0, 7).mesh
    }

    #[test]
    fn a_level_is_sharp_where_its_normals_bulge_past_its_error_and_a_long_column_stays_round() {
        let rounds = 8 * 64;
        let one_tall_ring: Vec<u32> = (column(64, 1, 30.0).indices.iter())
            .map(|i| if *i < 64 { *i } else { *i - 64 + rounds })
            .collect();
        let level = |finest: &Mesh, off: f64| sharp_corners(&level_of(finest, &one_tall_ring, off));
        let round = column(64, 8, 30.0);
        assert_eq!(level(&round, 1e-9), vec![false; round.positions.len()]);
        let mut beveled = round.clone();
        for n in &mut beveled.normals[..64] {
            *n = unit([n[0], -0.5, n[2]]);
        }
        assert_eq!(sharp_corners(&beveled), vec![false; round.positions.len()]);
        assert_eq!(
            level(&beveled, 0.01)[..64],
            [true; 64],
            "far past its error"
        );
        assert_eq!(level(&beveled, 2.0)[..64], [false; 64], "within its error");
    }

    #[test]
    fn a_terrain_and_a_mesh_without_normals_are_sharp_all_over() {
        let round = column(64, 1, 1.0);
        let bare = Mesh {
            normals: Vec::new(),
            ..round.clone()
        };
        let plate = crate::terrain::Normals {
            key: 0,
            cols: 1,
            rows: 1,
            xz: vec![[0.0; 2]],
        };
        let terrain = Mesh {
            terrain: Some(Arc::new(plate)),
            ..round.clone()
        };
        let coarse = level_of(&terrain, &round.indices, 9.0);
        for mesh in [&bare, &terrain, &*coarse] {
            assert_eq!(sharp_corners(mesh), [true; 128]);
        }
    }
}
