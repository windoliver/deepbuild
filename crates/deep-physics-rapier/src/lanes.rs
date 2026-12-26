use std::collections::{BTreeMap, HashMap};

use deep_canvas_physics::backend::{
    Backend, BodyState, Canonical, Checkpoint, Held, Hit, Input, JointState, Query, ShapeRef,
    State, Targets,
};
use deep_canvas_physics::doc::{BodyKind, JointKind, Mode, Refusal, World};
use deep_canvas_physics::occurrence::{built_order, id_order, Raw};
use rapier3d::prelude::*;

use crate::{Rapier, Twin};

pub(crate) const LANE_BODIES: usize = 512;
pub(crate) const MOST_LANES: usize = 8;

pub(crate) struct Lanes {
    pub(crate) lanes: Vec<Rapier>,
    doc: World,
    order: Vec<String>,
    owner: BTreeMap<String, usize>,
    pub(crate) threads: usize,
    pub(crate) finish_order: bool,
    last: Vec<Raw>,
    pub(crate) islands: Vec<String>,
    pub(crate) used: u64,
}

struct Island {
    lane: usize,
    lowest: String,
    bodies: Vec<RigidBodyHandle>,
    aabb: Aabb,
    moving: bool,
}

struct Moved {
    id: String,
    body: RigidBody,
    colliders: Vec<(Collider, ShapeRef)>,
}

type Ends = (Option<String>, Option<String>);

type Stepped = (usize, Result<(), Box<Refusal>>, Vec<Island>);

fn by_id(a: &str, b: &str) -> std::cmp::Ordering {
    id_order(a).cmp(&id_order(b))
}

fn find(r: &Rapier, id: &str) -> Option<RigidBodyHandle> {
    let at = r.bodies.binary_search_by(|(b, _)| by_id(b, id));
    at.ok().map(|i| r.bodies[i].1)
}

fn end_handle(
    dst: &mut Rapier,
    placed: &BTreeMap<String, RigidBodyHandle>,
    e: &Option<String>,
) -> RigidBodyHandle {
    match e {
        Some(b) => placed
            .get(b)
            .copied()
            .or_else(|| find(dst, b))
            .expect("a joint's body"),
        None => match dst.world_body {
            Some(h) => h,
            None => {
                let h = dst.world.insert_body(RigidBodyBuilder::fixed());
                dst.world_body = Some(h);
                h
            }
        },
    }
}

fn fits(w: &World, whole: &Rapier) -> bool {
    let bodies = w.bodies.values().all(|b| {
        matches!(b.kind, BodyKind::Static | BodyKind::Dynamic)
            && b.vehicle.is_none()
            && b.character.is_none()
            && b.follow.is_none()
            && b.dents.is_none()
    });
    let joints = w
        .joints
        .values()
        .all(|j| !j.articulated && j.cone.is_none() && j.latch.is_none() && !j.kind.couples(false));
    w.parallel_islands
        && w.dimensions == 3
        && w.mode == Mode::Dynamic
        && whole.twin == Twin::None
        && whole.test.is_none()
        && w.soft.is_empty()
        && w.breakables.is_empty()
        && w.forces.is_empty()
        && w.solve.is_none()
        && w.outputs.values().all(|o| o.crossings.is_empty())
        && w.contact_materials.values().all(|m| m.tangent_speed == 0.0)
        && bodies
        && joints
}

struct Sets(Vec<usize>);

impl Sets {
    fn new(n: usize) -> Self {
        Sets((0..n).collect())
    }
    fn root(&mut self, mut i: usize) -> usize {
        while self.0[i] != i {
            self.0[i] = self.0[self.0[i]];
            i = self.0[i];
        }
        i
    }
    fn join(&mut self, a: usize, b: usize) {
        let (a, b) = (self.root(a), self.root(b));
        if a != b {
            self.0[a.max(b)] = a.min(b);
        }
    }
}

fn reach(r: &Rapier, h: RigidBodyHandle) -> Aabb {
    let p = &r.world.integration_parameters;
    let rb = &r.world.bodies[h];
    let mut out = Aabb::new_invalid();
    for c in rb.colliders() {
        let aabb = r.world.colliders[*c].compute_aabb();
        let size = (aabb.maxs - aabb.mins).length() * 0.5;
        let travel = (rb.linvel().length() + rb.angvel().length() * size) * p.dt;
        out.merge(&aabb.loosened(2.0 * travel + p.prediction_distance()));
    }
    out
}

