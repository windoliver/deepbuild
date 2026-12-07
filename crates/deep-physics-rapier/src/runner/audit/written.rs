//! #4236: the pairs of bodies the document writes into each other, read as the world stands before
//! a step: every two shape uses of two bodies whose collision groups let them collide, neither a
//! sensor, one dynamic, that no joint with `collide_connected` off joins; with the contact's depth
//! and its normal from the earlier body toward the later. A character's capsule is left out, which
//! its controller keeps out by its `offset`.

use std::collections::BTreeMap;

use deep_canvas_physics::doc::{BodyKind, World};
use deep_canvas_physics::overlap::{self, Written};
use rapier3d::parry::query;
use rapier3d::prelude::ColliderHandle;

use crate::Rapier;

impl Rapier {
    /// The pairs written deeper than `max` m, in canonical order; with `only`, those of that body
    /// alone, which counts while the world's steps leave it out (an `activate` input's).
    pub(crate) fn written(&self, w: &World, max: f64, only: Option<&str>) -> Vec<Written> {
        let counted = |id: &str| {
            w.bodies
                .get(id)
                .is_some_and(|b| b.kind != BodyKind::Character)
        };
        let mut boxes: Vec<(f32, f32, ColliderHandle, &str)> = Vec::new();
        for (h, u) in &self.uses {
            let c = &self.world.colliders[*h];
            let enabled = c
                .parent()
                .is_some_and(|p| self.world.bodies[p].is_enabled());
            let on = (c.is_enabled() && enabled) || only == Some(u.body.as_str());
            if on && !c.is_sensor() && counted(&u.body) {
                let aabb = c.compute_aabb();
                boxes.push((aabb.mins.x, aabb.maxs.x, *h, u.body.as_str()));
            }
        }
        boxes.sort_by(|p, q| {
            p.0.total_cmp(&q.0)
                .then(p.3.cmp(q.3))
                .then(p.2 .0.cmp(&q.2 .0))
        });
        let mut deepest: BTreeMap<(&str, &str), (f64, [f64; 3])> = BTreeMap::new();
        for (i, (_, end, h1, a)) in boxes.iter().enumerate() {
            for (start, _, h2, b) in &boxes[i + 1..] {
                if *start > *end {
                    break;
                }
                if a == b || only.is_some_and(|o| o != *a && o != *b) || overlap::joined(w, a, b) {
                    continue;
                }
                let (c1, c2) = (&self.world.colliders[*h1], &self.world.colliders[*h2]);
                let dynamic = |id: &str| w.bodies[id].kind == BodyKind::Dynamic;
                let (p, q) = (c1.compute_aabb(), c2.compute_aabb());
                let apart = p.mins.y > q.maxs.y
                    || q.mins.y > p.maxs.y
                    || p.mins.z > q.maxs.z
                    || q.mins.z > p.maxs.z;
                if apart
                    || !(dynamic(*a) || dynamic(*b))
                    || !c1.collision_groups().test(c2.collision_groups())
                {
                    continue;
                }
                let Ok(Some(k)) =
                    query::contact(c1.position(), c1.shape(), c2.position(), c2.shape(), 0.0)
                else {
                    continue;
                };
                let depth = f64::from(-k.dist);
                let n = [k.normal1.x, k.normal1.y, k.normal1.z].map(f64::from);
                let (key, n) = if a <= b {
                    ((*a, *b), n)
                } else {
                    ((*b, *a), n.map(|x| -x))
                };
                let e = deepest.entry(key).or_insert((0.0, n));
                if depth > e.0 {
                    *e = (depth, n);
                }
            }
        }
        deepest
            .into_iter()
            .filter(|(_, (d, _))| *d > max)
            .map(|((a, b), (d, n))| overlap::written(w, a, b, d, n))
            .collect()
    }
}

impl Rapier {
    /// The world's written overlaps as `physics.overlap` warnings, at the audit's default depth.
    pub(crate) fn overlaps(&self, w: &World) -> Vec<serde_json::Value> {
        self.written(w, overlap::MAX, None)
            .iter()
            .map(|o| o.issue(overlap::MAX))
            .collect()
    }
}
