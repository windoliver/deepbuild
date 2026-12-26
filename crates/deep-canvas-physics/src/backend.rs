//! The backend interface (World and backend): what the physics module asks of a backend, in this
//! crate's own types only, so no engine type crosses it. `occurrences` reports what a step wrote
//! (#2011's sensor entries and exits, #1918's other kinds), which the module sorts; `query` and
//! `move_character` (#1919) keep every spatial query and character move behind it, and
//! `drive_vehicle` (#251) every vehicle's; the hash reads `canonical` (golden.rs).

use std::collections::{BTreeMap, BTreeSet};

use deep_canvas::ops;
use serde_json::Value;

use crate::caps::Caps;
use crate::doc::{Pose, Refusal, Shape, World};
use crate::occurrence::Raw;

/// What a step reads of its scene at its own time, evaluated before the solve: each kinematic
/// body's position from its `follow` path, each motor target a path sets, each coordinate a
/// kinematic solve drives (deg for a hinge, m for a slider, as written), and each force's channel
/// (#2371).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Targets {
    /// body → position, m; its rotation is its entry in `turns`, `[x, y, z, w]`, or its pose's.
    pub poses: BTreeMap<String, [f64; 3]>,
    pub turns: BTreeMap<String, [f64; 4]>,
    pub quats: BTreeSet<String>,
    pub motors: BTreeMap<String, f64>,
    /// joint → coordinate, in the solve's order.
    pub coords: Vec<(String, f64)>,
    /// force → what its channel holds: a drag's medium, m/s, or a spring's point, m.
    pub forces: BTreeMap<String, [f64; 3]>,
    pub caps: BTreeMap<String, f64>,
    pub drives: BTreeMap<String, f64>,
    pub pose_motors: BTreeMap<String, [f64; 4]>,
}

/// One entry of the world's input track (Input track entries).
#[derive(Clone, Debug, PartialEq)]
pub struct Input {
    pub kind: String,
    pub target: String,
    pub data: Value,
}

/// One body as a step left it.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct BodyState {
    pub id: String,
    pub pos: [f64; 3],
    /// `[x, y, z, w]`.
    pub rot: [f64; 4],
    pub linear: [f64; 3],
    /// deg/s.
    pub angular: [f64; 3],
    /// N·s: the size of the sum of the contact impulses the body took over the step that ended
    /// here, every substep's.
    pub contact_impulse: f64,
    pub pushes: Vec<Push>,
    pub sleeping: bool,
    /// #2248: kg, as the backend steps it.
    pub mass: f64,
    /// #2248: J: its kinetic energy plus its potential where it stands, −m g·p.
    pub energy: f64,
    /// #2248: the pairs of shape uses it is one of that touch after the step.
    pub contacts: u32,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Push {
    pub with: String,
    pub impulse: [f64; 3],
    pub friction: [f64; 3],
}

