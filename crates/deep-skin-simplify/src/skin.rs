use deep_canvas_scene3d::gltf::{self, skinned};
use deep_canvas_scene3d::skinning::solve;

use crate::V3;

const WHOLE: f64 = 1e-9;

pub struct Skinned {
    pub positions: Vec<V3>,
    pub normals: Vec<V3>,
    pub indices: Vec<u32>,
    pub joints: Vec<String>,
    pub dominant: Vec<u32>,
    pub(crate) shares: Vec<Vec<(u32, f64)>>,
    pub(crate) binds: Vec<[skinned::M34; 2]>,
}

fn dominant(joints: &[u32; 4], weights: &[f64; 4]) -> u32 {
    let slots: Vec<(u32, f64)> = joints.iter().copied().zip(*weights).collect();
    skinned::merged(&slots)
        .into_iter()
        .reduce(|best, next| {
            let nearer = next.1 > best.1 || (next.1 == best.1 && next.0 < best.0);
            if nearer {
                next
            } else {
                best
            }
        })
        .map_or(0, |(joint, _)| joint)
}

fn scaled_bind(inverse: &skinned::M34, least: V3, extent: f64) -> skinned::M34 {
    let origin = solve::point(inverse, least);
    std::array::from_fn(|r| {
        std::array::from_fn(|c| match c {
            3 => origin[r],
            _ => inverse[r][c] * extent,
        })
    })
}

impl Skinned {
    pub fn read(file: &[u8], node: usize) -> Result<Skinned, String> {
        let why = |f: &str| f.strip_prefix("params/sha256: ").unwrap_or(f).to_string();
        let skeleton = skinned::skeleton(file, "", &|_| None).map_err(|r| why(&r.what))?;
        let held = skeleton
            .skinned
            .iter()
            .find(|s| s.node == node && !skeleton.skins[s.skin].rigid)
            .ok_or(format!("node {node} has no skin"))?;
        let skin = &skeleton.skins[held.skin];
        let lists = gltf::index_lists(file, node).map_err(|f| why(&f))?;
        let mut read = Skinned {
            positions: Vec::new(),
            normals: Vec::new(),
            indices: Vec::new(),
            joints: Vec::new(),
            dominant: Vec::new(),
            shares: Vec::new(),
            binds: Vec::new(),
        };
        let above: Vec<Vec<u32>> = skin
            .joints
            .iter()
            .map(|node| {
                let mut line = Vec::new();
                let mut at = Some(*node);
                while let Some(n) = at.filter(|_| line.len() <= skeleton.bones.len()) {
                    line.push(n);
                    at = skeleton.parent[n];
                }
                let slot = |n: &usize| skin.joints.iter().position(|j| j == n);
                line.iter().filter_map(slot).map(|s| s as u32).collect()
            })
            .collect();
        for (p, list) in held.primitives.iter().zip(lists) {
            let base = read.positions.len() as u32;
            read.positions.extend_from_slice(&p.mesh.positions);
            read.normals.extend_from_slice(&p.mesh.normals);
            read.indices.extend(list.iter().map(|i| base + i));
            for (joints, weights) in p.joints.iter().zip(&p.weights) {
                read.dominant.push(dominant(joints, weights));
                read.shares.push(shares(&above, joints, weights));
            }
        }
        if read.indices.is_empty() {
            return Err(format!("node {node} holds no triangles"));
        }
        let least = read.scale_to_unit();
        for (slot, node) in skin.joints.iter().enumerate() {
            let bone = &skeleton.bones[*node];
            let name = bone.name.clone().unwrap_or_else(|| bone.id.clone());
            let into = scaled_bind(&skin.inverse_bind[slot], least.0, least.1);
            let out = solve::inverse(&into).ok_or(format!(
                "the joint {name}'s inverse bind matrix has no inverse"
            ))?;
            read.binds.push([into, out]);
            read.joints.push(name);
        }
        Ok(read)
    }

    fn scale_to_unit(&mut self) -> (V3, f64) {
        let bound = |pick: fn(f64, f64) -> f64, from: f64| {
            let grown = |b: V3, p: &V3| std::array::from_fn(|c| pick(b[c], p[c]));
            self.positions.iter().fold([from; 3], grown)
        };
        let (least, most) = (
            bound(f64::min, f64::INFINITY),
            bound(f64::max, f64::NEG_INFINITY),
        );
        let side = (0..3).map(|c| most[c] - least[c]).fold(0.0, f64::max);
        let extent = if side > 0.0 { side } else { 1.0 };
        for p in &mut self.positions {
            *p = std::array::from_fn(|c| (p[c] - least[c]) / extent);
        }
        (least, extent)
    }

    pub(crate) fn share(&self, vertex: u32, joint: u32) -> f64 {
        let held = &self.shares[vertex as usize];
        held.iter().find(|s| s.0 == joint).map_or(0.0, |s| s.1)
    }

    pub fn crosses(&self, [from, onto]: [u32; 2]) -> bool {
        self.dominant[from as usize] != self.dominant[onto as usize]
    }
}

fn shares(above: &[Vec<u32>], joints: &[u32; 4], weights: &[f64; 4]) -> Vec<(u32, f64)> {
    let mut held: Vec<(u32, f64)> = Vec::new();
    for (slot, weight) in joints.iter().zip(weights).filter(|(_, w)| **w > 0.0) {
        for j in &above[*slot as usize] {
            match held.iter_mut().find(|(k, _)| k == j) {
                Some((_, sum)) => *sum += weight,
                None => held.push((*j, *weight)),
            }
        }
    }
    held.retain(|(_, s)| *s > WHOLE);
    for (_, s) in &mut held {
        if *s > 1.0 - WHOLE {
            *s = 1.0;
        }
    }
    held.sort_unstable_by_key(|(j, _)| *j);
    held
}
