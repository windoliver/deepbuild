// DeepBuild patch (windoliver/deepbuild#5129): the narrow phase written as word columns for a
// checkpoint, each derived field written against its prediction, and read back.

use super::{ColliderGraphIndices, NarrowPhase};
use crate::alloc_prelude::*;
use crate::data::Coarena;
use crate::data::graph::{Edge, EdgeIndex, Graph, Node, NodeIndex};
use crate::dynamics::solver::solver_contact_graph::ContactRef;
use crate::dynamics::RigidBodyHandle;
use crate::dynamics::solver::solver_contact_graph::{GraphPos, SolverContactGraph};
use crate::geometry::contact_pair::{ContactRecycleState, PairEventStatus, RigidPairContacts};
use crate::geometry::{
    ColliderHandle, ContactData, ContactManifold, ContactManifoldData, ContactPair,
    InteractionGraph, IntersectionPair, PairContacts, SolverContact, SolverFlags,
};
use crate::math::{Pose, Real, Rotation, Vector};
use parry::query::{ContactManifoldsWorkspace, TrackedContact};
use parry::shape::PackedFeatureId;
use serde::{Serialize, de::DeserializeOwned};

/// How many word columns a checkpoint writes.
pub const COLUMNS: usize = 71;

const NODES: usize = 0;
const LINKS: usize = 1;
const PAIRS: usize = 2;
const HANDLES: usize = 3;
const RECYCLE_T: [usize; 3] = [4, 5, 6];
const RECYCLE_R: usize = 7;
const RECYCLE_A: usize = 11;
const RECYCLE_B: usize = 15;
const RECYCLE_E: usize = 19;
const MANIFOLDS: usize = 20;
const BODIES: usize = 21;
const NORMAL1: [usize; 3] = [22, 23, 24];
const NORMAL2: [usize; 3] = [25, 26, 27];
const NORMAL: [usize; 3] = [28, 29, 30];
const MATERIAL: usize = 31;
const FLAGS: usize = 32;
const COLORS: usize = 33;
const SOLVER_IDS: usize = 34;
const ANCHOR1: [usize; 3] = [35, 36, 37];
const ANCHOR2: [usize; 3] = [38, 39, 40];
const SOLVER_DIST: usize = 41;
const TANGENT: [usize; 3] = [42, 43, 44];
const LOCAL1: [usize; 3] = [45, 46, 47];
const LOCAL2: [usize; 3] = [48, 49, 50];
const DIST: usize = 51;
const FEATURE1: usize = 52;
const FEATURE2: usize = 53;
const IMPULSE: usize = 54;
const TANGENT_IMPULSE: [usize; 2] = [55, 56];
const WARMSTART: usize = 57;
const FRICTION: [usize; 2] = [58, 59];
const TWIST: usize = 60;
const TANGENT_WORLD: [usize; 3] = [61, 62, 63];
const ARM1: [usize; 3] = [64, 65, 66];
const ARM2: [usize; 3] = [67, 68, 69];
const PADDING: usize = 70;

/// Where a checkpoint's narrow phase is written: word columns, and values outside them.
pub trait CheckpointSink {
    /// Appends one word to a column.
    fn word(&mut self, column: usize, word: u32);
    /// Appends a value written outside the columns.
    fn side<T: Serialize + ?Sized>(&mut self, value: &T);
}

/// Where a checkpoint's narrow phase is read from, in the order [`CheckpointSink`] took it.
pub trait CheckpointSource {
    /// The next word of a column.
    fn word(&mut self, column: usize) -> Result<u32, String>;
    /// The next value written outside the columns.
    fn side<T: DeserializeOwned>(&mut self) -> Result<T, String>;
}

#[derive(Serialize, serde::Deserialize, Default)]
struct Rest {
    intersection_graph: InteractionGraph<ColliderHandle, IntersectionPair>,
    graph_indices: Coarena<ColliderGraphIndices>,
    body_solver_color_masks: Vec<u128>,
    pair_solver_hints: Vec<u16>,
    solver_graph_valid: bool,
    solver_graph_epoch: u32,
    solver_graph_mb_epoch: u32,
    force_event_pairs: Vec<u32>,
    force_event_flagged: Vec<u32>,
    force_list_valid: bool,
    buckets: Option<SolverContactGraph>,
}