/// The world as the last step left it, bodies in canonical (ID) order.
#[derive(Clone, Debug, PartialEq)]
pub struct State {
    pub step: u64,
    pub bodies: Vec<BodyState>,
    /// Its soft bodies by ID (#524).
    pub soft: Vec<SoftState>,
    pub panels: Vec<PanelState>,
    pub wings: Vec<WingState>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct PanelState {
    pub id: String,
    pub offsets: std::sync::Arc<[[f32; 3]]>,
    pub deepest: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct WingState {
    pub id: String,
    pub lift_newtons: f64,
    pub drag_newtons: f64,
    pub alpha_deg: f64,
}

/// #524: one soft body as a step left it: each particle of its lattice, in address order.
#[derive(Clone, Debug, PartialEq)]
pub struct SoftState {
    pub id: String,
    pub positions: Vec<[f64; 3]>,
    pub velocities: Vec<[f64; 3]>,
}

/// #524: one soft body as the engine holds it, read back from the engine rather than the
/// document: how many of the engine's soft bodies it is (more than one once a tear splits it),
/// its particles, and a closed one's target volume over its rest volume, with whether the engine
/// holds that volume at all.
#[derive(Clone, Debug, PartialEq)]
pub struct SoftHeld {
    pub id: String,
    pub bodies: usize,
    pub particles: usize,
    pub volume_ratio: Option<f64>,
    pub volume_held: bool,
}

/// #524: what the engine holds: its rigid bodies and joints, none of a soft body's own counted,
/// and each soft body.
#[derive(Clone, Debug, PartialEq)]
pub struct Held {
    pub rigid_bodies: usize,
    pub joints: usize,
    pub soft: Vec<SoftHeld>,
}

/// One shape use: its body's ID and its index among the body's shapes.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct ShapeRef {
    pub body: String,
    pub index: usize,
}

/// The fields of a body's canonical state, in canonical order: pose, then velocity (Checkpoint
/// ring: `hash`). `rot` is the quaternion, `angular` rad/s.
pub const FIELDS: [&str; 13] = [
    "pos.x",
    "pos.y",
    "pos.z",
    "rot.x",
    "rot.y",
    "rot.z",
    "rot.w",
    "linear.x",
    "linear.y",
    "linear.z",
    "angular.x",
    "angular.y",
    "angular.z",
];

/// #2098: the fields of a 2D world's body in the canonical state: its position, its rotation as
/// the backend holds it, the cosine and sine of its turn about +Z, then its velocity, `angular`
/// rad/s about +Z.
pub const FLAT_FIELDS: [&str; 7] = [
    "pos.x", "pos.y", "rot.cos", "rot.sin", "linear.x", "linear.y", "angular",
];

/// The fields of a soft body's particle in the canonical state, after every body's (#524):
/// position, then velocity.
pub const PARTICLE_FIELDS: [&str; 6] = [
    "pos.x", "pos.y", "pos.z", "linear.x", "linear.y", "linear.z",
];

/// #182: the fields of a character body's own state in the canonical state, after every
/// body's (Checkpoint ring: `hash`): the walk it wants, its vertical speed, grounded, sliding and
/// crouched as 0 or 1, and how many shapes it touches; then each touched shape use as its body's
/// place in canonical order and its index, both named `touching`.
pub const CHARACTER_FIELDS: [&str; 8] = [
    "wants.x", "wants.y", "wants.z", "vertical", "grounded", "sliding", "crouched", "touching",
];

pub const PLATFORM_FIELDS: [&str; 4] = ["stands_on", "carried.x", "carried.y", "carried.z"];

pub const SEATED_FIELDS: [&str; 1] = ["seated"];

pub const KNOCKED_FIELDS: [&str; 1] = ["knocked"];
pub const LIFTED_FIELDS: [&str; 1] = ["lift"];

/// #182: one character body's own state as a step left it (Body `body@1`: character: State).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct CharacterState {
    pub id: String,
    /// m/s: the walk it wants, its part along up dropped.
    pub wants: [f32; 3],
    /// m/s along up.
    pub vertical: f32,
    pub grounded: bool,
    pub sliding: bool,
    pub crouched: bool,
    /// The shape uses its controller touched in its last step, sorted.
    pub touching: Vec<ShapeRef>,
    pub stands_on: Option<String>,
    pub carried: [f32; 3],
    pub seated: Option<String>,
    pub knocked: Option<u64>,
    pub lift: f32,
}

/// One body's, one particle's (`<soft>#<address>`), one vehicle body's own or one wheel's
/// (`<body>#<wheel>`, #251), or one character body's own (#182) canonical state: the backend's own
/// f32 value of each of its `names` (`FIELDS`, `PARTICLE_FIELDS`, `HELD_FIELDS`, `WHEEL_FIELDS` or
/// `CHARACTER_FIELDS`), never converted, so a hash of it reads exactly what the backend steps.
#[derive(Clone, Debug, PartialEq)]
pub struct Canonical {
    pub id: String,
    pub values: Vec<f32>,
    pub names: &'static [&'static str],
}

impl Canonical {
    /// The name of its value `i`: its names', and past them (#182) `touching`, the two values
    /// each shape use a character body touches adds.
    pub fn field(&self, i: usize) -> &'static str {
        self.names.get(i).copied().unwrap_or("touching")
    }
}

/// #523: one joint as a step left it (Joint). `turns` and `past` are its own state, beside its
/// bodies', kept in checkpoints and the state hash; the rest are its readings.
#[derive(Clone, Debug, PartialEq)]
pub struct JointState {
    pub id: String,
    /// A hinge's whole turns, counted when a step's shortest signed change crosses ±180°.
    pub turns: i32,
    /// The steps it has spent past `breaks_at`.
    pub past: u32,
    pub given: bool,
    /// `joint_coordinate`: a hinge's angle between its bodies plus 360° a turn, deg; a slider's
    /// travel, m; none for another kind.
    pub coordinate: Option<f64>,
    pub velocity: Option<f64>,
    /// N and N·m: its locks' and limits' impulses over the substep they came from, never its
    /// motor's.
    pub force: f64,
    pub torque: f64,
    pub motor: f64,
}

