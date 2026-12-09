//! #1918: what a step wrote (Occurrence list), read from the world after the step against the
//! world as the step found it. The gather only reads, so a world's bytes, hashes and checkpoints
//! are what they were; touching and sensing pairs and sleep come from the world itself, so a
//! restored world reads them again with nothing kept beside it. A breakable joint's steps past its
//! threshold are counted in its own `user_data`, which the world's bytes carry (joints.rs).

use deep_canvas_physics::doc::Breaks;
use deep_canvas_physics::occurrence::{code, Payload, Raw};
use rapier3d::parry::query::intersection_test;
use rapier3d::prelude::*;

use crate::{joints, Rapier};

type Key = (u32, u32);
/// A pair as the engine holds it: (collider1, collider2).
type Pair = (Key, Key);

type Found = (u32, bool, Vector, Vector, Vector);

/// The world as a step found it.
#[derive(Default)]
pub(crate) struct Before {
    touching: Vec<u128>,
    sensing: Vec<u128>,
    bodies: Vec<Option<Found>>,
    carried: (Vec<u128>, Vec<u128>),
}

impl Before {
    fn body(&self, h: RigidBodyHandle) -> Option<&Found> {
        let (index, generation) = h.into_raw_parts();
        let found = self.bodies.get(index as usize)?.as_ref()?;
        (found.0 == generation).then_some(found)
    }
}

fn packed(((a, b), (c, d)): &Pair) -> u128 {
    u128::from(*a) << 96 | u128::from(*b) << 64 | u128::from(*c) << 32 | u128::from(*d)
}

fn unpacked(k: u128) -> Pair {
    let part = |shift: u32| (k >> shift) as u32;
    ((part(96), part(64)), (part(32), part(0)))
}

fn unordered(p: Pair) -> u128 {
    packed(&(p.0.min(p.1), p.0.max(p.1)))
}

fn sorted(pairs: &mut Vec<u128>) {
    pairs.sort_unstable();
    pairs.dedup();
}

fn kind(name: &str) -> u8 {
    code(name).expect("a physics kind")
}

fn arr(v: Vector) -> [f32; 3] {
    [v.x, v.y, v.z]
}

impl Rapier {
    /// A pair's two colliders as this backend reads them: Rapier's (collider1, collider2), or on
    /// #1918's reversed test backend from the second collider's side.
    fn sides(&self, c1: ColliderHandle, c2: ColliderHandle) -> (ColliderHandle, ColliderHandle) {
        if self.reverse_pairs {
            (c2, c1)
        } else {
            (c1, c2)
        }
    }

    fn key(&self, c1: ColliderHandle, c2: ColliderHandle) -> Pair {
        let (a, b) = self.sides(c1, c2);
        (a.into_raw_parts(), b.into_raw_parts())
    }

    /// The pairs touching now, in the order this backend reads them.
    fn touching(&self) -> Vec<&ContactPair> {
        let mut out: Vec<&ContactPair> = self
            .world
            .contact_pairs()
            .filter(|p| p.has_any_active_contact())
            .collect();
        if self.reverse_pairs {
            out.reverse();
        }
        out
    }

    /// The sensor pairs overlapping now, each candidate whose collision groups interact tested
    /// on the poses the world holds: Rapier sets a pair's flag only when the next step starts, a
    /// step after the overlap.
    fn sensing(&self) -> Vec<Pair> {
        let mut out: Vec<Pair> = self
            .world
            .intersection_pairs()
            .filter(|(_, c1, _, c2, _)| {
                c1.collision_groups().test(c2.collision_groups())
                    && !(self.twin == crate::Twin::SensorDropsSleeping && self.asleep(c1, c2))
                    && intersection_test(c1.position(), c1.shape(), c2.position(), c2.shape())
                        .is_ok_and(|i| i.intersecting)
            })
            .map(|p| self.key(p.0, p.2))
            .collect();
        if self.reverse_pairs {
            out.reverse();
        }
        out
    }

    pub(crate) fn sensing_pairs(&self) -> Vec<(ColliderHandle, ColliderHandle)> {
        let handle = |k: Key| ColliderHandle::from_raw_parts(k.0, k.1);
        let pairs = self.sensing().into_iter();
        pairs.map(|(a, b)| (handle(a), handle(b))).collect()
    }

    pub(crate) fn carry_pairs(
        &mut self,
        touching: &[(ColliderHandle, ColliderHandle)],
        sensing: &[(ColliderHandle, ColliderHandle)],
    ) {
        let keys = |pairs: &[(ColliderHandle, ColliderHandle)], into: &mut Vec<u128>| {
            into.extend(
                pairs
                    .iter()
                    .map(|(a, b)| unordered((a.into_raw_parts(), b.into_raw_parts()))),
            );
            sorted(into);
        };
        keys(touching, &mut self.carry.0);
        keys(sensing, &mut self.carry.1);
    }