fn f<S: CheckpointSink>(s: &mut S, column: usize, value: Real, prediction: Real) {
    s.word(column, value.to_bits() ^ prediction.to_bits());
}

fn v<S: CheckpointSink>(s: &mut S, column: [usize; 3], value: Vector, prediction: Vector) {
    f(s, column[0], value.x, prediction.x);
    f(s, column[1], value.y, prediction.y);
    f(s, column[2], value.z, prediction.z);
}

fn rf<R: CheckpointSource>(r: &mut R, column: usize, prediction: Real) -> Result<Real, String> {
    Ok(Real::from_bits(r.word(column)? ^ prediction.to_bits()))
}

fn rv<R: CheckpointSource>(r: &mut R, column: [usize; 3], prediction: Vector) -> Result<Vector, String> {
    Ok(Vector::new(
        rf(r, column[0], prediction.x)?,
        rf(r, column[1], prediction.y)?,
        rf(r, column[2], prediction.z)?,
    ))
}

fn written(p: &TrackedContact<ContactData>) -> ContactData {
    let mut c = p.data;
    if cfg!(feature = "test-drops-warmstart-impulses") {
        c.warmstart_impulse = 0.0;
        c.warmstart_tangent_impulse = Default::default();
    }
    c
}

fn rot<S: CheckpointSink>(s: &mut S, column: usize, q: Rotation) {
    for (k, c) in [q.x, q.y, q.z, q.w].into_iter().enumerate() {
        f(s, column + k, c, 0.0);
    }
}

fn rrot<R: CheckpointSource>(r: &mut R, column: usize) -> Result<Rotation, String> {
    let (x, y, z, w) = (rf(r, column, 0.0)?, rf(r, column + 1, 0.0)?, rf(r, column + 2, 0.0)?, rf(r, column + 3, 0.0)?);
    Ok(Rotation::from_xyzw(x, y, z, w))
}

fn handle_words(h: Option<RigidBodyHandle>, of: ColliderHandle) -> (u32, u32, u32) {
    let (ci, cg) = of.into_raw_parts();
    match h {
        None => (0, 0, 0),
        Some(h) => {
            let (i, g) = h.into_raw_parts();
            (1, i ^ ci, g ^ cg)
        }
    }
}

fn manifold_normal(m: &ContactManifold, recycle: Option<&ContactRecycleState>) -> Vector {
    match recycle {
        Some(rs) if m.subshape_poses.is_none() => rs.rot1 * m.local_n1,
        _ => Vector::ZERO,
    }
}