/// #523: a hinge's angle between its bodies, deg in (−180, 180], from the rotation `[x, y, z, w]`
/// that takes its first frame to its second, whose axis is x, on pinned math (`deep_canvas::ops`),
/// so every machine reads it alike.
pub fn hinge_angle(q: [f64; 4]) -> f64 {
    let s = if q[3] < 0.0 { -1.0 } else { 1.0 };
    ops::deg(2.0 * ops::atan2(s * q[0], s * q[3]))
}

/// #523: the rotation `[x, y, z, w]` by `deg` about x, on pinned math.
pub fn about_x(deg: f64) -> [f64; 4] {
    let h = ops::rad(deg) / 2.0;
    [ops::sin(h), 0.0, 0.0, ops::cos(h)]
}

/// `v` turned by the quaternion `q` (`[x, y, z, w]`).
pub fn rotate(q: [f64; 4], v: [f64; 3]) -> [f64; 3] {
    let (u, w) = ([q[0], q[1], q[2]], q[3]);
    let cross = |a: [f64; 3], b: [f64; 3]| {
        [
            a[1] * b[2] - a[2] * b[1],
            a[2] * b[0] - a[0] * b[2],
            a[0] * b[1] - a[1] * b[0],
        ]
    };
    let t = cross(u, v).map(|x| 2.0 * x);
    let c = cross(u, t);
    [0, 1, 2].map(|i| v[i] + w * t[i] + c[i])
}

/// #2288: the rotation `b` then `a`, the quaternion product a·b (`[x, y, z, w]`).
pub fn product(a: [f64; 4], b: [f64; 4]) -> [f64; 4] {
    [
        a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
        a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
        a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
        a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
    ]
}

/// #523: the whole turns a hinge gains over a step from angle `a0` to `a1` (deg, each in
/// (−180, 180]): ±1 when the step's shortest signed change carries it across the wrap (Joint).
pub fn turn(a0: f64, a1: f64) -> i32 {
    let d = match a1 - a0 {
        d if d > 180.0 => d - 360.0,
        d if d <= -180.0 => d + 360.0,
        d => d,
    };
    match a0 + d {
        x if x > 180.0 => 1,
        x if x <= -180.0 => -1,
        _ => 0,
    }
}

/// #251: one wheel of a vehicle body as a step left it: its spin and the turn it made in that
/// step (deg), whether its ray met a shape, its suspension's length (m) and its steer (deg).
#[derive(Clone, Debug, PartialEq)]
pub struct WheelState {
    pub name: String,
    pub spin: f64,
    pub spin_rate: f64,
    pub touching: bool,
    pub length: f64,
    pub steer: f64,
}