fn islands_of(r: &Rapier, lane: usize) -> Vec<Island> {
    let dynamic: Vec<(usize, RigidBodyHandle)> = r
        .bodies
        .iter()
        .enumerate()
        .filter(|(_, (_, h))| r.world.bodies[*h].is_dynamic())
        .map(|(i, (_, h))| (i, *h))
        .collect();
    let most = dynamic
        .iter()
        .map(|(_, h)| h.into_raw_parts().0 as usize)
        .max();
    let mut slot = vec![usize::MAX; most.map_or(0, |m| m + 1)];
    for (k, (_, h)) in dynamic.iter().enumerate() {
        slot[h.into_raw_parts().0 as usize] = k;
    }
    let at = |h: Option<RigidBodyHandle>| {
        let k = *slot.get(h?.into_raw_parts().0 as usize)?;
        (k != usize::MAX && dynamic[k].1 == h?).then_some(k)
    };
    let parent = |c: ColliderHandle| r.world.colliders.get(c).and_then(|c| c.parent());
    let mut sets = Sets::new(dynamic.len());
    for p in r
        .world
        .contact_pairs()
        .filter(|p| p.has_any_active_contact())
    {
        if let (Some(a), Some(b)) = (at(parent(p.collider1)), at(parent(p.collider2))) {
            sets.join(a, b);
        }
    }
    for (c1, _, c2, _, on) in r.world.intersection_pairs() {
        if let (true, Some(a), Some(b)) = (on, at(parent(c1)), at(parent(c2))) {
            sets.join(a, b);
        }
    }
    for (_, j) in r.world.impulse_joints.iter() {
        if let (Some(a), Some(b)) = (at(Some(j.body1())), at(Some(j.body2()))) {
            sets.join(a, b);
        }
    }
    let mut out: Vec<Island> = Vec::new();
    let mut of_root: HashMap<usize, usize> = HashMap::new();
    for (k, (i, h)) in dynamic.iter().enumerate() {
        let root = sets.root(k);
        let n = *of_root.entry(root).or_insert_with(|| {
            out.push(Island {
                lane,
                lowest: r.bodies[*i].0.clone(),
                bodies: Vec::new(),
                aabb: Aabb::new_invalid(),
                moving: false,
            });
            out.len() - 1
        });
        let rb = &r.world.bodies[*h];
        let island = &mut out[n];
        island.bodies.push(*h);
        island.aabb.merge(&reach(r, *h));
        island.moving |= !rb.is_sleeping();
    }
    out
}

fn active(islands: &[Island]) -> Vec<String> {
    let mut out: Vec<String> = islands
        .iter()
        .filter(|i| i.moving)
        .map(|i| i.lowest.clone())
        .collect();
    out.sort_by(|a, b| by_id(a, b));
    out
}

pub(crate) fn stepped(r: &Rapier) -> Vec<String> {
    active(&islands_of(r, 0))
}

fn first_islands(whole: &Rapier, w: &World, dynamic: &[&String]) -> Vec<Vec<usize>> {
    let index: BTreeMap<&str, usize> = dynamic
        .iter()
        .enumerate()
        .map(|(k, id)| (id.as_str(), k))
        .collect();
    let mut sets = Sets::new(dynamic.len());
    for j in w.joints.values() {
        let end = |e: &deep_canvas_physics::doc::End| e.body.as_deref().and_then(|b| index.get(b));
        if let (Some(a), Some(b)) = (end(&j.a), end(&j.b)) {
            sets.join(*a, *b);
        }
    }
    let boxes: Vec<Aabb> = dynamic
        .iter()
        .map(|id| reach(whole, find(whole, id).expect("a built body")))
        .collect();
    let mut by_x: Vec<usize> = (0..dynamic.len()).collect();
    by_x.sort_by(|a, b| boxes[*a].mins.x.total_cmp(&boxes[*b].mins.x).then(a.cmp(b)));
    for (n, &a) in by_x.iter().enumerate() {
        for &b in &by_x[n + 1..] {
            if boxes[b].mins.x > boxes[a].maxs.x {
                break;
            }
            if boxes[a].intersects(&boxes[b]) {
                sets.join(a, b);
            }
        }
    }
    let mut groups: BTreeMap<usize, Vec<usize>> = BTreeMap::new();
    for k in 0..dynamic.len() {
        let root = sets.root(k);
        groups.entry(root).or_default().push(k);
    }
    groups.into_values().collect()
}

