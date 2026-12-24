use std::collections::HashMap;
use std::sync::{Arc, OnceLock};

use crate::geom::{cross, dot, sub, Mesh, V3};

const ROUND_WITHIN_COS: f64 = 0.7547;
const FLAT_WITHIN_COS: f64 = 0.9976;
const BENDS_FAR_TIGHTER: f64 = 8.0;
const BULGES_PAST_THE_ERROR: f64 = 1.5;

#[derive(Clone, Debug)]
struct Rounding {
    sharp: Vec<bool>,
    bulges: Vec<f64>,
}

#[derive(Clone, Debug)]
pub struct Finest {
    pub mesh: Arc<Mesh>,
    rounding: OnceLock<Rounding>,
}

impl Finest {
    pub fn of(mesh: &Arc<Mesh>) -> Arc<Finest> {
        Arc::new(Finest {
            mesh: mesh.clone(),
            rounding: OnceLock::new(),
        })
    }
}

impl PartialEq for Finest {
    fn eq(&self, other: &Finest) -> bool {
        self.mesh == other.mesh
    }
}

pub fn sharp_corners(m: &Mesh) -> Vec<bool> {
    match &m.finest {
        Some((finest, off)) if finest.mesh.positions.len() == m.positions.len() => {
            let rounding = finest.rounding.get_or_init(|| Rounding::of(&finest.mesh));
            rounding.sharp_at_a_level(m, *off)
        }
        _ => Rounding::of(m).sharp,
    }
}

impl Rounding {
    fn of(m: &Mesh) -> Rounding {
        let count = m.positions.len();
        if m.terrain.is_some() || m.normals.len() != count {
            return Rounding {
                sharp: vec![true; count],
                bulges: vec![0.0; count],
            };
        }
        let one_of_each = one_of_each(m);
        let faces: Vec<[usize; 3]> = corners(&m.indices, count)
            .map(|face| face.map(|i| one_of_each[i]))
            .collect();
        let mut sharp = vec![false; count];
        let mut bulges = vec![0.0_f64; count];
        let mut tightest = vec![0.0_f64; count];
        for face in &faces {
            let bend = bend(m, *face);
            for i in *face {
                tightest[i] = tightest[i].max(bend);
            }
            for (p, q) in sides(*face) {
                let bulge = bulge(m, p, q);
                for i in [p, q] {
                    bulges[i] = bulges[i].max(bulge);
                }
            }
        }
        for face in &faces {
            let [a, b, c] = face.map(|i| m.positions[i]);
            let across = cross(sub(b, a), sub(c, a));
            let bend = bend(m, *face);
            for i in *face {
                let n = m.normals[i];
                let straight = (dot(across, across) * dot(n, n)).sqrt();
                let within = if bend * BENDS_FAR_TIGHTER < tightest[i] {
                    FLAT_WITHIN_COS
                } else {
                    ROUND_WITHIN_COS
                };
                sharp[i] |= dot(across, n).abs() < within * straight;
            }
        }
        Rounding {
            sharp: one_of_each.iter().map(|i| sharp[*i]).collect(),
            bulges: one_of_each.iter().map(|i| bulges[*i]).collect(),
        }
    }

    fn sharp_at_a_level(&self, level: &Mesh, off: f64) -> Vec<bool> {
        let mut sharp = self.sharp.clone();
        if level.normals.len() == sharp.len() {
            for (p, q) in corners(&level.indices, sharp.len()).flat_map(sides) {
                let meant = off + self.bulges[p].max(self.bulges[q]);
                if bulge(level, p, q) > BULGES_PAST_THE_ERROR * meant {
                    (sharp[p], sharp[q]) = (true, true);
                }
            }
        }
        sharp
    }
}

fn one_of_each(m: &Mesh) -> Vec<usize> {
    let mut seen = HashMap::with_capacity(m.positions.len());
    let bits = |v: &V3| v.map(|x| (x + 0.0).to_bits());
    (m.positions.iter().zip(&m.normals))
        .enumerate()
        .map(|(i, (p, n))| *seen.entry((bits(p), bits(n))).or_insert(i))
        .collect()
}