fn write_manifold<S: CheckpointSink>(
    s: &mut S,
    m: &ContactManifold,
    pair: &ContactPair,
    recycle: Option<&ContactRecycleState>,
) {
    let d = &m.data;
    s.word(MANIFOLDS, m.points.len() as u32);
    s.word(MANIFOLDS, d.solver_contacts.len() as u32);
    s.word(MANIFOLDS, m.subshape1);
    s.word(MANIFOLDS, m.subshape2);
    s.word(MANIFOLDS, m.subshape_poses.is_some() as u32);
    if let Some(poses) = &m.subshape_poses {
        s.side(poses);
    }
    for (h, of) in [(d.rigid_body1, pair.collider1), (d.rigid_body2, pair.collider2)] {
        let (some, i, g) = handle_words(h, of);
        s.word(BODIES, some);
        s.word(BODIES, i);
        s.word(BODIES, g);
    }
    v(s, NORMAL1, m.local_n1, Vector::ZERO);
    v(s, NORMAL2, m.local_n2, -m.local_n1);
    v(s, NORMAL, d.normal, manifold_normal(m, recycle));
    s.word(FLAGS, d.solver_flags.bits());
    s.word(FLAGS, d.solver_color as u32);
    s.word(FLAGS, d.solver_body_ids[0]);
    s.word(FLAGS, d.solver_body_ids[1]);
    s.word(FLAGS, pos_bits(d.graph_pos));
    s.word(FLAGS, d.relative_dominance as u16 as u32);
    s.word(FLAGS, d.user_data);
    f(s, MATERIAL, d.friction, 0.0);
    f(s, MATERIAL, d.restitution, 0.0);
    for sc in &d.solver_contacts {
        let id = sc.contact_id[0];
        s.word(SOLVER_IDS, id);
        let point = m.points.get((id & !crate::geometry::contact_pair::NEW_CONTACT_BIT) as usize);
        v(s, ANCHOR1, sc.anchor1, point.map(|p| p.local_p1).unwrap_or(Vector::ZERO));
        v(s, ANCHOR2, sc.anchor2, point.map(|p| p.local_p2).unwrap_or(Vector::ZERO));
        f(s, SOLVER_DIST, sc.dist, point.map(|p| p.dist).unwrap_or(0.0));
        v(s, TANGENT, sc.tangent_velocity, Vector::ZERO);
        f(s, PADDING, sc.padding[0], 0.0);
    }
    let first = m.points.first().map(written).unwrap_or_default();
    for (k, p) in m.points.iter().enumerate() {
        let c = &written(p);
        let lead = if k == 0 { ContactData::default() } else { first };
        v(s, LOCAL1, p.local_p1, Vector::ZERO);
        v(s, LOCAL2, p.local_p2, Vector::ZERO);
        f(s, DIST, p.dist, 0.0);
        s.word(FEATURE1, p.fid1.0);
        s.word(FEATURE2, p.fid2.0);
        f(s, IMPULSE, c.impulse, 0.0);
        f(s, TANGENT_IMPULSE[0], c.tangent_impulse.x, 0.0);
        f(s, TANGENT_IMPULSE[1], c.tangent_impulse.y, 0.0);
        f(s, WARMSTART, c.warmstart_impulse, c.impulse);
        f(s, FRICTION[0], c.warmstart_tangent_impulse.x, lead.warmstart_tangent_impulse.x);
        f(s, FRICTION[1], c.warmstart_tangent_impulse.y, lead.warmstart_tangent_impulse.y);
        f(s, TWIST, c.warmstart_twist_impulse, lead.warmstart_twist_impulse);
        v(s, TANGENT_WORLD, c.warmstart_tangent_world, lead.warmstart_tangent_world);
        v(s, ARM1, c.solver_dp1, Vector::ZERO);
        v(s, ARM2, c.solver_dp2, Vector::ZERO);
    }
}