impl Lanes {
    pub(crate) fn of(whole: &Rapier, w: &World) -> Result<Option<Lanes>, Vec<Refusal>> {
        if !fits(w, whole) {
            return Ok(None);
        }
        let order: Vec<String> = built_order(w).into_iter().cloned().collect();
        let dynamic: Vec<&String> = order
            .iter()
            .filter(|id| w.bodies[*id].kind == BodyKind::Dynamic)
            .collect();
        let first = first_islands(whole, w, &dynamic);
        let stacked: usize = first.iter().map(Vec::len).filter(|n| *n > 1).sum();
        let count = stacked.div_ceil(LANE_BODIES).min(MOST_LANES);
        if count < 2 {
            return Ok(None);
        }
        let mut load = vec![0usize; count];
        let mut owner = BTreeMap::new();
        for island in first {
            let lane = (0..count).min_by_key(|l| (load[*l], *l)).unwrap_or(0);
            load[lane] += island.len();
            for k in island {
                owner.insert(dynamic[k].clone(), lane);
            }
        }
        let mut out = Lanes {
            lanes: Vec::new(),
            doc: w.clone(),
            order,
            owner,
            threads: 1,
            finish_order: false,
            last: Vec::new(),
            islands: Vec::new(),
            used: 0,
        };
        out.lanes = (0..count)
            .map(|l| out.lane(whole, l))
            .collect::<Result<_, _>>()?;
        Ok(Some(out))
    }

    fn lane(&self, whole: &Rapier, l: usize) -> Result<Rapier, Vec<Refusal>> {
        let mut sub = self.doc.clone();
        let mine = |id: &Option<String>| {
            id.as_ref()
                .is_none_or(|b| self.owner.get(b).is_none_or(|o| *o == l))
        };
        sub.bodies
            .retain(|id, b| b.kind == BodyKind::Static || self.owner[id] == l);
        sub.joints.retain(|_, j| mine(&j.a.body) && mine(&j.b.body));
        sub.outputs.clear();
        sub.parallel_islands = false;
        let mut lane = Rapier {
            restore_any_version: whole.restore_any_version,
            rebuild_uses: whole.rebuild_uses,
            twin: whole.twin,
            module: whole.module,
            ..Rapier::default()
        };
        lane.build(&sub)?;
        lane.tags = whole.tags.clone();
        lane.pushes_read = whole.pushes_read;
        Ok(lane)
    }

    fn routed(&self, inputs: &[Input]) -> Vec<Vec<Input>> {
        let mut out = vec![Vec::new(); self.lanes.len()];
        for i in inputs {
            match self.owner.get(&i.target) {
                Some(l) => out[*l].push(i.clone()),
                None => out.iter_mut().for_each(|o| o.push(i.clone())),
            }
        }
        out
    }

