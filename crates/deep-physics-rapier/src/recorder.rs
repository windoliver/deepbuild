use std::collections::VecDeque;

use super::*;
use segments::{Choice, Diff, Filter, Image};

#[derive(Clone)]
pub struct Saved {
    pub step: i64,
    pub bytes: u64,
    pub save_ms: f64,
    pub active_bodies: u64,
    pub state_changes: u64,
    pub active_contacts: u64,
    pub dirty_constraints: u64,
}

enum Kept {
    Diff(Diff, Vec<RigidBodyHandle>),
    Whole(Checkpoint),
}

pub struct Recorder {
    image: Image,
    ring: VecDeque<(i64, Kept, (u64, u64), Saved)>,
    at: Option<i64>,
    size: usize,
    full: bool,
    settle: bool,
    filter: StateFilter,
}

#[derive(Default)]
struct StateFilter {
    awake: Vec<bool>,
    marked: Vec<bool>,
    shapes: Vec<bool>,
    risen: Vec<RigidBodyHandle>,
    islands: Vec<bool>,
    persistent: Vec<bool>,
    leaves: Vec<bool>,
    homes: Vec<(Option<u32>, Option<u32>)>,
    slots: Vec<Option<usize>>,
    nodes: Shadow,
    parents: Shadow,
    masks: Shadow,
    graph: Echo<[u32; 3]>,
    pairs: Echo<(u32, Vec<ColliderHandle>)>,
    splits: Vec<(u32, Vec<RigidBodyHandle>)>,
    lit: Vec<RigidBodyHandle>,
    scan: Vec<RigidBodyHandle>,
    seen: Vec<bool>,
    locs: Vec<(u32, u32)>,
    contact_nodes: Echo<[u32; 4]>,
    links: Echo<[u32; 6]>,
    ends: Vec<[ColliderHandle; 2]>,
    edges: Vec<bool>,
    hints: Shadow,
    forces: Shadow,
    skipped: Vec<bool>,
    dropped: Vec<bool>,
    frame: u32,
    pair_count: Option<usize>,
    colliders: usize,
    pairs_kept: Option<usize>,
    locs_kept: Option<usize>,
    every: bool,
    plant: RingPlant,
}

#[derive(Clone, Copy, Default, PartialEq, Eq)]
pub enum RingPlant {
    #[default]
    None,
    SkipsWake,
    SkipsWokenIslandEdges,
}

impl RingPlant {
    pub fn named(name: Option<&str>) -> RingPlant {
        match name {
            Some("physics_ring_skips_wake") => RingPlant::SkipsWake,
            Some("physics_ring_skips_woken_island_edges") => RingPlant::SkipsWokenIslandEdges,
            _ => RingPlant::None,
        }
    }
}

#[derive(Default)]
struct Shadow {
    bytes: Vec<u8>,
    marks: Vec<bool>,
}

impl Shadow {
    fn compare<T: Copy>(&mut self, now: &[T], fresh: bool) {
        let n = std::mem::size_of::<T>();
        let now = unsafe {
            std::slice::from_raw_parts(now.as_ptr().cast::<u8>(), std::mem::size_of_val(now))
        };
        self.marks.clear();
        self.marks.resize(now.len() / n, fresh);
        let kept = self.bytes.len().min(now.len());
        if now[..kept] != self.bytes[..kept] {
            for (i, (was, is)) in self.bytes[..kept]
                .chunks_exact_mut(n)
                .zip(now.chunks_exact(n))
                .enumerate()
            {
                if was != is {
                    self.marks[i] = true;
                    was.copy_from_slice(is);
                }
            }
        }
        self.marks[kept / n..].iter_mut().for_each(|m| *m = true);
        self.bytes.truncate(kept);
        self.bytes.extend_from_slice(&now[kept..]);
    }
}

#[derive(Default)]
pub(crate) struct Touched {
    bodies: Vec<RigidBodyHandle>,
    shapes: Vec<ColliderHandle>,
}