fn read_manifold<R: CheckpointSource>(
    r: &mut R,
    collider1: ColliderHandle,
    collider2: ColliderHandle,
    recycle: Option<&ContactRecycleState>,
) -> Result<ContactManifold, String> {
    let points = r.word(MANIFOLDS)? as usize;
    let solver = r.word(MANIFOLDS)? as usize;
    let subshape1 = r.word(MANIFOLDS)?;
    let subshape2 = r.word(MANIFOLDS)?;
    let has_poses = r.word(MANIFOLDS)? != 0;
    let mut bodies = [None, None];
    for (slot, of) in bodies.iter_mut().zip([collider1, collider2]) {
        let (some, i, g) = (r.word(BODIES)?, r.word(BODIES)?, r.word(BODIES)?);
        let (ci, cg) = of.into_raw_parts();
        if some != 0 {
            *slot = Some(RigidBodyHandle::from_raw_parts(i ^ ci, g ^ cg));
        }
    }
    let local_n1 = rv(r, NORMAL1, Vector::ZERO)?;
    let local_n2 = rv(r, NORMAL2, -local_n1)?;
    let mut m = ContactManifold::with_data(
        subshape1,
        subshape2,
        ContactManifoldData::default(),
    );
    m.local_n1 = local_n1;
    m.local_n2 = local_n2;
    m.subshape_poses = if has_poses { Some(r.side()?) } else { None };
    let normal = rv(r, NORMAL, manifold_normal(&m, recycle))?;
    let d = &mut m.data;
    d.rigid_body1 = bodies[0];
    d.rigid_body2 = bodies[1];
    d.normal = normal;
    d.solver_flags = SolverFlags::from_bits_retain(r.word(FLAGS)?);
    d.solver_color = r.word(FLAGS)? as u8;
    d.solver_body_ids = [r.word(FLAGS)?, r.word(FLAGS)?];
    d.graph_pos = pos_of(r.word(FLAGS)?);
    d.relative_dominance = r.word(FLAGS)? as u16 as i16;
    d.user_data = r.word(FLAGS)?;
    d.friction = rf(r, MATERIAL, 0.0)?;
    d.restitution = rf(r, MATERIAL, 0.0)?;
    let mut ids = Vec::with_capacity(solver);
    d.solver_contacts.reserve_exact(solver);
    for _ in 0..solver {
        let id = r.word(SOLVER_IDS)?;
        ids.push(id);
        d.solver_contacts.push(SolverContact {
            contact_id: [id],
            anchor1: Vector::ZERO,
            anchor2: Vector::ZERO,
            dist: 0.0,
            tangent_velocity: Vector::ZERO,
            padding: [0.0],
        });
    }
    let mut anchors = Vec::with_capacity(solver);
    for _ in 0..solver {
        anchors.push([r.word(ANCHOR1[0])?, r.word(ANCHOR1[1])?, r.word(ANCHOR1[2])?, r.word(ANCHOR2[0])?, r.word(ANCHOR2[1])?, r.word(ANCHOR2[2])?, r.word(SOLVER_DIST)?, r.word(TANGENT[0])?, r.word(TANGENT[1])?, r.word(TANGENT[2])?, r.word(PADDING)?]);
    }
    m.points.reserve_exact(points);
    let mut first = ContactData::default();
    for k in 0..points {
        let lead = if k == 0 { ContactData::default() } else { first };
        let local_p1 = rv(r, LOCAL1, Vector::ZERO)?;
        let local_p2 = rv(r, LOCAL2, Vector::ZERO)?;
        let dist = rf(r, DIST, 0.0)?;
        let fid1 = PackedFeatureId(r.word(FEATURE1)?);
        let fid2 = PackedFeatureId(r.word(FEATURE2)?);
        let mut c = ContactData::default();
        c.impulse = rf(r, IMPULSE, 0.0)?;
        c.tangent_impulse.x = rf(r, TANGENT_IMPULSE[0], 0.0)?;
        c.tangent_impulse.y = rf(r, TANGENT_IMPULSE[1], 0.0)?;
        c.warmstart_impulse = rf(r, WARMSTART, c.impulse)?;
        c.warmstart_tangent_impulse.x = rf(r, FRICTION[0], lead.warmstart_tangent_impulse.x)?;
        c.warmstart_tangent_impulse.y = rf(r, FRICTION[1], lead.warmstart_tangent_impulse.y)?;
        c.warmstart_twist_impulse = rf(r, TWIST, lead.warmstart_twist_impulse)?;
        c.warmstart_tangent_world = rv(r, TANGENT_WORLD, lead.warmstart_tangent_world)?;
        c.solver_dp1 = rv(r, ARM1, Vector::ZERO)?;
        c.solver_dp2 = rv(r, ARM2, Vector::ZERO)?;
        if k == 0 {
            first = c;
        }
        m.points.push(TrackedContact { local_p1, local_p2, dist, fid1, fid2, data: c });
    }
    for (sc, w) in m.data.solver_contacts.iter_mut().zip(anchors) {
        let point = m.points.get((sc.contact_id[0] & !crate::geometry::contact_pair::NEW_CONTACT_BIT) as usize);
        let p1 = point.map(|p| p.local_p1).unwrap_or(Vector::ZERO);
        let p2 = point.map(|p| p.local_p2).unwrap_or(Vector::ZERO);
        let pd = point.map(|p| p.dist).unwrap_or(0.0);
        let x = |w: u32, p: Real| Real::from_bits(w ^ p.to_bits());
        sc.anchor1 = Vector::new(x(w[0], p1.x), x(w[1], p1.y), x(w[2], p1.z));
        sc.anchor2 = Vector::new(x(w[3], p2.x), x(w[4], p2.y), x(w[5], p2.z));
        sc.dist = x(w[6], pd);
        sc.tangent_velocity = Vector::new(x(w[7], 0.0), x(w[8], 0.0), x(w[9], 0.0));
        sc.padding = [x(w[10], 0.0)];
    }
    Ok(m)
}

