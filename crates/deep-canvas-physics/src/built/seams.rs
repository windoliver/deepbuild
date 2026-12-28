use std::collections::BTreeMap;

use super::geom::{add, cross, dot, length, lerp, order, scaled, sub, unit, V3};
use super::hull::unique;
use super::polygon::{area, clip, edges, facing, Cut, Polygon};

const MOST_PATCHES: usize = 8;
const MOST_SEAMS: usize = 24;
const MOST_FOLDS: usize = 2048;
const FOLDED_IN: f64 = -0.1;
const SAME_WAY: f64 = 0.966;
const SAME_PLACE: f64 = 0.02;

struct Fold {
    faces: [usize; 2],
    ends: [V3; 2],
    turn: f64,
}

#[derive(Default)]
pub struct Seam {
    n: V3,
    d: f64,
    normals: V3,
    middles: V3,
    weight: f64,
    ends: Vec<V3>,
}

pub struct Surface<'a> {
    polygons: &'a [Polygon],
    normals: Vec<V3>,
    folds: Vec<Fold>,
    open: Vec<bool>,
}

#[derive(Clone, Copy, PartialEq)]
enum Side {
    Above,
    Below,
    Near,
    Across,
}

fn first(firsts: &mut [usize], mut i: usize) -> usize {
    while firsts[i] != i {
        firsts[i] = firsts[firsts[i]];
        i = firsts[i];
    }
    i
}

impl<'a> Surface<'a> {
    pub fn of(polygons: &'a [Polygon], eps: f64) -> Self {
        let normals: Vec<V3> = polygons
            .iter()
            .map(|p| facing(p, eps).unwrap_or([0.0; 3]))
            .collect();
        let known = unique(&polygons.concat());
        let id = |q: V3| known.partition_point(|p| order(p, &q.map(|c| c + 0.0)).is_lt());
        let mut sides: BTreeMap<[usize; 2], Vec<(usize, V3, V3)>> = BTreeMap::new();
        for (face, poly) in polygons.iter().enumerate() {
            for (a, b) in edges(poly) {
                let mut edge = [id(a), id(b)];
                edge.sort_unstable();
                sides.entry(edge).or_default().push((face, a, b));
            }
        }
        let mut open = vec![false; polygons.len()];
        let mut folds = Vec::new();
        for faces in sides.into_values() {
            match faces[..] {
                [(f, a, b), (g, c, _)] if a != c => folds.push(Fold {
                    faces: [f, g],
                    ends: [a, b],
                    turn: unit(sub(b, a)).map_or(0.0, |e| dot(cross(normals[f], normals[g]), e)),
                }),
                _ => faces.iter().for_each(|(f, ..)| open[*f] = true),
            }
        }
        Surface {
            polygons,
            normals,
            folds,
            open,
        }
    }

    fn joined(&self, across: impl Fn(&&Fold) -> bool) -> Vec<usize> {
        let mut firsts: Vec<usize> = (0..self.polygons.len()).collect();
        for fold in self.folds.iter().filter(across) {
            let [a, b] = fold.faces.map(|f| first(&mut firsts, f));
            firsts[a.max(b)] = a.min(b);
        }
        (0..firsts.len()).map(|i| first(&mut firsts, i)).collect()
    }

    pub fn facing_out(&self) -> Vec<Polygon> {
        let solid = self.joined(|_| true);
        let mut filled: BTreeMap<usize, (bool, f64)> = BTreeMap::new();
        for ((poly, s), open) in self.polygons.iter().zip(&solid).zip(&self.open) {
            let from = self.polygons[*s][0];
            let cone = |k: usize| {
                let [a, b, c] = [poly[0], poly[k], poly[k + 1]].map(|q| sub(q, from));
                dot(a, cross(b, c))
            };
            let (opened, volume) = filled.entry(*s).or_default();
            *opened |= open;
            *volume += (1..poly.len() - 1).map(cone).sum::<f64>();
        }
        let each = self.polygons.iter().zip(&solid);
        each.map(|(poly, s)| match filled[s] {
            (false, volume) if volume < 0.0 => poly.iter().rev().copied().collect(),
            _ => poly.clone(),
        })
        .collect()
    }

    pub fn solids(&self) -> Vec<Vec<Polygon>> {
        let mut solids: BTreeMap<usize, Vec<Polygon>> = BTreeMap::new();
        for (poly, s) in self.polygons.iter().zip(self.joined(|_| true)) {
            solids.entry(s).or_default().push(poly.clone());
        }
        solids.into_values().collect()
    }