impl Touched {
    fn note(&mut self, w: &PhysicsWorld) {
        let changed = |h: &&RigidBodyHandle| {
            w.bodies.get(**h).is_some_and(|rb| {
                rb.has_changes()
                    || !rb.is_fixed()
                        && (!rb.is_sleeping()
                            || rb.linvel() != Vector::ZERO
                            || rb.angvel() != Vector::ZERO
                            || rb.user_force() != Vector::ZERO
                            || rb.user_torque() != Vector::ZERO)
            })
        };
        let from = self.bodies.len();
        self.bodies
            .extend(w.bodies.modified_handles().iter().filter(changed));
        for h in &self.bodies[from..] {
            if let Some(rb) = w.bodies.get(*h).filter(|rb| !rb.is_enabled()) {
                self.shapes.extend_from_slice(rb.colliders());
            }
        }
        self.shapes
            .extend_from_slice(w.colliders.modified_handles());
    }
}

#[derive(Default)]
struct Echo<T> {
    last: Vec<T>,
    marks: Vec<bool>,
}

impl<T: Clone + PartialEq> Echo<T> {
    fn compare<B: std::borrow::Borrow<T>>(&mut self, now: impl Iterator<Item = B>, fresh: bool) {
        self.marks.clear();
        for (i, v) in now.enumerate() {
            let v = v.borrow();
            match self.last.get_mut(i) {
                Some(was) if !fresh && was == v => self.marks.push(false),
                Some(was) => {
                    was.clone_from(v);
                    self.marks.push(true);
                }
                None => {
                    self.last.push(v.clone());
                    self.marks.push(true);
                }
            }
        }
        self.last.truncate(self.marks.len());
    }

    fn hold(&mut self, now: &impl Iterator) -> bool {
        let held = now.size_hint() == (self.last.len(), Some(self.last.len()));
        if held {
            self.marks.clear();
            self.marks.resize(self.last.len(), false);
        }
        held
    }
}

const BODIES: [&str; 3] = ["bodies", "bodies", "items"];
const COLLIDERS: [&str; 3] = ["colliders", "colliders", "items"];
const NODES: [&str; 3] = ["broad_phase", "tree", "nodes"];
const PARENTS: [&str; 3] = ["broad_phase", "tree", "parents"];
const LEAVES: [&str; 4] = ["broad_phase", "tree", "leaf_node_indices", "v"];
const ISLANDS: [&str; 3] = ["islands", "islands", "v"];
const PERSISTENT: [&str; 4] = ["islands", "persistent", "islands", "v"];
const GRAPH: [&str; 3] = ["narrow_phase", "graph_indices", "data"];
const MASKS: [&str; 2] = ["narrow_phase", "body_solver_color_masks"];
const PAIRS: [&str; 3] = ["broad_phase", "pair_adjacency", "data"];
const CONTACT_NODES: [&str; 4] = ["narrow_phase", "contact_graph", "graph", "nodes"];
const EDGES: [&str; 4] = ["narrow_phase", "contact_graph", "graph", "edges"];
const HINTS: [&str; 2] = ["narrow_phase", "pair_solver_hints"];
const FORCES: [&str; 2] = ["narrow_phase", "force_event_pos"];
const PAIR_MAP: [&str; 2] = ["broad_phase", "pairs"];
const LOCS: [&str; 3] = ["islands", "persistent", "contact_link_locs"];

fn pick(marks: &[bool]) -> Choice<'_> {
    match marks.iter().any(|m| *m) {
        true => Choice::Marked(marks),
        false => Choice::Kept(marks.len()),
    }
}