fn write_recycle<S: CheckpointSink>(s: &mut S, rs: &ContactRecycleState) {
    v(s, RECYCLE_T, rs.pos12.translation, Vector::ZERO);
    rot(s, RECYCLE_R, rs.pos12.rotation);
    rot(s, RECYCLE_A, rs.rot1);
    rot(s, RECYCLE_B, rs.rot2);
    f(s, RECYCLE_E, rs.max_extent, 0.0);
    f(s, RECYCLE_E, rs.max_drift, 0.0);
}

fn read_recycle<R: CheckpointSource>(r: &mut R) -> Result<ContactRecycleState, String> {
    let translation = rv(r, RECYCLE_T, Vector::ZERO)?;
    let rotation = rrot(r, RECYCLE_R)?;
    Ok(ContactRecycleState {
        pos12: Pose::from_parts(translation, rotation),
        rot1: rrot(r, RECYCLE_A)?,
        rot2: rrot(r, RECYCLE_B)?,
        max_extent: rf(r, RECYCLE_E, 0.0)?,
        max_drift: rf(r, RECYCLE_E, 0.0)?,
    })
}

fn pos_bits(p: GraphPos) -> u32 {
    if p.is_some() {
        ((p.bucket() as u32) << 22) | p.local()
    } else {
        u32::MAX
    }
}

fn pos_of(bits: u32) -> GraphPos {
    if bits == u32::MAX {
        GraphPos::NONE
    } else {
        GraphPos::new((bits >> 22) as u16, bits & ((1 << 22) - 1))
    }
}

fn place(graph: &mut SolverContactGraph, pos: GraphPos, contact: ContactRef) -> bool {
    match graph.buckets.get_mut(pos.bucket() as usize) {
        Some(bucket) if bucket.len() == pos.local() as usize => {
            bucket.push(contact);
            true
        }
        _ => false,
    }
}

fn index_word(i: u32) -> u32 {
    i.wrapping_add(1)
}

impl NarrowPhase {
    /// Writes this narrow phase's persistent state for a checkpoint: what a restored world's
    /// next step reads, with each derived field written against its prediction.
    pub fn write_checkpoint<S: CheckpointSink>(&self, s: &mut S) {
        let buckets_rebuild = self.solver_graph_rebuilds_from_manifolds();
        s.side(&Rest {
            intersection_graph: self.intersection_graph.clone(),
            graph_indices: self.graph_indices.clone(),
            body_solver_color_masks: self.body_solver_color_masks.clone(),
            pair_solver_hints: self.pair_solver_hints.clone(),
            solver_graph_valid: self.solver_graph_valid,
            solver_graph_epoch: self.solver_graph_epoch,
            solver_graph_mb_epoch: self.solver_graph_mb_epoch,
            force_event_pairs: self.force_event_pairs.clone(),
            force_event_flagged: self.force_event_flagged.clone(),
            force_list_valid: self.force_list_valid,
            buckets: (!buckets_rebuild).then(|| self.solver_contact_graph.clone()),
        });
        s.side(&(self.force_event_pos.len() as u32, self.force_event_pos_rebuilds()));
        if !self.force_event_pos_rebuilds() {
            s.side(&self.force_event_pos);
        }
        let g = &self.contact_graph.graph;
        s.word(NODES, g.nodes.len() as u32);
        for n in &g.nodes {
            let (i, generation) = n.weight.into_raw_parts();
            s.word(NODES, i);
            s.word(NODES, generation);
            s.word(NODES, index_word(n.next[0].index() as u32));
            s.word(NODES, index_word(n.next[1].index() as u32));
        }
        s.word(PAIRS, g.edges.len() as u32);
        for e in &g.edges {
            for k in 0..2 {
                s.word(LINKS, index_word(e.node[k].index() as u32));
                s.word(LINKS, index_word(e.next[k].index() as u32));
                s.word(LINKS, index_word(e.prev[k].index() as u32));
            }
            let pair = &e.weight;
            let predicted = [g.nodes[e.node[0].index()].weight, g.nodes[e.node[1].index()].weight];
            for (h, p) in [pair.collider1, pair.collider2].into_iter().zip(predicted) {
                let (i, generation) = h.into_raw_parts();
                let (pi, pg) = p.into_raw_parts();
                s.word(HANDLES, i ^ pi);
                s.word(HANDLES, generation ^ pg);
            }
            s.word(PAIRS, pair.event_status.bits() as u32);
            match &pair.contacts {
                PairContacts::Soft { touching, .. } => {
                    s.word(PAIRS, 1);
                    s.word(PAIRS, *touching as u32);
                }
                PairContacts::Rigid(rigid) => {
                    s.word(PAIRS, 0);
                    s.word(PAIRS, rigid.manifolds.len() as u32);
                    s.word(PAIRS, rigid.solver_clusters.len() as u32);
                    s.word(PAIRS, rigid.workspace.is_some() as u32);
                    s.word(PAIRS, rigid.recycle_state.is_some() as u32);
                    s.word(COLORS, rigid.solver_color as u32);
                    s.word(COLORS, index_word(rigid.solver_color_bodies[0]));
                    s.word(COLORS, index_word(rigid.solver_color_bodies[1]));
                    if let Some(w) = &rigid.workspace {
                        s.side(w);
                    }
                    let recycle = rigid.recycle_state.as_ref();
                    if let Some(rs) = recycle {
                        write_recycle(s, rs);
                    }
                    for m in rigid.manifolds.iter().chain(&rigid.solver_clusters) {
                        write_manifold(s, m, pair, recycle);
                    }
                }
            }
        }
    }

