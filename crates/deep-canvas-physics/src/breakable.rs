use deep_canvas::ops;

use crate::doc::{Load, Modes};

#[derive(Clone, Debug, PartialEq)]
pub struct Bond {
    pub a: usize,
    pub b: usize,
    pub normal: [f64; 3],
    pub area: f64,
    pub length: f64,
    pub strength: Modes,
}

const STIFFNESS: f64 = 1.0e9;
const SHEAR_STIFFNESS: f64 = STIFFNESS / 2.5;

impl Bond {
    fn split(&self, moved: [f64; 3]) -> (f64, [f64; 3]) {
        let along = dot(moved, self.normal);
        (along, [0, 1, 2].map(|k| moved[k] - along * self.normal[k]))
    }

    fn per_length(&self) -> f64 {
        self.area / self.length.max(f64::MIN_POSITIVE)
    }

    fn pull(&self, moved: [f64; 3]) -> [f64; 3] {
        let (along, across) = self.split(moved);
        let k = self.per_length();
        [0, 1, 2].map(|i| k * (STIFFNESS * along * self.normal[i] + SHEAR_STIFFNESS * across[i]))
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Loaded {
    pub bond: usize,
    pub stress: f64,
    pub strength: f64,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Graph {
    pub bonds: Vec<Bond>,
    pub broken: Vec<bool>,
    pub shifts: Vec<[f32; 3]>,
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn inverse(m: &[[f64; 3]; 3]) -> [[f64; 3]; 3] {
    let cofactor = |r: usize, c: usize| {
        let (r0, r1, c0, c1) = ((r + 1) % 3, (r + 2) % 3, (c + 1) % 3, (c + 2) % 3);
        m[r0][c0] * m[r1][c1] - m[r0][c1] * m[r1][c0]
    };
    let det = (0..3).map(|c| m[0][c] * cofactor(0, c)).sum::<f64>();
    if det.abs() <= f64::MIN_POSITIVE {
        return [[0.0; 3]; 3];
    }
    [0, 1, 2].map(|r| [0, 1, 2].map(|c| cofactor(c, r) / det))
}

fn length(a: [f64; 3]) -> f64 {
    ops::sqrt(dot(a, a))
}

impl Graph {
    pub fn new(bonds: Vec<Bond>, pieces: usize) -> Graph {
        let n = bonds.len();
        Graph {
            bonds,
            broken: vec![false; n],
            shifts: vec![[0.0; 3]; pieces],
        }
    }

    pub fn contact(&self, pushed: &[f64], dt: f64) -> Vec<Loaded> {
        let mut out = Vec::new();
        for (i, b) in self.bonds.iter().enumerate() {
            if self.broken[i] {
                continue;
            }
            let impulse = pushed[b.a] + pushed[b.b];
            if impulse <= 0.0 {
                continue;
            }
            let stress = per_area(&b.strength, impulse / dt, b.area);
            let strength = b.strength.weakest();
            if stress > strength {
                out.push(Loaded {
                    bond: i,
                    stress,
                    strength,
                });
            }
        }
        out
    }

    pub fn stress(&mut self, fixed: &[bool], load: &[[f64; 3]], iterations: u32) -> Vec<Loaded> {
        let n = load.len();
        let whole: Vec<usize> = (0..self.bonds.len()).filter(|i| !self.broken[*i]).collect();
        let resist = |u: &[[f64; 3]]| {
            let mut out = vec![[0.0f64; 3]; n];
            for &i in &whole {
                let b = &self.bonds[i];
                let f = b.pull([0, 1, 2].map(|k| u[b.b][k] - u[b.a][k]));
                for k in 0..3 {
                    out[b.b][k] += f[k];
                    out[b.a][k] -= f[k];
                }
            }
            for (o, f) in out.iter_mut().zip(fixed) {
                if *f {
                    *o = [0.0; 3];
                }
            }
            out
        };
        let total =
            |x: &[[f64; 3]], y: &[[f64; 3]]| x.iter().zip(y).map(|(a, b)| dot(*a, *b)).sum::<f64>();
        let mut blocks = vec![[[0.0f64; 3]; 3]; n];
        for &i in &whole {
            let b = &self.bonds[i];
            let k = b.per_length();
            for end in [b.a, b.b] {
                for (row, m) in blocks[end].iter_mut().enumerate() {
                    for (col, v) in m.iter_mut().enumerate() {
                        let eye = if row == col { SHEAR_STIFFNESS } else { 0.0 };
                        *v += k
                            * (eye + (STIFFNESS - SHEAR_STIFFNESS) * b.normal[row] * b.normal[col]);
                    }
                }
            }
        }
        let inverses: Vec<[[f64; 3]; 3]> = blocks
            .iter()
            .zip(fixed)
            .map(|(m, f)| if *f { [[0.0; 3]; 3] } else { inverse(m) })
            .collect();
        let precondition = |r: &[[f64; 3]]| -> Vec<[f64; 3]> {
            r.iter()
                .zip(&inverses)
                .map(|(v, m)| m.map(|row| dot(row, *v)))
                .collect()
        };
        let mut u: Vec<[f64; 3]> = (0..n)
            .map(|i| {
                if fixed[i] {
                    [0.0; 3]
                } else {
                    self.shifts[i].map(f64::from)
                }
            })
            .collect();
        let held = resist(&u);
        let mut r: Vec<[f64; 3]> = (0..n)
            .map(|i| {
                if fixed[i] {
                    [0.0; 3]
                } else {
                    [0, 1, 2].map(|k| load[i][k] - held[i][k])
                }
            })
            .collect();
        let mut z = precondition(&r);
        let mut p = z.clone();
        let mut rz = total(&r, &z);
        for _ in 0..iterations {
            let ap = resist(&p);
            let pap = total(&p, &ap);
            if rz <= 0.0 || pap <= 0.0 {
                continue;
            }
            let alpha = rz / pap;
            for i in 0..n {
                for k in 0..3 {
                    u[i][k] += alpha * p[i][k];
                    r[i][k] -= alpha * ap[i][k];
                }
            }
            z = precondition(&r);
            let next = total(&r, &z);
            let beta = next / rz;
            rz = next;
            for i in 0..n {
                for k in 0..3 {
                    p[i][k] = z[i][k] + beta * p[i][k];
                }
            }
        }
        self.shifts = u.iter().map(|x| x.map(|v| v as f32)).collect();
        let mut out = Vec::new();
        for &i in &whole {
            let b = &self.bonds[i];
            let moved =
                [0, 1, 2].map(|k| f64::from(self.shifts[b.b][k]) - f64::from(self.shifts[b.a][k]));
            let (along, across) = b.split(moved);
            let k = b.per_length();
            let axial = k * STIFFNESS * along;
            let shear = k * SHEAR_STIFFNESS * length(across);
            let s = &b.strength;
            let modes = [
                (axial.max(0.0), s.tension),
                ((-axial).max(0.0), s.compression),
                (shear, s.shear),
            ];
            let past = modes
                .iter()
                .map(|(f, limit)| (per_area(s, *f, b.area), *limit))
                .find(|(stress, limit)| stress > limit);
            if let Some((stress, strength)) = past {
                out.push(Loaded {
                    bond: i,
                    stress,
                    strength,
                });
            }
        }
        out
    }

    pub fn sever(&mut self, i: usize) {
        self.broken[i] = true;
    }

    pub fn groups(&self, pieces: usize, members: &[usize]) -> Vec<Vec<usize>> {
        let mut parent: Vec<usize> = (0..pieces).collect();
        fn root(p: &mut [usize], mut x: usize) -> usize {
            while p[x] != x {
                p[x] = p[p[x]];
                x = p[x];
            }
            x
        }
        let mut inside = vec![false; pieces];
        for &m in members {
            inside[m] = true;
        }
        for (i, b) in self.bonds.iter().enumerate() {
            if self.broken[i] || !inside[b.a] || !inside[b.b] {
                continue;
            }
            let (ra, rb) = (root(&mut parent, b.a), root(&mut parent, b.b));
            if ra != rb {
                parent[ra.max(rb)] = ra.min(rb);
            }
        }
        let mut out: Vec<Vec<usize>> = Vec::new();
        let mut at: Vec<Option<usize>> = vec![None; pieces];
        let mut sorted = members.to_vec();
        sorted.sort_unstable();
        for m in sorted {
            let r = root(&mut parent, m);
            let i = *at[r].get_or_insert_with(|| {
                out.push(Vec::new());
                out.len() - 1
            });
            out[i].push(m);
        }
        out
    }

    pub fn bytes(&self, load: &Load) -> Vec<u8> {
        let mut out: Vec<u8> = self.broken.iter().map(|b| u8::from(*b)).collect();
        if matches!(load, Load::Stress { .. }) {
            for l in &self.shifts {
                for x in l {
                    out.extend_from_slice(&x.to_le_bytes());
                }
            }
        }
        out
    }

    pub fn restore<'a>(&mut self, load: &Load, rest: &'a [u8]) -> &'a [u8] {
        let n = self.bonds.len();
        for (b, x) in self.broken.iter_mut().zip(&rest[..n]) {
            *b = *x != 0;
        }
        let mut rest = &rest[n..];
        if matches!(load, Load::Stress { .. }) {
            for l in &mut self.shifts {
                for x in l.iter_mut() {
                    let (head, tail) = rest.split_at(4);
                    *x = f32::from_le_bytes(head.try_into().expect("4 bytes"));
                    rest = tail;
                }
            }
        }
        rest
    }
}

fn per_area(s: &Modes, force: f64, area: f64) -> f64 {
    if s.per_area {
        if area > 0.0 {
            force / area
        } else {
            f64::INFINITY
        }
    } else {
        force
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn modes(tension: f64, compression: f64, shear: f64) -> Modes {
        Modes {
            tension,
            compression,
            shear,
            per_area: true,
        }
    }

    fn pair(strength: Modes) -> Graph {
        Graph::new(
            vec![Bond {
                a: 0,
                b: 1,
                normal: [0.0, -1.0, 0.0],
                area: 0.01,
                length: 0.5,
                strength,
            }],
            2,
        )
    }

    #[test]
    fn a_hanging_piece_pulls_its_bond_by_its_weight_and_a_resting_one_pushes_it() {
        let fixed = [true, false];
        let mut g = pair(modes(1e6, 1e7, 1e7));
        let pulled = g.stress(&fixed, &[[0.0; 3], [0.0, -11_000.0, 0.0]], 12);
        assert_eq!(pulled.len(), 1);
        assert!((pulled[0].stress - 1.1e6).abs() < 1.0);
        let mut g = pair(modes(1e6, 1e7, 1e7));
        let pushed = g.stress(&fixed, &[[0.0; 3], [0.0, 5.0e4, 0.0]], 12);
        assert!(pushed.is_empty());
    }

    #[test]
    fn groups_follow_whole_bonds_only() {
        let s = modes(1.0, 1.0, 1.0);
        let bond = |a, b| Bond {
            a,
            b,
            normal: [1.0, 0.0, 0.0],
            area: 1.0,
            length: 1.0,
            strength: s,
        };
        let mut g = Graph::new(vec![bond(0, 1), bond(1, 2), bond(2, 3)], 4);
        g.sever(1);
        assert_eq!(g.groups(4, &[0, 1, 2, 3]), vec![vec![0, 1], vec![2, 3]]);
    }
}