    pub(crate) fn step(&mut self, inputs: &[Input], targets: &Targets) -> Result<(), Box<Refusal>> {
        let routed = self.routed(inputs);
        let threads = self.threads.clamp(1, self.lanes.len());
        let mut done: Vec<Stepped> = if threads == 1 {
            let lanes = self.lanes.iter_mut().zip(&routed).enumerate();
            lanes
                .map(|(l, (lane, i))| {
                    let r = lane.step(i, targets);
                    (l, r, islands_of(lane, l))
                })
                .collect()
        } else {
            let finished = std::sync::Mutex::new(Vec::new());
            let mut shares: Vec<Vec<(usize, &mut Rapier)>> =
                (0..threads).map(|_| Vec::new()).collect();
            for (l, lane) in self.lanes.iter_mut().enumerate() {
                shares[l % threads].push((l, lane));
            }
            std::thread::scope(|s| {
                for share in shares {
                    let (routed, finished) = (&routed, &finished);
                    s.spawn(move || {
                        for (l, lane) in share {
                            let r = lane.step(&routed[l], targets);
                            let islands = islands_of(lane, l);
                            finished
                                .lock()
                                .expect("a lane's result")
                                .push((l, r, islands));
                        }
                    });
                }
            });
            finished.into_inner().expect("the lanes' results")
        };
        if !self.finish_order {
            done.sort_by_key(|d| d.0);
        }
        self.last.clear();
        let mut islands = Vec::new();
        let mut refused = None;
        for (l, r, mut found) in done {
            if let Err(e) = r {
                refused = refused.or(Some((l, e)));
            }
            self.last.extend(self.lanes[l].occurrences());
            islands.append(&mut found);
        }
        if let Some((_, e)) = refused {
            return Err(e);
        }
        for island in islands.iter().filter(|i| i.moving) {
            self.used |= 1 << (island.lane % threads);
        }
        self.islands = active(&islands);
        islands.sort_by(|a, b| a.lane.cmp(&b.lane).then(by_id(&a.lowest, &b.lowest)));
        self.merge(islands);
        Ok(())
    }

    fn merge(&mut self, islands: Vec<Island>) {
        let mut by_x: Vec<usize> = (0..islands.len()).collect();
        by_x.sort_by(|a, b| {
            islands[*a]
                .aabb
                .mins
                .x
                .total_cmp(&islands[*b].aabb.mins.x)
                .then(a.cmp(b))
        });
        let mut sets = Sets::new(islands.len());
        for (n, &a) in by_x.iter().enumerate() {
            for &b in &by_x[n + 1..] {
                let (x, y) = (&islands[a], &islands[b]);
                if y.aabb.mins.x > x.aabb.maxs.x {
                    break;
                }
                if x.lane != y.lane && (x.moving || y.moving) && x.aabb.intersects(&y.aabb) {
                    sets.join(a, b);
                }
            }
        }
        let mut groups: BTreeMap<usize, Vec<usize>> = BTreeMap::new();
        for k in 0..islands.len() {
            let root = sets.root(k);
            groups.entry(root).or_default().push(k);
        }
        for mut group in groups.into_values().filter(|g| g.len() > 1) {
            group.sort_by(|a, b| by_id(&islands[*a].lowest, &islands[*b].lowest));
            let to = islands[group[0]].lane;
            for k in group {
                let island = &islands[k];
                if island.lane != to {
                    self.carry(island.lane, to, &island.bodies);
                }
            }
        }
    }