    /// Reads a narrow phase [`Self::write_checkpoint`] wrote, its workspaces as a fresh one's.
    pub fn read_checkpoint<R: CheckpointSource>(r: &mut R) -> Result<Self, String> {
        let rest: Rest = r.side()?;
        let (pos_len, pos_rebuilds): (u32, bool) = r.side()?;
        let force_event_pos = if pos_rebuilds {
            let mut pos = vec![u32::MAX; pos_len as usize];
            for (k, e) in rest.force_event_pairs.iter().enumerate() {
                if let Some(slot) = pos.get_mut(*e as usize) {
                    *slot = k as u32;
                }
            }
            pos
        } else {
            r.side()?
        };
        let node_count = r.word(NODES)? as usize;
        let mut nodes = Vec::with_capacity(node_count);
        for _ in 0..node_count {
            let (i, generation) = (r.word(NODES)?, r.word(NODES)?);
            let next = [EdgeIndex::new(r.word(NODES)?.wrapping_sub(1)), EdgeIndex::new(r.word(NODES)?.wrapping_sub(1))];
            nodes.push(Node { weight: ColliderHandle::from_raw_parts(i, generation), next });
        }
        let edge_count = r.word(PAIRS)? as usize;
        let mut edges = Vec::with_capacity(edge_count);
        for _ in 0..edge_count {
            let mut node = [NodeIndex::new(0); 2];
            let mut next = [EdgeIndex::new(0); 2];
            let mut prev = [EdgeIndex::new(0); 2];
            for k in 0..2 {
                node[k] = NodeIndex::new(r.word(LINKS)?.wrapping_sub(1));
                next[k] = EdgeIndex::new(r.word(LINKS)?.wrapping_sub(1));
                prev[k] = EdgeIndex::new(r.word(LINKS)?.wrapping_sub(1));
            }
            let mut handles = [ColliderHandle::invalid(); 2];
            for (slot, n) in handles.iter_mut().zip(node) {
                let p: &Node<ColliderHandle> = nodes.get(n.index()).ok_or("a pair names a node past the graph's")?;
                let (pi, pg) = p.weight.into_raw_parts();
                *slot = ColliderHandle::from_raw_parts(r.word(HANDLES)? ^ pi, r.word(HANDLES)? ^ pg);
            }
            let event_status = PairEventStatus::from_bits_retain(r.word(PAIRS)? as u8);
            let contacts = match r.word(PAIRS)? {
                1 => PairContacts::Soft { touching: r.word(PAIRS)? != 0, candidates: Default::default() },
                _ => {
                    let manifolds = r.word(PAIRS)? as usize;
                    let clusters = r.word(PAIRS)? as usize;
                    let has_workspace = r.word(PAIRS)? != 0;
                    let has_recycle = r.word(PAIRS)? != 0;
                    let solver_color = r.word(COLORS)? as u8;
                    let solver_color_bodies = [r.word(COLORS)?.wrapping_sub(1), r.word(COLORS)?.wrapping_sub(1)];
                    let workspace: Option<ContactManifoldsWorkspace> = if has_workspace { Some(r.side()?) } else { None };
                    let recycle_state = if has_recycle { Some(read_recycle(r)?) } else { None };
                    let mut read = |n: usize| -> Result<Vec<ContactManifold>, String> {
                        (0..n).map(|_| read_manifold(r, handles[0], handles[1], recycle_state.as_ref())).collect()
                    };
                    let manifolds = read(manifolds)?;
                    let solver_clusters = read(clusters)?;
                    PairContacts::Rigid(RigidPairContacts {
                        manifolds,
                        solver_clusters,
                        solver_clusters_prev: Vec::new(),
                        solver_color,
                        solver_color_bodies,
                        workspace,
                        recycle_state,
                        soft: None,
                    })
                }
            };
            edges.push(Edge {
                weight: ContactPair { collider1: handles[0], collider2: handles[1], event_status, contacts },
                next,
                prev,
                node,
            });
        }
        let mut np = NarrowPhase::new();
        np.contact_graph = InteractionGraph { graph: Graph { nodes, edges } };
        np.intersection_graph = rest.intersection_graph;
        np.graph_indices = rest.graph_indices;
        np.body_solver_color_masks = rest.body_solver_color_masks;
        np.pair_solver_hints = rest.pair_solver_hints;
        np.solver_graph_valid = rest.solver_graph_valid;
        np.solver_graph_epoch = rest.solver_graph_epoch;
        np.solver_graph_mb_epoch = rest.solver_graph_mb_epoch;
        np.force_event_pairs = rest.force_event_pairs;
        np.force_event_pos = force_event_pos;
        np.force_event_flagged = rest.force_event_flagged;
        np.force_list_valid = rest.force_list_valid;
        np.solver_contact_graph = match rest.buckets {
            Some(b) => b,
            None => np.solver_graph_from_manifolds()?,
        };
        Ok(np)
    }

