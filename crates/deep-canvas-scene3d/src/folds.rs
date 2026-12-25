use std::collections::{BTreeMap, BTreeSet};

use crate::geom::{cross, dot, sub, unit, V3};

const LEANS_FURTHER_THAN_THE_FINEST: f64 = 0.4;
const BETTER: f64 = 0.05;
const ROUNDS: usize = 8;

type Face = [u32; 3];

struct Surface<'a> {
    positions: &'a [V3],
    normals: &'a [V3],
}

impl Surface<'_> {
    fn agreement(&self, face: Face) -> [f64; 3] {
        let [a, b, c] = face.map(|k| self.positions[k as usize]);
        let facing = unit(cross(sub(b, a), sub(c, a)));
        face.map(|k| dot(facing, self.normals[k as usize]))
    }

    fn worst(&self, two: [Face; 2]) -> f64 {
        two.map(|face| self.agreement(face))
            .concat()
            .into_iter()
            .fold(f64::INFINITY, f64::min)
    }

    fn turned(
        &self,
        faces: &[Face],
        around: &BTreeMap<u32, Vec<usize>>,
        nth: usize,
        folded: impl Fn(Face) -> bool,
    ) -> Option<(usize, [Face; 2])> {
        let turns = (0..3).filter_map(|k| {
            let [a, b, c] = [0, 1, 2].map(|n| faces[nth][(k + n) % 3]);
            let on = |from: u32, to: u32| -> Vec<usize> {
                let runs = |face: Face| (0..3).any(|n| [face[n], face[(n + 1) % 3]] == [from, to]);
                let beside = around[&a].iter().copied();
                beside.filter(|f| runs(faces[*f])).collect()
            };
            let (its_own, its_neighbours) = (on(a, b), on(b, a));
            let ([_], [other]) = (&its_own[..], &its_neighbours[..]) else {
                return None;
            };
            let d = faces[*other].into_iter().find(|v| ![a, b].contains(v))?;
            if around[&c].iter().any(|f| faces[*f].contains(&d)) {
                return None;
            }
            let two = [[a, d, c], [d, b, c]];
            let now = self.worst(two);
            let better = now > self.worst([faces[nth], faces[*other]]) + BETTER;
            (better && !two.into_iter().any(&folded)).then_some((now, *other, two))
        });
        turns
            .max_by(|x, y| x.0.total_cmp(&y.0))
            .map(|(_, other, two)| (other, two))
    }
}

pub fn laid_flat(
    positions: &[V3],
    normals: &[V3],
    finest: &[u32],
    mut level: Vec<u32>,
) -> Vec<u32> {
    let surface = Surface { positions, normals };
    let may_be_folded = |face: &Face| {
        let agreement = surface.agreement(*face);
        agreement
            .iter()
            .all(|d| *d < 1.0 - LEANS_FURTHER_THAN_THE_FINEST)
    };
    if !level.as_chunks::<3>().0.iter().any(may_be_folded) {
        return level;
    }
    let mut least = vec![1.0f64; positions.len()];
    for face in finest.as_chunks::<3>().0 {
        for (k, d) in face.iter().zip(surface.agreement(*face)) {
            least[*k as usize] = least[*k as usize].min(d);
        }
    }
    let folded = |face: Face| {
        (face.iter().zip(surface.agreement(face)))
            .all(|(k, d)| d < least[*k as usize] - LEANS_FURTHER_THAN_THE_FINEST)
    };
    let faces = level.as_chunks_mut::<3>().0;
    for _ in 0..ROUNDS {
        let all_folded: Vec<usize> = (0..faces.len()).filter(|f| folded(faces[*f])).collect();
        let corners = all_folded.iter().flat_map(|f| faces[*f]);
        let mut around: BTreeMap<u32, Vec<usize>> = corners.map(|k| (k, Vec::new())).collect();
        for (f, face) in faces.iter().enumerate() {
            for k in face {
                if let Some(beside) = around.get_mut(k) {
                    beside.push(f);
                }
            }
        }
        let mut moved = BTreeSet::new();
        for f in all_folded {
            if let Some((other, two)) = surface.turned(faces, &around, f, folded) {
                let corners = two.concat();
                if corners.iter().all(|k| !moved.contains(k)) {
                    [faces[f], faces[other]] = two;
                    moved.extend(corners);
                }
            }
        }
        if moved.is_empty() {
            break;
        }
    }
    level
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_edge_the_simplifier_folded_over_is_laid_the_other_way_and_a_crease_stays() {
        let positions = [
            [0.0, 0.0, 0.0],
            [2.0, 0.0, 0.0],
            [1.0, 0.05, -0.2],
            [1.0, -1.0, 0.0],
        ];
        let normals = [[0.0, 0.0, 1.0]; 4];
        let flat = vec![0, 3, 2, 3, 1, 2];
        let folded = vec![0, 1, 2, 1, 0, 3];
        let laid =
            |finest: &[u32], level: &[u32]| laid_flat(&positions, &normals, finest, level.to_vec());
        assert_eq!(laid(&flat, &folded), flat);
        assert_eq!(laid(&flat, &flat), flat);
        assert_eq!(
            laid(&folded, &folded),
            folded,
            "a crease the finest has too"
        );
        assert_eq!(laid(&flat, &folded[..3]), folded[..3], "nothing beside it");
        let three_on_an_edge = [&folded[..], &folded[3..]].concat();
        assert_eq!(laid(&flat, &three_on_an_edge), three_on_an_edge);
        let mut steep = positions;
        steep[2] = [1.0, -0.3, -1.2];
        assert_eq!(
            laid_flat(&steep, &normals, &[], folded.clone()),
            folded,
            "a turn that leaves both faces folded"
        );
    }
}