    fn carry(&mut self, from: usize, to: usize, handles: &[RigidBodyHandle]) {
        let mut src = std::mem::take(&mut self.lanes[from]);
        let mut dst = std::mem::take(&mut self.lanes[to]);
        let ids_of: HashMap<RigidBodyHandle, String> =
            src.bodies.iter().map(|(id, h)| (*h, id.clone())).collect();
        let mut ids: Vec<String> = handles.iter().map(|h| ids_of[h].clone()).collect();
        ids.sort_by(|a, b| by_id(a, b));
        let inside = |c: ColliderHandle| {
            src.world
                .colliders
                .get(c)
                .and_then(|c| c.parent())
                .is_some_and(|h| handles.contains(&h))
        };
        let touching: Vec<(ShapeRef, ShapeRef)> = src
            .world
            .contact_pairs()
            .filter(|p| p.has_any_active_contact() && (inside(p.collider1) || inside(p.collider2)))
            .filter_map(|p| {
                Some((
                    src.uses.get(&p.collider1)?.clone(),
                    src.uses.get(&p.collider2)?.clone(),
                ))
            })
            .collect();
        let sensing: Vec<(ShapeRef, ShapeRef)> = src
            .sensing_pairs()
            .into_iter()
            .filter(|(a, b)| inside(*a) || inside(*b))
            .filter_map(|(a, b)| Some((src.uses.get(&a)?.clone(), src.uses.get(&b)?.clone())))
            .collect();
        let world_body = src.world_body;
        let end_of = |h: RigidBodyHandle| match Some(h) == world_body {
            true => None,
            false => ids_of.get(&h).cloned(),
        };
        let joints: Vec<(String, ImpulseJointHandle, JointKind)> =
            src.joints
                .iter()
                .filter(|(_, h, _)| {
                    src.world.impulse_joints.get(*h).is_some_and(|j| {
                        handles.contains(&j.body1()) || handles.contains(&j.body2())
                    })
                })
                .cloned()
                .collect();
        let mut carried_joints: Vec<(String, JointKind, GenericJoint, Ends)> = Vec::new();
        for (id, h, kind) in &joints {
            let j = src
                .world
                .impulse_joints
                .get(*h)
                .expect("a joint of the lane");
            let ends = (end_of(j.body1()), end_of(j.body2()));
            let data = src
                .world
                .remove_impulse_joint(*h)
                .expect("a joint of the lane");
            carried_joints.push((id.clone(), *kind, data, ends));
        }
        let gone = |id: &String| joints.iter().any(|(j, _, _)| j == id);
        let motors: Vec<_> = src.motors.iter().filter(|m| gone(&m.0)).cloned().collect();
        let breakable: Vec<_> = src
            .breakable
            .iter()
            .filter(|b| gone(&b.0))
            .cloned()
            .collect();
        src.joints.retain(|j| !gone(&j.0));
        src.motors.retain(|m| !gone(&m.0));
        src.breakable.retain(|b| !gone(&b.0));
        let mut moved = Vec::new();
        for id in &ids {
            let h = find(&src, id).expect("a body of the lane");
            let colliders: Vec<ColliderHandle> = src.world.bodies[h].colliders().to_vec();
            let colliders = colliders
                .into_iter()
                .map(|c| {
                    let r = src.uses.remove(&c).expect("a shape use");
                    (
                        src.world
                            .remove_collider(c)
                            .expect("a collider of the lane"),
                        r,
                    )
                })
                .collect();
            let body = src.world.remove_body(h).expect("a body of the lane");
            moved.push(Moved {
                id: id.clone(),
                body,
                colliders,
            });
        }
        src.bodies
            .retain(|(id, _)| ids.binary_search_by(|x| by_id(x, id)).is_err());
        let mut placed = BTreeMap::new();
        for m in moved {
            let h = dst.world.insert_body(m.body);
            for (c, r) in m.colliders {
                let c = dst.world.insert_collider(c, Some(h));
                dst.uses.insert(c, r);
            }
            placed.insert(m.id.clone(), h);
            dst.bodies.push((m.id, h));
        }
        dst.bodies.sort_by(|a, b| by_id(&a.0, &b.0));
        for (id, kind, data, (a, b)) in carried_joints {
            let (h1, h2) = (
                end_handle(&mut dst, &placed, &a),
                end_handle(&mut dst, &placed, &b),
            );
            let h = dst.world.insert_impulse_joint(h1, h2, data);
            dst.joints.push((id.clone(), h, kind));
            for m in motors.iter().filter(|m| m.0 == id) {
                dst.motors.push((id.clone(), h, m.2, m.3.clone()));
            }
            for x in breakable.iter().filter(|x| x.0 == id) {
                dst.breakable.push((id.clone(), h, x.2.clone()));
            }
        }
        dst.joints.sort_by(|a, b| a.0.cmp(&b.0));
        dst.motors.sort_by(|a, b| a.0.cmp(&b.0));
        dst.breakable.sort_by(|a, b| a.0.cmp(&b.0));
        for id in &ids {
            if let Some(g) = src.grabs.remove(id) {
                dst.grabs.insert(id.clone(), g);
            }
            if let Some(t) = src.thrusts.remove(id) {
                dst.thrusts.insert(id.clone(), t);
            }
        }
        let collider = |r: &ShapeRef| {
            let h = placed
                .get(&r.body)
                .copied()
                .or_else(|| find(&dst, &r.body))?;
            dst.world.bodies[h]
                .colliders()
                .iter()
                .copied()
                .find(|c| dst.uses.get(c) == Some(r))
        };
        let keys = |pairs: &[(ShapeRef, ShapeRef)]| -> Vec<(ColliderHandle, ColliderHandle)> {
            pairs
                .iter()
                .filter_map(|(a, b)| Some((collider(a)?, collider(b)?)))
                .collect()
        };
        let (t, s) = (keys(&touching), keys(&sensing));
        dst.carry_pairs(&t, &s);
        self.lanes[from] = src;
        self.lanes[to] = dst;
        for id in ids {
            self.owner.insert(id, to);
        }
    }