    fn asleep(&self, c1: &Collider, c2: &Collider) -> bool {
        [c1, c2].iter().any(|c| {
            c.parent()
                .is_some_and(|h| self.world.bodies[h].is_sleeping())
        })
    }

    /// The world as the next step finds it.
    pub(crate) fn before(&mut self) -> Before {
        let mut out = std::mem::take(&mut self.found);
        out.carried = std::mem::take(&mut self.carry);
        out.touching.clear();
        let touching = self
            .world
            .contact_pairs()
            .filter(|p| p.has_any_active_contact());
        out.touching
            .extend(touching.map(|p| packed(&self.key(p.collider1, p.collider2))));
        sorted(&mut out.touching);
        out.sensing.clear();
        out.sensing.extend(self.sensing().iter().map(packed));
        sorted(&mut out.sensing);
        out.bodies.clear();
        for (_, h) in &self.bodies {
            let (index, generation) = h.into_raw_parts();
            let rb = &self.world.bodies[*h];
            let at = (
                generation,
                rb.is_sleeping(),
                rb.linvel(),
                rb.angvel(),
                rb.center_of_mass(),
            );
            let index = index as usize;
            if out.bodies.len() <= index {
                out.bodies.resize(index + 1, None);
            }
            out.bodies[index] = Some(at);
        }
        out
    }

    pub(crate) fn keep(&mut self, before: Before) {
        self.found = before;
    }

    /// Each collider's body ID and shape-use index.
    fn shape_use(&self, k: Key) -> Option<(&str, u32)> {
        let u = self.uses.get(&ColliderHandle::from_raw_parts(k.0, k.1))?;
        Some((u.body.as_str(), u.index as u32))
    }

    fn rebuilt_uses(&self) -> std::collections::BTreeMap<Key, (&str, u32)> {
        crate::tally("uses");
        let mut out = std::collections::BTreeMap::new();
        for (id, h) in &self.bodies {
            for (i, c) in self.world.bodies[*h].colliders().iter().enumerate() {
                out.insert(c.into_raw_parts(), (id.as_str(), i as u32));
            }
        }
        out
    }

    fn raw(&self, name: &str, p: Pair, payload: Payload) -> Option<Raw> {
        let (a, au) = self.shape_use(p.0)?;
        let (b, bu) = self.shape_use(p.1)?;
        Some(Raw {
            kind: kind(name),
            a: a.to_string(),
            a_use: Some(au),
            b: Some(b.to_string()),
            b_use: Some(bu),
            payload,
        })
    }

    /// A body's velocity at `p` as the step found it.
    fn velocity_at(&self, before: &Before, c: ColliderHandle, p: Vector) -> Vector {
        let body = self.world.colliders[c].parent();
        match body.and_then(|b| before.body(b)) {
            Some((_, _, v, w, com)) => *v + w.cross(p - *com),
            None => Vector::ZERO,
        }
    }

    /// A new contact's `contact_begin {point, normal}`, and its `hit` when its normal approach
    /// speed before the solve reaches the world's `hit_threshold`: the point is the mean of its
    /// solver contacts' midpoints and the normal points from the first side read to the second.
    fn began(&self, before: &Before, pair: &ContactPair, out: &mut Vec<Raw>) {
        let manifolds = pair.solver_manifolds();
        let engine = manifolds.first().map_or(Vector::ZERO, |m| m.data.normal);
        let normal = if self.reverse_pairs { -engine } else { engine };
        let (c1, c2) = self.sides(pair.collider1, pair.collider2);
        let (mut sum, mut n) = (Vector::ZERO, 0.0f32);
        for m in manifolds {
            for c in &m.data.solver_contacts {
                let (p1, p2) = m.data.solver_contact_world_points(c, &self.world.bodies);
                sum += (p1 + p2) * 0.5;
                n += 1.0;
            }
        }
        let point = if n > 0.0 { sum / n } else { Vector::ZERO };
        let key = (c1.into_raw_parts(), c2.into_raw_parts());
        let contact = Payload::Contact {
            point: arr(point),
            normal: arr(normal),
        };
        out.extend(self.raw("contact_begin", key, contact));
        let rel = self.velocity_at(before, c2, point) - self.velocity_at(before, c1, point);
        let speed = -rel.dot(normal);
        if speed < self.hit_threshold {
            return;
        }
        let mut tags: Vec<String> = [key.0, key.1]
            .iter()
            .filter_map(|k| self.shape_use(*k))
            .filter_map(|(id, u)| self.tags.get(&(id.to_string(), u)).cloned())
            .collect();
        tags.sort();
        tags.dedup();
        let impulse = pair.total_impulse().length();
        let hit = Payload::Hit {
            point: arr(point),
            normal: arr(normal),
            speed,
            impulse,
            tags,
        };
        out.extend(self.raw("hit", key, hit));
    }