fn corners(indices: &[u32], count: usize) -> impl Iterator<Item = [usize; 3]> + '_ {
    let faces = indices.as_chunks::<3>().0.iter();
    let faces = faces.map(|face| face.map(|i| i as usize));
    faces.filter(move |face| face.iter().all(|i| *i < count))
}

fn sides([a, b, c]: [usize; 3]) -> [(usize, usize); 3] {
    [(a, b), (b, c), (c, a)]
}

fn bend(m: &Mesh, face: [usize; 3]) -> f64 {
    let squared = sides(face).map(|(p, q)| {
        let along = sub(m.positions[q], m.positions[p]);
        let turned = sub(m.normals[q], m.normals[p]);
        dot(turned, turned) / dot(along, along).max(f64::MIN_POSITIVE)
    });
    squared.into_iter().fold(0.0, f64::max).sqrt()
}

fn bulge(m: &Mesh, p: usize, q: usize) -> f64 {
    let along = sub(m.positions[q], m.positions[p]);
    dot(along, sub(m.normals[q], m.normals[p])).abs() / 8.0
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::geom::unit;
    use crate::lod::coarser;

    fn column(sides: u32, rings: u32, tall: f64) -> Mesh {
        let around = |k: u32| std::f64::consts::TAU * f64::from(k) / f64::from(sides);
        let out = |k: u32| [around(k).cos(), 0.0, -around(k).sin()];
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

    fn a_board_with_one_beveled_edge() -> Mesh {
        let profile = [
            ([0.0, 0.0], 0.0),
            ([1.0, 0.0], 22.5),
            ([1.02, -0.02], 67.5),
            ([1.02, -1.02], 100.0),
            ([0.0, -1.02], 180.0),
        ];
        let at = |deep: f64| profile.map(|([x, y], _)| [x, y, deep]);
        let normals = profile.map(|(_, lean)| {
            let lean = f64::to_radians(lean);
            [lean.sin(), lean.cos(), 0.0]
        });
        Mesh {
            positions: [at(0.0), at(1.0)].concat(),
            normals: [normals, normals].concat(),
            indices: (0..4)
                .flat_map(|k| [k, k + 1, k + 6, k, k + 6, k + 5])
                .collect(),
            ..Mesh::default()
        }
    }

    #[test]
    fn a_flat_side_is_sharp_where_a_tight_bevel_or_a_hard_edge_leans_its_normals() {
        let sharp = sharp_corners(&a_board_with_one_beveled_edge());
        assert_eq!(sharp, [false, true, true, true, false].repeat(2));
    }

    #[test]
    fn a_seam_between_two_faces_changes_no_corner() {
        let whole = a_board_with_one_beveled_edge();
        let marks = sharp_corners(&whole);
        let of = |i: &u32| *i as usize;
        let every_face_apart = Mesh {
            positions: whole
                .indices
                .iter()
                .map(|i| whole.positions[of(i)])
                .collect(),
            normals: whole.indices.iter().map(|i| whole.normals[of(i)]).collect(),
            indices: (0..).take(whole.indices.len()).collect(),
            ..Mesh::default()
        };
        let as_in_the_whole: Vec<bool> = whole.indices.iter().map(|i| marks[of(i)]).collect();
        assert_eq!(sharp_corners(&every_face_apart), as_in_the_whole);
    }

    #[test]
    fn a_level_is_sharp_where_its_normals_bulge_past_its_error_and_a_long_column_stays_round() {
        let rounds = 8 * 64;
        let one_tall_ring: Vec<u32> = (column(64, 1, 30.0).indices.iter())
            .map(|i| if *i < 64 { *i } else { *i - 64 + rounds })
            .collect();
        let level = |finest: &Mesh, off: f64| {
            let finest = Finest::of(&Arc::new(finest.clone()));
            let level = coarser(&finest, &one_tall_ring, off, 1.0, 7);
            sharp_corners(&level.mesh)
        };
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
        let finest = Finest::of(&Arc::new(terrain.clone()));
        let coarse = coarser(&finest, &round.indices, 9.0, 1.0, 7);
        for mesh in [&bare, &terrain, &*coarse.mesh] {
            assert_eq!(sharp_corners(mesh), [true; 128]);
        }
    }
}