/// #251: one vehicle body's own state: its wheels by name, and the drive (N), steer (deg) and
/// brake (N) it holds.
#[derive(Clone, Debug, PartialEq)]
pub struct VehicleState {
    pub id: String,
    pub wheels: Vec<WheelState>,
    pub drive: f64,
    pub steer: f64,
    pub brake: f64,
    pub free_speed: Option<f64>,
    pub balance: Option<BalanceState>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct BalanceState {
    pub lean: f64,
    pub roll_rate: f64,
}

pub const BALANCE_FIELDS: [&str; 2] = ["lean", "roll_rate"];

/// #251: a vehicle body's own fields in the canonical state, after every body's: the drive, steer
/// and brake it holds, under the body's ID; then each wheel's, under `<body>#<wheel>`.
pub const HELD_FIELDS: [&str; 3] = ["drive", "steer", "brake"];
pub const HELD_LINE_FIELDS: [&str; 4] = ["drive", "steer", "brake", "free_speed"];
pub const WHEEL_FIELDS: [&str; 3] = ["spin", "spin_rate", "touching"];
pub const HELD_TYRE_FIELDS: [&str; 7] = [
    "drive",
    "steer",
    "brake",
    "handbrake",
    "throttle",
    "gear",
    "engine_speed",
];
pub const HELD_TYRE_LINE_FIELDS: [&str; 8] = [
    "drive",
    "steer",
    "brake",
    "free_speed",
    "handbrake",
    "throttle",
    "gear",
    "engine_speed",
];

#[derive(Clone, Debug, PartialEq)]
pub struct TyreState {
    pub name: String,
    pub tyre: bool,
    pub slip_ratio: f64,
    pub slip_angle: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct DriveState {
    pub id: String,
    pub handbrake: f64,
    pub throttle: f64,
    pub gear: i32,
    pub engine_speed: Option<f64>,
    pub wheels: Vec<TyreState>,
}

/// A deep checkpoint: the backend's whole-world state as its own bytes, stamped with the backend
/// and the version that wrote them, which no other version loads (Checkpoint ring).
#[derive(Clone, Debug, PartialEq)]
pub struct Checkpoint {
    pub backend: String,
    pub version: String,
    pub features: Vec<String>,
    pub step: u64,
    pub state: Vec<u8>,
}

/// A spatial query against the state the last step left (World and backend: `query()`): a ray
/// from a point along a direction (normalized here) up to `max` m; a shape swept from one pose
/// to another; or a shape at a pose. `groups` is a mask over the world's `collision_groups`: a
/// shape use answers only when it is a member of one of them.
#[derive(Clone, Debug, PartialEq)]
pub enum Query {
    Ray {
        from: [f64; 3],
        dir: [f64; 3],
        max: f64,
    },
    Sweep {
        shape: Shape,
        from: Pose,
        to: Pose,
    },
    Overlap {
        shape: Shape,
        at: Pose,
    },
}

/// One shape use a query met, `distance` m along the ray or the sweep (0 for an overlap), with
/// the point it met in world space and the met shape's outward normal there (both zero for an
/// overlap).
#[derive(Clone, Debug, PartialEq)]
pub struct Hit {
    pub shape: ShapeRef,
    pub distance: f64,
    pub point: [f64; 3],
    pub normal: [f64; 3],
}

pub trait Backend {
    /// Its name and version, as `name@version`.
    fn id(&self) -> String;
    fn caps(&self) -> &'static Caps;
    /// Creates everything in canonical order, or the refusals that stop it.
    fn build(&mut self, world: &World) -> Result<(), Vec<Refusal>>;
    /// One step with the inputs stamped for it and the targets its channels set at its time, or
    /// the refusal of an input it can't apply.
    fn step(&mut self, inputs: &[Input], targets: &Targets) -> Result<(), Box<Refusal>>;
    /// What the last step wrote, in the engine's own order; the module sorts it (Occurrence list).
    fn occurrences(&self) -> Vec<Raw>;
    fn read(&self) -> State;
    /// Every body's canonical state, in canonical (ID) order, then each soft body's particles,
    /// by soft body ID and then address (#524).
    fn canonical(&self) -> Vec<Canonical>;
    /// #524: what the engine holds, read back from it.
    fn held(&self) -> Held;
    /// #523: every joint's state and readings, by ID.
    fn joints(&self) -> Vec<JointState>;
    fn checkpoint(&self) -> Checkpoint;
    /// Loads `checkpoint`, or refuses one another backend or version wrote, naming both, and
    /// loads nothing.
    fn restore(&mut self, checkpoint: &Checkpoint) -> Result<(), Box<Refusal>>;
    /// Every shape use `q` meets among those in `groups`, sorted by distance, then shape use: the
    /// one way physics.query, physics.cast@1 and nav.reach reach the engine's spatial queries.
    fn query(&self, q: &Query, groups: u32) -> Vec<Hit>;
    /// #182: each character body's own state as the last step left it, in canonical (priority,
    /// ID) order.
    fn characters(&self) -> Vec<CharacterState>;
    /// Moves character body `body` by `translation` m through the backend's character
    /// controller, which sets its kinematic target for the next step, sliding along what it
    /// meets; the translation it took, or the refusal naming a body that can't move so.
    fn move_character(
        &mut self,
        body: &str,
        translation: [f64; 3],
    ) -> Result<[f64; 3], Box<Refusal>>;
    /// #2014: how far along the unit `dir` the ray from `from` first meets a shape of the world
    /// as built or last stepped, within `max` m; none when it meets nothing.
    fn ray(&self, from: [f64; 3], dir: [f64; 3], max: f64) -> Option<f64>;
    /// #251: moves vehicle body `body` one step through the backend's vehicle controller: each
    /// wheel's ray cast down its chassis against the world as the last step left it, and its
    /// springs, drive, brakes and grip pushing the chassis over the coming step, from the drive,
    /// steer and brake it holds; or the refusal naming a body that isn't a vehicle.
    fn drive_vehicle(&mut self, body: &str) -> Result<(), Box<Refusal>>;
    /// #251: every vehicle body's own state, by ID.
    fn vehicles(&self) -> Vec<VehicleState>;
    fn drivetrains(&self) -> Vec<DriveState> {
        Vec::new()
    }
}