    pub(crate) fn occurrences(&self) -> Vec<Raw> {
        self.last.clone()
    }

    fn of_body(&self, id: &str) -> usize {
        self.owner.get(id).copied().unwrap_or(0)
    }

    pub(crate) fn read(&self) -> State {
        let states: Vec<State> = self.lanes.iter().map(Rapier::read).collect();
        let mut bodies = Vec::with_capacity(self.order.len());
        for id in &self.order {
            let l = self.of_body(id);
            let s = &states[l];
            let at = s.bodies.binary_search_by(|b| by_id(&b.id, id));
            let Ok(at) = at else { continue };
            let mut state: BodyState = s.bodies[at].clone();
            if !self.owner.contains_key(id) {
                self.statics_pushes(id, &mut state);
            }
            bodies.push(state);
        }
        State {
            step: states[0].step,
            bodies,
            soft: Vec::new(),
            wings: Vec::new(),
            panels: Vec::new(),
        }
    }

    fn statics_pushes(&self, id: &str, state: &mut BodyState) {
        let mut net = Vector::ZERO;
        let (mut pushes, mut contacts) = (Vec::new(), 0);
        for lane in &self.lanes {
            let Some(h) = find(lane, id) else { continue };
            let (n, mut p, c) = lane.pushes(&lane.world.bodies[h]);
            net += n;
            pushes.append(&mut p);
            contacts += c;
        }
        pushes.sort_by(|a, b| by_id(&a.with, &b.with));
        state.contact_impulse = f64::from(net.length());
        state.pushes = pushes;
        state.contacts = contacts;
    }

    pub(crate) fn canonical(&self) -> Vec<Canonical> {
        let all: Vec<Vec<Canonical>> = self.lanes.iter().map(Rapier::canonical).collect();
        self.order
            .iter()
            .flat_map(|id| {
                let lane = &all[self.of_body(id)];
                let at = lane.partition_point(|c| by_id(&c.id, id).is_lt());
                lane[at..].iter().take_while(move |c| c.id == *id).cloned()
            })
            .collect()
    }

    pub(crate) fn held(&self) -> Held {
        let statics = self.order.len() - self.owner.len();
        let mut rigid_bodies = statics;
        let mut joints = 0;
        for lane in &self.lanes {
            let h = lane.held();
            rigid_bodies += h.rigid_bodies - statics;
            joints += h.joints;
        }
        let worlds = self.lanes.iter().filter(|l| l.world_body.is_some()).count();
        Held {
            rigid_bodies: rigid_bodies - worlds.saturating_sub(1),
            joints,
            soft: Vec::new(),
        }
    }

    pub(crate) fn joints(&self) -> Vec<JointState> {
        let mut all: Vec<JointState> = self.lanes.iter().flat_map(Rapier::joints).collect();
        all.sort_by(|a, b| a.id.cmp(&b.id));
        all
    }

    pub(crate) fn query(&self, q: &Query, groups: u32) -> Vec<Hit> {
        let mut all: Vec<Hit> = self.lanes.iter().flat_map(|l| l.query(q, groups)).collect();
        all.sort_by(|a, b| {
            a.distance
                .total_cmp(&b.distance)
                .then(by_id(&a.shape.body, &b.shape.body))
                .then(a.shape.index.cmp(&b.shape.index))
        });
        all.dedup_by(|a, b| a.shape == b.shape);
        all
    }

    pub(crate) fn ray(&self, from: [f64; 3], dir: [f64; 3], max: f64) -> Option<f64> {
        self.lanes
            .iter()
            .filter_map(|l| l.ray(from, dir, max))
            .min_by(f64::total_cmp)
    }

    pub(crate) fn solved(&self) -> std::time::Duration {
        self.lanes.iter().map(Rapier::solved).sum()
    }

    pub(crate) fn shift(&mut self, id: &str, field: usize, ulps: i64) -> bool {
        let l = self.of_body(id);
        self.lanes[l].shift(id, field, ulps)
    }

