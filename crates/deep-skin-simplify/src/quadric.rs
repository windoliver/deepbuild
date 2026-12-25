use deep_canvas::ops;
use deep_canvas_scene3d::gltf::skinned::M34;
use deep_canvas_scene3d::skinning::solve::{cross, dot, sub};

use crate::V3;

#[derive(Clone, Copy, Default)]
pub struct Quadric {
    a: [f64; 6],
    b: V3,
    c: f64,
    weight: f64,
}

impl Quadric {
    pub fn plane(normal: V3, through: V3, weight: f64) -> Quadric {
        Quadric::sloped(normal, -dot(normal, through), weight)
    }

    fn sloped([x, y, z]: V3, d: f64, weight: f64) -> Quadric {
        Quadric {
            a: [x * x, x * y, x * z, y * y, y * z, z * z].map(|v| v * weight),
            b: [x * d, y * d, z * d].map(|v| v * weight),
            c: d * d * weight,
            weight,
        }
    }

    pub fn add(&mut self, o: &Quadric) {
        for (mine, theirs) in self.a.iter_mut().zip(o.a) {
            *mine += theirs;
        }
        for (mine, theirs) in self.b.iter_mut().zip(o.b) {
            *mine += theirs;
        }
        self.c += o.c;
        self.weight += o.weight;
    }

    fn times(&self, p: V3) -> V3 {
        let [xx, xy, xz, yy, yz, zz] = self.a;
        [
            xx * p[0] + xy * p[1] + xz * p[2],
            xy * p[0] + yy * p[1] + yz * p[2],
            xz * p[0] + yz * p[1] + zz * p[2],
        ]
    }

    pub fn squared(&self, p: V3) -> f64 {
        if self.weight <= 0.0 {
            return 0.0;
        }
        let q = self.times(p);
        ((dot(q, p) + 2.0 * dot(self.b, p) + self.c) / self.weight).max(0.0)
    }

    pub fn moved(&self, back: &M34) -> Quadric {
        let column = |c: usize| [back[0][c], back[1][c], back[2][c]];
        let (x, y, z, t) = (column(0), column(1), column(2), column(3));
        let (ax, ay, at) = (self.times(x), self.times(y), self.times(t));
        let slope = [0, 1, 2].map(|k| at[k] + self.b[k]);
        Quadric {
            a: [
                dot(x, ax),
                dot(y, ax),
                dot(z, ax),
                dot(y, ay),
                dot(z, ay),
                dot(z, self.times(z)),
            ],
            b: [dot(x, slope), dot(y, slope), dot(z, slope)],
            c: dot(t, at) + 2.0 * dot(self.b, t) + self.c,
            weight: self.weight,
        }
    }
}

#[derive(Clone, Copy, Default)]
pub struct Kept {
    field: Quadric,
    slope: V3,
    offset: f64,
}

impl Kept {
    pub fn gather(held: &mut Vec<Kept>, [a, b, c]: [V3; 3], rows: [&[f64]; 3]) {
        held.resize(rows[0].len(), Kept::default());
        let (ab, ac) = (sub(b, a), sub(c, a));
        let n = cross(ab, ac);
        let squared = dot(n, n);
        if squared <= 0.0 {
            return;
        }
        let (across, along) = (cross(ac, n), cross(n, ab));
        let weight = ops::sqrt(squared) / 2.0;
        for (k, kept) in held.iter_mut().enumerate() {
            let (to_b, to_c) = (rows[1][k] - rows[0][k], rows[2][k] - rows[0][k]);
            let slope: V3 = [0, 1, 2].map(|x| (to_b * across[x] + to_c * along[x]) / squared);
            let offset = rows[0][k] - dot(slope, a);
            kept.field.add(&Quadric::sloped(slope, offset, weight));
            kept.slope = [0, 1, 2].map(|x| kept.slope[x] + slope[x] * weight);
            kept.offset += offset * weight;
        }
    }

    pub fn merge(into: &mut Vec<Kept>, from: Vec<Kept>) {
        into.resize(from.len(), Kept::default());
        for (mine, theirs) in into.iter_mut().zip(from) {
            mine.field.add(&theirs.field);
            mine.slope = [0, 1, 2].map(|x| mine.slope[x] + theirs.slope[x]);
            mine.offset += theirs.offset;
        }
    }

    pub fn squared(held: &[Kept], at: V3, row: &[f64]) -> f64 {
        let apart = held.iter().zip(row).filter(|(k, _)| k.field.weight > 0.0);
        apart
            .map(|(k, s)| {
                let crossed = 2.0 * s * (dot(k.slope, at) + k.offset) / k.field.weight;
                (k.field.squared(at) - crossed + s * s).max(0.0)
            })
            .sum()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_moved_quadric_measures_from_the_moved_plane() {
        let q = Quadric::plane([0.0, 0.0, 1.0], [0.0, 0.0, 2.0], 3.0);
        let back = [
            [0.0, 0.0, 1.0, -1.0],
            [0.0, 1.0, 0.0, 0.0],
            [-1.0, 0.0, 0.0, 0.0],
        ];
        for p in [[0.5, 0.25, -1.0], [-2.0, 4.0, 1.0], [-3.0, 0.0, 9.0]] {
            let before = [p[2] - 1.0, p[1], -p[0]];
            let (moved, still) = (q.moved(&back).squared(p), q.squared(before));
            assert!((moved - still).abs() < 1e-12, "{moved} against {still}");
        }
        assert!((q.squared([9.0, 9.0, 2.5]) - 0.25).abs() < 1e-12);
    }
}
