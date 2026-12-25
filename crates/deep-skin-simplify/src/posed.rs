use deep_canvas::ops;
use deep_canvas_scene3d::deviation::{dist2, Bvh};
use deep_canvas_scene3d::gltf::skinned::M34;
use deep_canvas_scene3d::skinning::solve;

use crate::{Skinned, V3};

const STEPS: [f64; 2] = [0.754_877_666_246_692_7, 0.569_840_290_998_053_2];

pub struct Posing {
    pub(crate) bending: Vec<u32>,
    moved: Vec<[M34; 2]>,
}

fn times(a: &M34, b: &M34) -> M34 {
    std::array::from_fn(|r| {
        std::array::from_fn(|c| {
            let last = if c == 3 { a[r][3] } else { 0.0 };
            a[r][0] * b[0][c] + a[r][1] * b[1][c] + a[r][2] * b[2][c] + last
        })
    })
}

fn turn(axis: usize, degrees: f64) -> M34 {
    let (s, c) = (ops::sin(ops::rad(degrees)), ops::cos(ops::rad(degrees)));
    let (next, last) = ((axis + 1) % 3, (axis + 2) % 3);
    let mut m = [[0.0; 4]; 3];
    m[axis][axis] = 1.0;
    m[next][next] = c;
    m[last][last] = c;
    m[next][last] = -s;
    m[last][next] = s;
    m
}

impl Posing {
    pub fn new(skin: &Skinned, bend: f64) -> Posing {
        let mut bends = vec![false; skin.binds.len()];
        for face in skin.indices.as_chunks::<3>().0 {
            for (joint, _) in face.iter().flat_map(|v| &skin.shares[*v as usize]) {
                bends[*joint as usize] |= still(skin, face, *joint).is_none();
            }
        }
        let moved = skin.binds.iter().flat_map(|[into, out]| {
            [0, 1, 2].map(|axis| {
                [bend, -bend].map(|degrees| times(out, &times(&turn(axis, degrees), into)))
            })
        });
        Posing {
            bending: (0..bends.len() as u32)
                .filter(|j| bends[*j as usize])
                .collect(),
            moved: moved.collect(),
        }
    }

    pub(crate) fn joint(pose: u32) -> u32 {
        pose / 3
    }

    pub(crate) fn poses(joint: u32) -> [u32; 3] {
        [0, 1, 2].map(|axis| 3 * joint + axis)
    }

    pub(crate) fn back(&self, pose: u32) -> &M34 {
        &self.moved[pose as usize][1]
    }

    pub(crate) fn place(&self, skin: &Skinned, pose: u32, vertex: u32) -> V3 {
        let p = skin.positions[vertex as usize];
        let share = skin.share(vertex, Posing::joint(pose));
        if share == 0.0 {
            return p;
        }
        let there = solve::point(&self.moved[pose as usize][0], p);
        [0, 1, 2].map(|c| p[c] + share * (there[c] - p[c]))
    }
}

pub(crate) fn still(skin: &Skinned, face: &[u32; 3], joint: u32) -> Option<bool> {
    let [a, b, c] = face.map(|v| skin.share(v, joint));
    match a == b && b == c && (a == 0.0 || a == 1.0) {
        true => Some(a == 1.0),
        false => None,
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Bent {
    pub bind: f64,
    pub posed: f64,
    pub joint: u32,
}

struct Sample {
    face: [u32; 3],
    share: V3,
    near: [u32; 3],
}

pub struct Measure<'a> {
    skin: &'a Skinned,
    posing: &'a Posing,
    bind: Bvh,
    bent: Bvh,
}

fn corners(face: &[u32; 3], at: impl Fn(u32) -> V3) -> [V3; 3] {
    face.map(at)
}

fn between([a, b, c]: [V3; 3], share: V3) -> V3 {
    [0, 1, 2].map(|k| a[k] * share[0] + b[k] * share[1] + c[k] * share[2])
}

fn area([a, b, c]: [V3; 3]) -> f64 {
    let n = solve::cross(solve::sub(b, a), solve::sub(c, a));
    ops::sqrt(solve::dot(n, n)) / 2.0
}

impl<'a> Measure<'a> {
    pub fn new(skin: &'a Skinned, posing: &'a Posing) -> Measure<'a> {
        let tree = || Bvh::new(placed(&skin.indices, |v| skin.positions[v as usize]));
        Measure {
            skin,
            posing,
            bind: tree(),
            bent: tree(),
        }
    }

    pub fn level(&mut self, level: &[u32], samples: usize) -> Bent {
        let rest = |v: u32| self.skin.positions[v as usize];
        let full = self.skin.indices.as_chunks::<3>().0;
        let mut worst = 0.0f64;
        let samples: Vec<Sample> = spread(level, samples, rest)
            .filter_map(|(face, share)| {
                let (apart, near) = self.bind.nearest(between(corners(&face, rest), share));
                worst = worst.max(apart);
                near.map(|t| Sample {
                    face,
                    share,
                    near: full[t],
                })
            })
            .collect();
        let bind = ops::sqrt(worst);
        let mut joint = 0;
        for &j in &self.posing.bending {
            let bends = |s: &&Sample| {
                let rigid = still(self.skin, &s.face, j);
                rigid.is_none() || rigid != still(self.skin, &s.near, j)
            };
            let near: Vec<&Sample> = samples.iter().filter(bends).collect();
            for pose in Posing::poses(j) {
                let place = |v: u32| self.posing.place(self.skin, pose, v);
                let mut fitted = false;
                for s in &near {
                    let p = between(corners(&s.face, place), s.share);
                    if dist2(p, corners(&s.near, place)) <= worst {
                        continue;
                    }
                    if !std::mem::replace(&mut fitted, true) {
                        self.bent.refit(placed(&self.skin.indices, place));
                    }
                    let (apart, _) = self.bent.nearest(p);
                    if apart > worst {
                        worst = apart;
                        joint = j;
                    }
                }
            }
        }
        Bent {
            bind,
            posed: ops::sqrt(worst),
            joint,
        }
    }
}

fn placed(indices: &[u32], place: impl Fn(u32) -> V3) -> Vec<[V3; 3]> {
    let faces = indices.as_chunks::<3>().0;
    faces.iter().map(|f| corners(f, &place)).collect()
}

fn spread(
    level: &[u32],
    samples: usize,
    rest: impl Fn(u32) -> V3,
) -> impl Iterator<Item = ([u32; 3], V3)> {
    let mut reached = 0.0;
    let faces: Vec<([u32; 3], f64)> = level
        .as_chunks::<3>()
        .0
        .iter()
        .map(|f| {
            reached += area(corners(f, &rest));
            (*f, reached)
        })
        .collect();
    let (mut at, count) = (0, if faces.is_empty() { 0 } else { samples });
    (0..count).map(move |i| {
        let through = reached * (i as f64 + 0.5) / samples as f64;
        while at + 1 < faces.len() && faces[at].1 < through {
            at += 1;
        }
        let [u, v] = STEPS.map(|s| (0.5 + s * (i as f64 + 1.0)).fract());
        let (u, v) = if u + v > 1.0 {
            (1.0 - u, 1.0 - v)
        } else {
            (u, v)
        };
        (faces[at].0, [1.0 - u - v, u, v])
    })
}
