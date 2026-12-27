use std::collections::BTreeSet;
use std::hash::{DefaultHasher, Hash, Hasher};

use bytemuck::{Pod, Zeroable};
use deep_canvas_scene3d::light::{LightKind, MOST_FILL, SHADED};
use deep_canvas_scene3d::scene::Scene;

use crate::{fill, op, Renderer};

pub const ROWS: usize = MOST_FILL;
pub const LEAF: u32 = u32::MAX;
pub const FAR: f64 = 1e30;

type Fill = (Vec<(usize, f64)>, Vec<fill::Record>);

deep_gpu::paired! { tree_node: "tree_node.wgsl", Node;
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct Node {
    pub lo: [f32; 4],
    pub hi: [f32; 4],
    pub kids: [u32; 4],
}
}

#[derive(Clone, Copy, Debug)]
pub struct Entry {
    pub at: [f64; 3],
    pub reach: f64,
    pub power: f64,
}

pub fn build(entries: &[Entry], unstable: bool) -> Vec<Node> {
    let mut order: Vec<u32> = (0..entries.len() as u32).collect();
    let mut nodes = Vec::with_capacity(2 * entries.len());
    if !order.is_empty() {
        split(entries, &mut order, unstable, &mut nodes);
    }
    nodes
}

fn split(e: &[Entry], items: &mut [u32], unstable: bool, nodes: &mut Vec<Node>) -> u32 {
    let at = nodes.len() as u32;
    nodes.push(Node::default());
    let (mut lo, mut hi) = ([f64::MAX; 3], [f64::MIN; 3]);
    let (mut reach, mut power) = (0.0f64, 0.0f64);
    for &i in items.iter() {
        let x = &e[i as usize];
        for k in 0..3 {
            lo[k] = lo[k].min(x.at[k]);
            hi[k] = hi[k].max(x.at[k]);
        }
        reach = reach.max(x.reach);
        power += x.power;
    }
    let kids = if let [one] = items {
        [LEAF, LEAF, *one, 0]
    } else {
        let mid = items.len() / 2;
        if unstable {
            items.sort_by_cached_key(|i| {
                let mut tie = DefaultHasher::new();
                (power.to_bits(), *i).hash(&mut tie);
                (e[*i as usize].power.to_bits(), tie.finish())
            });
        } else {
            let axis = (0..3)
                .max_by(|a, b| (hi[*a] - lo[*a]).total_cmp(&(hi[*b] - lo[*b])))
                .unwrap_or(0);
            items.sort_by(|a, b| {
                (e[*a as usize].at[axis].total_cmp(&e[*b as usize].at[axis])).then(a.cmp(b))
            });
        }
        let (left, right) = items.split_at_mut(mid);
        let left = split(e, left, unstable, nodes);
        let right = split(e, right, unstable, nodes);
        [left, right, LEAF, 0]
    };
    let f = |v: [f64; 3], w: f64| [v[0] as f32, v[1] as f32, v[2] as f32, w.min(FAR) as f32];
    nodes[at as usize] = Node {
        lo: f(lo, reach),
        hi: f(hi, power),
        kids,
    };
    at
}

fn luma(c: [f32; 4]) -> f64 {
    0.2126 * f64::from(c[0]) + 0.7152 * f64::from(c[1]) + 0.0722 * f64::from(c[2])
}

impl Renderer {
    pub(crate) fn plan_lights(
        &mut self,
        scene: &Scene,
        shaded: &[(usize, f64)],
        key_sun: u32,
    ) -> Vec<(usize, f32)> {
        let picks = self.rays.on && scene.lights.iter().filter(|l| !l.fill).count() > SHADED;
        let slots = (self.rays).plan_lights(
            scene,
            shaded,
            |k| {
                let l = &scene.lights[shaded[k].0];
                match l.kind {
                    LightKind::Sun => key_sun == k as u32 + 1,
                    _ => l.shadow && !picks,
                }
            },
            self.planted.rays,
        );
        let members = self.plan_tree(scene, picks, shaded);
        let slotted = (slots.iter().enumerate())
            .filter(|(_, k)| (**k as usize) < shaded.len())
            .map(|(slot, k)| (*k as usize, slot as f32 + 1.0));
        let treed = (shaded.iter().enumerate())
            .filter(|(_, (i, _))| members.contains(i))
            .map(|(k, _)| (k, -1.0));
        slotted.chain(treed).collect()
    }

    fn plan_tree(
        &mut self,
        scene: &Scene,
        picks: bool,
        shaded: &[(usize, f64)],
    ) -> BTreeSet<usize> {
        let mut members = BTreeSet::new();
        self.rays.tree_lights.clear();
        self.rays.tree_nodes.clear();
        self.rays.tree_left_out.clear();
        if !picks {
            return members;
        }
        let mut lights: Vec<usize> = (0..scene.lights.len())
            .filter(|&i| scene.lights[i].kind != LightKind::Sun)
            .collect();
        lights.sort_by(|&a, &b| scene.lights[a].id.cmp(&scene.lights[b].id));
        let mut entries = Vec::new();
        for i in lights {
            let l = &scene.lights[i];
            let rows = self.light_rows(scene, l, 1.0, 0);
            let power = luma(rows[2]);
            if power.is_nan() || power <= 0.0 {
                continue;
            }
            let keyed = shaded.iter().any(|(k, _)| *k == i);
            let mask = match l
                .shadow
                .then(|| self.rays.refusals(scene, l, self.planted.rays))
            {
                None => 0,
                Some(Ok(mask)) if scene.shadowing.rays.shadows => mask,
                Some(held) => {
                    if !keyed {
                        self.rays.tree_left_out.push(l.id.clone());
                    } else if let Err(kept) = held {
                        self.rays.receipt.kept.extend(kept);
                    }
                    continue;
                }
            };
            if self.rays.tree_lights.len() == ROWS {
                self.rays.tree_left_out.push(l.id.clone());
                continue;
            }
            let hash = f32::from_bits(op::light_hash(&l.id));
            let more = [hash, mask as f32, f32::from(u8::from(keyed)), 0.0];
            let record = fill::Record { light: rows, more };
            self.rays.tree_lights.push((i, record));
            let reach = match l.kind {
                LightKind::Area => FAR,
                _ => f64::from(rows[1][3]),
            };
            entries.push(Entry {
                at: l.pos,
                reach,
                power,
            });
            members.insert(i);
        }
        self.rays.tree_nodes = build(&entries, self.planted.rays.unstable_tree);
        members
    }

    pub(crate) fn tree_fill(&self, scores: &[f64]) -> Option<Fill> {
        if self.rays.tree_nodes.is_empty() {
            return None;
        }
        Some(
            self.rays
                .tree_lights
                .iter()
                .map(|&(i, r)| ((i, scores[i]), r))
                .unzip(),
        )
    }

    pub(crate) fn left_out(&mut self, cut: Vec<String>) -> Vec<String> {
        match self.rays.tree_nodes.is_empty() {
            true => cut,
            false => std::mem::take(&mut self.rays.tree_left_out),
        }
    }
}