    pub(crate) fn enabled(&self, id: &str) -> bool {
        let lane = &self.lanes[self.of_body(id)];
        find(lane, id).is_none_or(|h| lane.world.bodies[h].is_enabled())
    }

    pub(crate) fn lane_of(&self, id: &str) -> Option<&Rapier> {
        self.lanes.get(self.of_body(id))
    }

    pub(crate) fn state(&self) -> Vec<u8> {
        let lanes: Vec<_> = self
            .lanes
            .iter()
            .map(|l| {
                let uses: Vec<(ColliderHandle, String, usize)> = {
                    let mut u: Vec<_> = l
                        .uses
                        .iter()
                        .map(|(c, r)| (*c, r.body.clone(), r.index))
                        .collect();
                    u.sort_by_key(|x| x.0.into_raw_parts());
                    u
                };
                let joints: Vec<(String, ImpulseJointHandle)> =
                    l.joints.iter().map(|(id, h, _)| (id.clone(), *h)).collect();
                (
                    l.bodies.clone(),
                    uses,
                    joints,
                    l.world_body,
                    l.carry.clone(),
                    l.state_bytes(),
                )
            })
            .collect();
        crate::frame::encode(&lanes)
    }

    pub(crate) fn restore(&mut self, whole: &Rapier, cp: &Checkpoint) -> Result<(), Box<Refusal>> {
        type Lane = (
            Vec<(String, RigidBodyHandle)>,
            Vec<(ColliderHandle, String, usize)>,
            Vec<(String, ImpulseJointHandle)>,
            Option<RigidBodyHandle>,
            (Vec<u128>, Vec<u128>),
            Vec<u8>,
        );
        let unread = |e: String| {
            Box::new(crate::refusal(
                crate::CHECKPOINT_REFUSED,
                "checkpoint/state".into(),
                serde_json::Value::Null,
                format!("the checkpoint's lanes don't load: {e}; nothing was loaded"),
            ))
        };
        let lanes: Vec<Lane> = crate::frame::decode(&cp.state).map_err(unread)?;
        let mut owner = BTreeMap::new();
        for (l, lane) in lanes.iter().enumerate() {
            for (id, _) in &lane.0 {
                if self
                    .doc
                    .bodies
                    .get(id)
                    .is_some_and(|b| b.kind == BodyKind::Dynamic)
                {
                    owner.insert(id.clone(), l);
                }
            }
        }
        self.owner = owner;
        let mut built = Vec::new();
        for (l, (bodies, uses, joints, world_body, carry, bytes)) in lanes.into_iter().enumerate() {
            let mut lane = self.lane(whole, l).map_err(|e| {
                Box::new(e.into_iter().next().unwrap_or_else(|| {
                    crate::refusal(
                        crate::CHECKPOINT_REFUSED,
                        "checkpoint/state".into(),
                        serde_json::Value::Null,
                        "a lane doesn't build".into(),
                    )
                }))
            })?;
            let kinds: BTreeMap<String, JointKind> = self
                .doc
                .joints
                .iter()
                .map(|(id, j)| (id.clone(), j.kind))
                .collect();
            lane.restore(&Checkpoint {
                state: bytes,
                ..cp.clone()
            })?;
            lane.bodies = bodies;
            lane.uses = uses
                .into_iter()
                .map(|(c, body, index)| (c, ShapeRef { body, index }))
                .collect();
            let handle = |id: &String| joints.iter().find(|j| &j.0 == id).map(|j| j.1);
            let motors = std::mem::take(&mut lane.motors).into_iter();
            lane.motors = motors
                .filter_map(|(id, _, k, m)| Some((id.clone(), handle(&id)?, k, m)))
                .collect();
            let breakable = std::mem::take(&mut lane.breakable).into_iter();
            lane.breakable = breakable
                .filter_map(|(id, _, b)| Some((id.clone(), handle(&id)?, b)))
                .collect();
            lane.joints = joints
                .iter()
                .map(|(id, h)| (id.clone(), *h, kinds[id]))
                .collect();
            lane.world_body = world_body;
            lane.carry = carry;
            built.push(lane);
        }
        self.lanes = built;
        self.last.clear();
        Ok(())
    }
}