    /// What the step that ran since `before` wrote: contacts begun and ended, sensors entered and
    /// left, and bodies come to rest or woken, in the engine's order.
    pub(crate) fn gather(&self, before: &Before) -> Vec<Raw> {
        if self.rebuild_uses {
            std::hint::black_box(self.rebuilt_uses());
        }
        let mut out = Vec::new();
        let mut stayed = vec![false; before.touching.len()];
        let mut held = vec![false; before.carried.0.len()];
        for pair in self.touching() {
            let key = self.key(pair.collider1, pair.collider2);
            match before.touching.binary_search(&packed(&key)) {
                Ok(i) => stayed[i] = true,
                Err(_) => match before.carried.0.binary_search(&unordered(key)) {
                    Ok(i) => held[i] = true,
                    Err(_) => self.began(before, pair, &mut out),
                },
            }
        }
        let gone = |was: &[u128], stayed: Vec<bool>| -> Vec<Pair> {
            let kept = was.iter().zip(stayed).filter(|(_, stayed)| !stayed);
            kept.map(|(p, _)| unpacked(*p)).collect()
        };
        let mut ended = gone(&before.touching, stayed);
        ended.extend(gone(&before.carried.0, held));
        let mut stayed = vec![false; before.sensing.len()];
        let mut held = vec![false; before.carried.1.len()];
        let mut entered = Vec::new();
        for p in self.sensing() {
            match before.sensing.binary_search(&packed(&p)) {
                Ok(i) => stayed[i] = true,
                Err(_) => match before.carried.1.binary_search(&unordered(p)) {
                    Ok(i) => held[i] = true,
                    Err(_) => entered.push(p),
                },
            }
        }
        let mut left = gone(&before.sensing, stayed);
        left.extend(gone(&before.carried.1, held));
        if self.reverse_pairs {
            ended.reverse();
            left.reverse();
        }
        out.extend(
            ended
                .into_iter()
                .filter_map(|p| self.raw("contact_end", p, Payload::None)),
        );
        for p in entered {
            out.extend(self.raw("sensor_enter", p, Payload::None));
        }
        out.extend(
            left.into_iter()
                .filter_map(|p| self.raw("sensor_exit", p, Payload::None)),
        );
        for (id, h) in &self.bodies {
            let rb = &self.world.bodies[*h];
            let was = before.body(*h).is_some_and(|b| b.1);
            if rb.is_dynamic() && was != rb.is_sleeping() {
                let name = if was { "wake" } else { "rest" };
                out.push(Raw {
                    kind: kind(name),
                    a: id.clone(),
                    a_use: None,
                    b: None,
                    b_use: None,
                    payload: Payload::None,
                });
            }
        }
        out
    }

    /// Each breakable joint's force and torque after the step (#523: its locks' and limits', never
    /// its motor's); one past `breaks_at` for `over_steps` steps is disabled and writes `break`. The
    /// count lives in the joint's `user_data` beside its turns, written only when it changes.
    pub(crate) fn breaks(&mut self) -> Vec<Raw> {
        let mut out = Vec::new();
        let breakable: Vec<(String, ImpulseJointHandle, Breaks)> = self.breakable.clone();
        for (id, h, b) in breakable {
            let enabled = self
                .world
                .impulse_joints
                .get(h)
                .filter(|j| j.data.is_enabled());
            let (Some(j), Some((force, torque))) = (enabled, self.load(h)) else {
                continue;
            };
            let past = b.force.is_some_and(|x| f64::from(force) > x)
                || b.torque.is_some_and(|x| f64::from(torque) > x);
            let u = j.data.user_data;
            let count = joints::past(u);
            let next = if past { count + 1 } else { 0 };
            if next == count {
                continue;
            }
            let Some(j) = self.world.impulse_joints.get_mut(h, false) else {
                continue;
            };
            j.data.user_data = joints::packed(next, joints::turns(u));
            if next >= b.over_steps {
                j.data.set_enabled(false);
                let payload = Payload::Break { force, torque };
                out.push(Raw {
                    kind: kind("break"),
                    a: id,
                    a_use: None,
                    b: None,
                    b_use: None,
                    payload,
                });
            }
        }
        out
    }

    pub(crate) fn nan_faults(&self) -> Vec<Raw> {
        let q = self.world.quarantine();
        if q.bodies().is_empty() && q.colliders().is_empty() {
            return Vec::new();
        }
        let mut out = Vec::new();
        for (id, h) in &self.bodies {
            let mut uses: Vec<u32> = q
                .colliders()
                .iter()
                .filter_map(|c| self.uses.get(c))
                .filter(|u| &u.body == id)
                .map(|u| u.index as u32)
                .collect();
            uses.sort_unstable();
            if uses.is_empty() && q.bodies().contains(h) {
                out.push(joints::fault(id, "nan"));
            }
            for u in uses {
                let mut row = joints::fault(id, "nan");
                row.a_use = Some(u);
                out.push(row);
            }
        }
        out
    }
}