impl Filter for StateFilter {
    fn choose(&self, path: &[&'static str]) -> Choice<'_> {
        if self.every {
            Choice::Every
        } else if path == BODIES {
            Choice::Marked(&self.marked)
        } else if path == COLLIDERS {
            Choice::Marked(&self.shapes)
        } else if path == NODES {
            pick(&self.nodes.marks)
        } else if path == PARENTS {
            pick(&self.parents.marks)
        } else if path == GRAPH {
            pick(&self.graph.marks)
        } else if path == MASKS {
            pick(&self.masks.marks)
        } else if path == PAIRS {
            pick(&self.pairs.marks)
        } else if path == LEAVES {
            Choice::Marked(&self.leaves)
        } else if path == ISLANDS {
            Choice::Marked(&self.islands)
        } else if path == PERSISTENT {
            Choice::Marked(&self.persistent)
        } else if path == EDGES {
            pick(&self.edges)
        } else if path == CONTACT_NODES {
            pick(&self.contact_nodes.marks)
        } else if path == HINTS {
            pick(&self.hints.marks)
        } else if path == FORCES {
            pick(&self.forces.marks)
        } else if path == PAIR_MAP {
            self.pairs_kept.map_or(Choice::Every, Choice::Kept)
        } else if path == LOCS {
            self.locs_kept.map_or(Choice::Every, Choice::Kept)
        } else {
            Choice::Every
        }
    }
}

fn put(marks: &mut Vec<bool>, at: Option<u32>) {
    if let Some(at) = at.map(|a| a as usize) {
        if marks.len() <= at {
            marks.resize(at + 1, false);
        }
        marks[at] = true;
    }
}

impl StateFilter {
    fn fit(&mut self, n: usize) {
        if self.marked.len() < n {
            self.awake.resize(n, false);
            self.marked.resize(n, false);
            self.homes.resize(n, (None, None));
            self.seen.resize(n, false);
        }
    }

    fn poke(&mut self, i: usize) {
        self.fit(i + 1);
        self.marked[i] = true;
    }

    fn mark(
        &mut self,
        w: &PhysicsWorld,
        fresh: bool,
        touched: &Touched,
        woken: &[RigidBodyHandle],
    ) -> (u64, u64) {
        let n = w.bodies.len().max(self.awake.len());
        self.marked.clear();
        self.fit(n);
        self.risen.clear();
        self.shapes.clear();
        self.shapes.resize(w.colliders.len(), false);
        for marks in [&mut self.islands, &mut self.persistent] {
            marks.iter_mut().for_each(|m| *m = false);
        }
        for h in &touched.bodies {
            self.poke(h.into_raw_parts().0 as usize);
        }
        for c in &touched.shapes {
            if let Some(s) = self.shapes.get_mut(c.into_raw_parts().0 as usize) {
                *s = true;
            }
            if let Some(parent) = w.colliders.get(*c).and_then(|c| c.parent()) {
                self.poke(parent.into_raw_parts().0 as usize);
            }
        }
        let mut scan = std::mem::take(&mut self.scan);
        scan.clear();
        if fresh {
            scan.extend(w.bodies.iter().map(|(h, _)| h));
        } else {
            scan.extend(w.islands.active_bodies());
            scan.extend_from_slice(&self.lit);
            scan.extend_from_slice(&touched.bodies);
            scan.extend(
                touched
                    .shapes
                    .iter()
                    .filter_map(|c| w.colliders.get(*c).and_then(|c| c.parent())),
            );
        }
        let splits: Vec<_> = w
            .islands
            .pending_splits()
            .map(|(id, b)| (id, b.to_vec()))
            .collect();
        for (id, bodies) in std::mem::take(&mut self.splits).iter().chain(&splits) {
            put(&mut self.persistent, Some(*id));
            for h in bodies {
                self.poke(h.into_raw_parts().0 as usize);
            }
            scan.extend_from_slice(bodies);
        }
        self.splits = splits;
        let locs = w.islands.contact_link_locs();
        self.locs_kept = Some(locs.len());
        if fresh || self.locs[..] != locs[..] {
            self.locs_kept = None;
            for i in 0..locs.len().max(self.locs.len()) {
                let (was, now) = (self.locs.get(i).copied(), locs.get(i).copied());
                if fresh || was != now {
                    for (island, _) in [was, now].into_iter().flatten().filter(|l| l.0 != u32::MAX)
                    {
                        put(&mut self.persistent, Some(island));
                    }
                }
            }
            self.locs.clear();
            self.locs.extend_from_slice(locs);
        }
        let (mut active, mut changes) = (0, 0);
        self.lit.clear();
        for &h in &scan {
            let Some(b) = w.bodies.get(h) else {
                continue;
            };
            let i = h.into_raw_parts().0 as usize;
            self.fit(i + 1);
            if std::mem::replace(&mut self.seen[i], true) {
                continue;
            }
            let awake = !b.is_fixed() && !b.is_sleeping();
            active += u64::from(awake);
            if awake {
                self.lit.push(h);
            }
            if awake != self.awake[i] {
                changes += 1;
                if awake {
                    self.risen.push(h);
                }
            }
            self.marked[i] |= awake || self.awake[i];
            self.awake[i] = awake;
            if self.marked[i] {
                for c in b.colliders() {
                    if let Some(s) = self.shapes.get_mut(c.into_raw_parts().0 as usize) {
                        *s = true;
                    }
                }
            }
            if self.marked[i] || fresh {
                let home = (
                    w.islands.active_island_of(&w.bodies, h),
                    w.islands.persistent_island_of(&w.bodies, h),
                );
                let was = std::mem::replace(&mut self.homes[i], home);
                for (active, persistent) in [was, home] {
                    put(&mut self.islands, active);
                    put(&mut self.persistent, persistent);
                }
            }
        }
        for h in &scan {
            self.seen[h.into_raw_parts().0 as usize] = false;
        }
        self.scan = scan;
        let tree = w.broad_phase.tree();
        let (nodes, parents) = tree.node_arrays();
        self.nodes.compare(nodes, fresh);
        self.parents.compare(parents, fresh);
        let (frame, mut found) = w.broad_phase.pair_frames();
        let (count, since) = (found.len(), frame.wrapping_sub(self.frame));
        let new = found.any(|f| f.wrapping_sub(self.frame).wrapping_sub(1) < since);
        let same = !fresh && !new && Some(count) == self.pair_count;
        (self.frame, self.pair_count) = (frame, Some(count));
        self.pairs_kept = same.then_some(count);
        let steady = same && touched.shapes.is_empty() && w.colliders.len() == self.colliders;
        self.colliders = w.colliders.len();
        let (graph, masks) = w.narrow_phase.solver_indices();
        if !(steady && self.graph.hold(&graph)) {
            self.graph.compare(graph, fresh);
        }
        self.masks.compare(masks, fresh);
        let adjacency = w.broad_phase.pair_adjacency().iter();
        if !(steady && self.pairs.hold(&adjacency)) {
            self.pairs.compare(adjacency, fresh);
        }
        self.slots.resize(w.colliders.len(), None);
        self.leaves.clear();
        self.leaves.resize(w.colliders.len(), false);
        for (leaf, slot) in self.slots.iter_mut().enumerate() {
            let now = tree.leaf_node_index(leaf as u32);
            if now != *slot || fresh {
                self.leaves[leaf] = true;
                *slot = now;
            }
        }
        self.mark_edges(w, fresh, steady, woken);
        (active, changes)
    }

    fn mark_edges(
        &mut self,
        w: &PhysicsWorld,
        fresh: bool,
        steady: bool,
        woken: &[RigidBodyHandle],
    ) {
        let (nodes, links, hints, forces) = w.narrow_phase.contact_graph_words();
        if !(steady && self.contact_nodes.hold(&nodes)) {
            self.contact_nodes.compare(nodes, fresh);
        }
        if !(steady && self.links.hold(&links)) {
            let ends = &mut self.ends;
            ends.clear();
            self.links.compare(
                links.map(|(c, l)| {
                    ends.push(c);
                    l
                }),
                fresh,
            );
        }
        self.hints.compare(hints, fresh);
        self.forces.compare(forces, fresh);
        let shapes = &self.shapes;
        let of = |c: &ColliderHandle| {
            shapes
                .get(c.into_raw_parts().0 as usize)
                .copied()
                .unwrap_or(true)
        };
        self.edges.clear();
        self.edges.extend(
            self.links
                .marks
                .iter()
                .zip(&self.ends)
                .map(|(&m, [a, b])| m || of(a) || of(b)),
        );
        self.dropped.clear();
        if self.plant != RingPlant::SkipsWokenIslandEdges {
            return;
        }
        self.skipped.clear();
        self.skipped.resize(w.colliders.len(), false);
        for h in woken.iter().chain(&self.risen) {
            for c in w.bodies.get(*h).map_or(&[][..], |b| b.colliders()) {
                if let Some(s) = self.skipped.get_mut(c.into_raw_parts().0 as usize) {
                    *s = true;
                }
            }
        }
        let skipped = &self.skipped;
        let skip = |c: &ColliderHandle| skipped.get(c.into_raw_parts().0 as usize) == Some(&true);
        self.dropped
            .extend(self.ends.iter().map(|[a, b]| skip(a) || skip(b)));
    }
}

impl Recorder {
    pub fn new(size: usize, full: bool, plant: RingPlant) -> Recorder {
        Recorder {
            image: Image::default(),
            ring: VecDeque::new(),
            at: None,
            size: size.max(1),
            full,
            settle: false,
            filter: StateFilter {
                plant,
                ..StateFilter::default()
            },
        }
    }

    fn whole_only(b: &Rapier) -> bool {
        b.flat.is_some() || b.lanes.is_some()
    }

    pub(crate) fn keep(&mut self, b: &mut Rapier, step: i64, steps: u64) -> Saved {
        let mut saved = Saved {
            step,
            bytes: 0,
            save_ms: 0.0,
            active_bodies: 0,
            state_changes: 0,
            active_contacts: 0,
            dirty_constraints: 0,
        };
        if self.at == Some(step) {
            if let Some((.., kept)) = self.ring.back() {
                saved = kept.clone();
            }
            return saved;
        }
        self.ring.retain(|(k, ..)| *k < step);
        let kept = if self.full || Recorder::whole_only(b) {
            Kept::Whole(b.checkpoint())
        } else {
            let fresh = self.image.is_empty();
            self.filter.every = std::mem::replace(&mut self.settle, fresh);
            let mut touched = b.touched.take().unwrap_or_default();
            touched.note(&b.world);
            let woken: Vec<RigidBodyHandle> = match self.filter.plant {
                RingPlant::SkipsWokenIslandEdges => self
                    .ring
                    .iter()
                    .filter_map(|(_, k, ..)| match k {
                        Kept::Diff(_, woke) => Some(woke.iter().copied()),
                        Kept::Whole(_) => None,
                    })
                    .flatten()
                    .collect(),
                _ => Vec::new(),
            };
            let (active, changes) = self.filter.mark(&b.world, fresh, &touched, &woken);
            touched.bodies.clear();
            touched.shapes.clear();
            b.touched = Some(touched);
            saved.active_bodies = active;
            saved.state_changes = changes;
            let after = b.state_bytes_of(Vec::new());
            let mut diff = self
                .image
                .record(&b.world, &after, &self.filter)
                .expect("a Rapier world serializes");
            if self.filter.dropped.contains(&true) {
                diff.forget(&EDGES, &self.filter.dropped);
            }
            saved.active_contacts =
                diff.count_at(&["narrow_phase", "contact_graph", "graph", "edges"]);
            saved.dirty_constraints =
                diff.count_at(&["impulse_joints", "joint_graph", "graph", "edges"])
                    + diff.count_at(&["multibody_joints", "multibodies", "items"]);
            Kept::Diff(diff, std::mem::take(&mut self.filter.risen))
        };
        saved.bytes = match &kept {
            Kept::Diff(d, _) => d.bytes() as u64,
            Kept::Whole(c) => c.state.len() as u64,
        };
        self.ring
            .push_back((step, kept, (steps, b.step), saved.clone()));
        while self.ring.len() > self.size {
            self.ring.pop_front();
        }
        self.at = Some(step);
        saved
    }

    pub fn oldest(&self) -> Option<u64> {
        self.ring.front().map(|(_, _, (steps, _), _)| *steps)
    }

    pub(crate) fn back(&mut self, b: &mut Rapier, step: i64) -> Option<Result<u64, Box<Refusal>>> {
        let at = self.ring.iter().position(|(k, ..)| *k == step)?;
        let newer: Vec<_> = self.ring.drain(at + 1..).collect();
        let (_, kept, steps, _) = self.ring.back()?;
        let (steps, at_step) = *steps;
        let restored = match kept {
            Kept::Whole(c) => b.restore(c),
            Kept::Diff(..) => {
                let mut risen = Vec::new();
                for (_, k, ..) in newer.into_iter().rev() {
                    if let Kept::Diff(d, woke) = k {
                        self.image.undo(d);
                        risen.extend(woke);
                    }
                }
                let whole = self.image.bytes();
                let r = b.load_whole(&whole, at_step);
                if self.filter.plant == RingPlant::SkipsWake {
                    for h in &risen {
                        if let Some(rb) = b.world.bodies.get_mut(*h) {
                            rb.wake_up(true);
                        }
                    }
                }
                self.filter.awake.clear();
                let _ = self.filter.mark(&b.world, true, &Touched::default(), &[]);
                b.touched = Some(Touched::default());
                self.settle = true;
                r
            }
        };
        self.at = Some(step);
        Some(restored.map(|_| steps))
    }
}

impl Rapier {
    pub(crate) fn note_touched(&mut self) {
        if let Some(t) = self.touched.as_mut() {
            t.note(&self.world);
        }
    }

    pub(crate) fn load_whole(&mut self, whole: &[u8], step: u64) -> Result<(), Box<Refusal>> {
        self.last_coordinates.clear();
        self.coordinates_after_step.clear();
        self.placed.clear();
        self.moved.clear();
        let pin = self.pin();
        let (world, rest) = postcard::take_from_bytes::<PhysicsWorld>(whole).map_err(|e| {
            Box::new(refusal(
                CHECKPOINT_REFUSED,
                "checkpoint/state".into(),
                Value::Null,
                format!(
                    "the checkpoint's state doesn't load as a {} {} world: {e}; nothing was loaded",
                    pin.backend, pin.version
                ),
            ))
        })?;
        self.load_world(world, rest, step);
        Ok(())
    }

    pub(crate) fn load_world(&mut self, world: PhysicsWorld, rest: &[u8], step: u64) {
        self.world = world;
        let rest = self.vehicles.restore(rest);
        let rest = self.soft.restore(rest);
        let rest = self.breaks.restore(rest, &mut self.uses);
        let rest = self.characters_of(rest);
        self.unknock();
        let rest = self.strengths_of(rest);
        let rest = self.thrusts_of(rest);
        let rest = self.bodywork.restore(rest);
        self.grabs = Rapier::grabs_of(rest);
        self.step = step;
        self.last.clear();
        if self.twin == Twin::CheckpointDropsTurns {
            self.drop_turns();
        }
    }
}

impl Rapier {
    pub(crate) fn awake_ids(&self) -> Vec<String> {
        self.bodies
            .iter()
            .filter(|(_, h)| {
                self.world
                    .bodies
                    .get(*h)
                    .is_some_and(|b| b.is_dynamic() && !b.is_sleeping())
            })
            .map(|(id, _)| id.clone())
            .collect()
    }
}