    pub fn patches(&self) -> Vec<Cut> {
        let patch = self.joined(|f| f.turn > FOLDED_IN);
        let mut areas: BTreeMap<usize, f64> = BTreeMap::new();
        for (p, poly) in patch.iter().zip(self.polygons) {
            *areas.entry(*p).or_default() += area(poly);
        }
        let mut largest: Vec<(usize, f64)> = areas.into_iter().collect();
        largest.sort_by(|a, b| b.1.total_cmp(&a.1));
        let apart = match largest.len() {
            0..=2 => largest.len() / 2,
            _ => MOST_PATCHES,
        };
        let cut = |(one, _): (usize, f64)| {
            [true, false].map(|inside| {
                let each = patch.iter().zip(self.polygons);
                each.filter(|(p, _)| (**p == one) == inside)
                    .map(|(_, poly)| poly.clone())
                    .collect()
            })
        };
        largest.into_iter().take(apart).map(cut).collect()
    }

    pub fn seams(&self, size: f64) -> Vec<Seam> {
        let mut folds: Vec<(f64, &Fold)> = self
            .folds
            .iter()
            .filter(|f| f.turn <= FOLDED_IN)
            .map(|f| (length(sub(f.ends[1], f.ends[0])) * -f.turn, f))
            .collect();
        folds.sort_by(|a, b| b.0.total_cmp(&a.0));
        folds.truncate(MOST_FOLDS);
        let mut seams: Vec<Seam> = Vec::new();
        for (weight, fold) in folds {
            let middle = lerp(fold.ends[0], fold.ends[1], 0.5);
            let [a, b] = fold.faces.map(|f| self.normals[f]);
            for n in [a, b].into_iter().chain(unit(sub(a, b))) {
                let along = |s: &Seam| {
                    dot(s.n, n).abs() > SAME_WAY
                        && (dot(s.n, middle) - s.d).abs() < SAME_PLACE * size
                };
                let k = seams.iter().position(along).unwrap_or(seams.len());
                if k == seams.len() {
                    seams.push(Seam {
                        n,
                        ..Seam::default()
                    });
                }
                let s = &mut seams[k];
                s.normals = add(s.normals, scaled(n, weight.copysign(dot(s.n, n))));
                s.middles = add(s.middles, scaled(middle, weight));
                s.weight += weight;
                s.ends.extend(fold.ends);
                s.n = unit(s.normals).unwrap_or(n);
                s.d = dot(s.n, s.middles) / s.weight;
            }
        }
        seams.sort_by(|a, b| b.weight.total_cmp(&a.weight));
        seams.truncate(MOST_SEAMS);
        seams
    }

    pub fn along(&self, seam: &Seam, eps: f64) -> Cut {
        let height = |q: &V3| dot(seam.n, *q) - seam.d;
        let off = seam.ends.iter().map(|q| height(q).abs());
        let reach = off.fold(0.0, f64::max) + eps;
        let side = |poly: &Polygon| {
            let over = poly.iter().any(|q| height(q) > reach);
            let under = poly.iter().any(|q| height(q) < -reach);
            match (over, under) {
                (true, false) => Side::Above,
                (false, true) => Side::Below,
                (false, false) => Side::Near,
                (true, true) => Side::Across,
            }
        };
        let mut sides: Vec<Side> = self.polygons.iter().map(side).collect();
        let mut beside: Vec<Vec<usize>> = vec![Vec::new(); sides.len()];
        for Fold { faces: [f, g], .. } in self.folds.iter().filter(|f| f.turn > FOLDED_IN) {
            beside[*f].push(*g);
            beside[*g].push(*f);
        }
        let known = |s: Side| s == Side::Above || s == Side::Below;
        let mut reached: Vec<usize> = (0..sides.len()).filter(|&i| known(sides[i])).collect();
        let mut next = 0;
        while let Some(&i) = reached.get(next) {
            next += 1;
            for &k in &beside[i] {
                if sides[k] == Side::Near {
                    sides[k] = sides[i];
                    reached.push(k);
                }
            }
        }
        [Side::Above, Side::Below].map(|mine| {
            let each = self.polygons.iter().zip(&sides);
            each.filter_map(|(poly, s)| match known(*s) {
                true => (*s == mine).then(|| poly.clone()),
                false => clip(poly, (seam.n, seam.d), mine == Side::Above, eps),
            })
            .collect()
        })
    }
}