    fn force_event_pos_rebuilds(&self) -> bool {
        let mut pos = vec![u32::MAX; self.force_event_pos.len()];
        for (k, e) in self.force_event_pairs.iter().enumerate() {
            match pos.get_mut(*e as usize) {
                Some(slot) => *slot = k as u32,
                None => return false,
            }
        }
        pos == self.force_event_pos
    }

    fn solver_graph_from_manifolds(&self) -> Result<SolverContactGraph, String> {
        let mut graph = SolverContactGraph::new();
        let mut placed: Vec<(GraphPos, ContactRef)> = Vec::new();
        for (edge, e) in self.contact_graph.graph.edges.iter().enumerate() {
            if let PairContacts::Rigid(rigid) = &e.weight.contacts {
                for (k, m) in rigid.solver_manifolds().iter().enumerate() {
                    if m.data.graph_pos.is_some() {
                        placed.push((m.data.graph_pos, ContactRef { edge: edge as u32, manifold: k as u32 }));
                    }
                }
            }
        }
        placed.sort_unstable_by_key(|(p, _)| pos_bits(*p));
        for (pos, contact) in placed {
            if !place(&mut graph, pos, contact) {
                return Err("the solver graph's positions leave a gap".into());
            }
        }
        Ok(graph)
    }

    fn solver_graph_rebuilds_from_manifolds(&self) -> bool {
        self.solver_graph_from_manifolds()
            .is_ok_and(|g| g.buckets == self.solver_contact_graph.buckets)
    }
}
