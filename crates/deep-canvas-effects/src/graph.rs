//! A GPU operator as data (canvas primitives: GPU operator; Step and the closed step list;
//! Operator input; Operator output): read from its JSON with nothing executable in it. Reading
//! refuses what no graph may carry, shader text in a field first among them; [`crate::check`]
//! does the rest.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::{json, Map, Value};

/// What a collection target's `op` starts with (Effect and GPU operator: collection targets).
pub const COLLECTION: &str = "collection:";

/// The three kinds.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Kind {
    Material,
    Pass,
    Compute,
}

impl Kind {
    pub fn name(self) -> &'static str {
        match self {
            Kind::Material => "material",
            Kind::Pass => "pass",
            Kind::Compute => "compute",
        }
    }

    /// The bit the op table's `kinds` mask holds for it.
    pub fn bit(self) -> u8 {
        match self {
            Kind::Material => 1,
            Kind::Pass => 2,
            Kind::Compute => 4,
        }
    }
}

/// A scalar type.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Sc {
    Bool,
    I32,
    U32,
    F32,
}

impl Sc {
    pub fn wgsl(self) -> &'static str {
        match self {
            Sc::Bool => "bool",
            Sc::I32 => "i32",
            Sc::U32 => "u32",
            Sc::F32 => "f32",
        }
    }

    pub fn is_int(self) -> bool {
        matches!(self, Sc::I32 | Sc::U32)
    }
}

/// What a texture holds.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Tex {
    /// A filterable float texture (color, emission).
    Float,
    /// An unsigned integer texture (object IDs).
    Uint,
    /// A depth target.
    Depth,
}

/// A value's type (Step and the closed step list: types).
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Ty {
    /// A scalar (1 lane) or a vector of 2 to 4 lanes.
    V(Sc, u8),
    /// A literal integer, which widens to any number type.
    Int,
    /// `mat3x3<f32>` or `mat4x4<f32>`.
    Mat(u8),
    Tex(Tex),
    /// A 3D texture a compute operator wrote earlier in the frame (#483).
    Tex3(Tex),
    /// `array<T, n ≤ 16>`.
    Arr(Sc, u8, u32),
    /// A storage buffer of `count` scalars, read with `read` and written with `write`.
    Storage(Sc, u32),
}

impl Ty {
    pub const F32: Ty = Ty::V(Sc::F32, 1);
    pub const U32: Ty = Ty::V(Sc::U32, 1);
    pub const I32: Ty = Ty::V(Sc::I32, 1);
    pub const BOOL: Ty = Ty::V(Sc::Bool, 1);

    pub fn wgsl(&self) -> String {
        match self {
            Ty::V(sc, 1) => sc.wgsl().into(),
            Ty::V(sc, n) => format!("vec{n}<{}>", sc.wgsl()),
            Ty::Int => "i32".into(),
            Ty::Mat(n) => format!("mat{n}x{n}<f32>"),
            Ty::Tex(Tex::Float) => "texture_2d<f32>".into(),
            Ty::Tex(Tex::Uint) => "texture_2d<u32>".into(),
            Ty::Tex(Tex::Depth) => "texture_depth_2d".into(),
            Ty::Tex3(Tex::Uint) => "texture_3d<u32>".into(),
            Ty::Tex3(_) => "texture_3d<f32>".into(),
            Ty::Arr(sc, 1, n) => format!("array<{}, {n}>", sc.wgsl()),
            Ty::Arr(sc, l, n) => format!("array<vec{l}<{}>, {n}>", sc.wgsl()),
            // Bools are stored as u32 words.
            Ty::Storage(Sc::Bool, _) => "array<u32>".into(),
            Ty::Storage(sc, _) => format!("array<{}>", sc.wgsl()),
        }
    }

    /// Reads `f32`, `vec3`, `vec2<u32>`, `mat4x4<f32>`, `texture`, `texture<u32>`, `depth` and
    /// `array<u32, 16>`.
    pub fn parse(text: &str) -> Option<Ty> {
        let t: String = text.chars().filter(|c| !c.is_whitespace()).collect();
        let scalar = |s: &str| match s {
            "bool" => Some(Sc::Bool),
            "i32" => Some(Sc::I32),
            "u32" => Some(Sc::U32),
            "f32" => Some(Sc::F32),
            _ => None,
        };
        if let Some(sc) = scalar(&t) {
            return Some(Ty::V(sc, 1));
        }
        match t.as_str() {
            "mat3x3<f32>" | "mat3x3" | "mat3" => return Some(Ty::Mat(3)),
            "mat4x4<f32>" | "mat4x4" | "mat4" => return Some(Ty::Mat(4)),
            "texture" | "texture<f32>" => return Some(Ty::Tex(Tex::Float)),
            "texture<u32>" => return Some(Ty::Tex(Tex::Uint)),
            "depth" => return Some(Ty::Tex(Tex::Depth)),
            "texture3d" | "texture3d<f32>" => return Some(Ty::Tex3(Tex::Float)),
            "texture3d<u32>" => return Some(Ty::Tex3(Tex::Uint)),
            _ => {}
        }
        if let Some(rest) = t.strip_prefix("vec") {
            let n: u8 = rest.get(..1)?.parse().ok()?;
            if !(2..=4).contains(&n) {
                return None;
            }
            let sc = match rest.get(1..)? {
                "" => Sc::F32,
                inner => scalar(inner.strip_prefix('<')?.strip_suffix('>')?)?,
            };
            return Some(Ty::V(sc, n));
        }
        let inner = t.strip_prefix("array<")?.strip_suffix('>')?;
        let (elem, n) = inner.rsplit_once(',')?;
        let n: u32 = n.parse().ok()?;
        match Ty::parse(elem)? {
            Ty::V(sc, l) if (1..=16).contains(&n) => Some(Ty::Arr(sc, l, n)),
            _ => None,
        }
    }
}

/// Where an input's value comes from (Operator input: `from`).
#[derive(Clone, Debug, PartialEq)]
pub enum From {
    Param(String),
    Channel(String),
    /// An image by its SHA-256 (#431: `texture: sha256`), decoded as a map is, with its mips.
    Asset(String),
    /// A core target or an earlier operator's output, read this frame.
    Target {
        op: String,
        output: String,
    },
    /// A stepped operator's carried texture output as the previous fixed step left it (#1993).
    Previous {
        op: String,
        output: String,
    },
    /// A 3D texture a compute operator wrote earlier in the frame; `previous` marks a read of
    /// an earlier frame's, which the check refuses (#483).
    Texture3d {
        op: String,
        output: String,
        previous: bool,
    },
    /// Storage an operator wrote earlier in the frame; with `previous` (#252), a stepped
    /// operator's carried output as the previous fixed step left it.
    Storage {
        op: String,
        output: String,
        previous: bool,
    },
    Time,
    /// The fixed step a stepped operator computes, 0 for the first (#252).
    Step,
    /// A phase in [0, 1) of `period` flicks.
    Phase(u64),
    Seed,
    Role(String),
    /// A `spline@1`'s table, built at check from its points (#431): each piece's four cubic
    /// coefficients in 16 slots, then its points' x in 4.
    Spline(Vec<[f64; 4]>),
    /// A mark-set or instance column, per element: storage of its scalars.
    Column {
        item: String,
        name: String,
    },
    /// A builder attribute, per element: storage of its `lanes`-wide elements, packed (a vec3 at
    /// 12 bytes).
    Attribute {
        name: String,
        domain: String,
        lanes: u8,
    },
    Bind(String),
    Bone {
        of: String,
        what: String,
    },
    /// A light response's input, which the core's light loop hands it (#485): `n`, `l`,
    /// `radiance` and the rest.
    Port,
    Array {
        source: String,
        as_: String,
        count: u32,
    },
    Layers(Vec<String>),
}

#[derive(Clone, Debug, PartialEq)]
pub struct Input {
    pub ty: Ty,
    pub from: From,
    pub range: Option<[f64; 2]>,
    pub default: Option<Value>,
}

impl Input {
    pub(crate) fn in_uniform(&self) -> bool {
        !matches!(self.ty, Ty::Tex(_) | Ty::Tex3(_) | Ty::Storage(..))
            && !matches!(self.from, From::Time | From::Seed)
            && !self.bind_read()
    }

    pub fn bind_read(&self) -> bool {
        match self.from {
            From::Bind(_) | From::Bone { .. } => true,
            From::Attribute { .. } => !matches!(self.ty, Ty::Storage(..)),
            _ => false,
        }
    }

    pub fn bind_range(&self) -> Option<[f64; 2]> {
        match (&self.from, self.range) {
            _ if !self.bind_read() => None,
            (_, Some(r)) => Some(r),
            (From::Bind(of), None) if of == "normal" => Some([-1.0, 1.0]),
            _ => Some([-BIND_EXTENT, BIND_EXTENT]),
        }
    }
}

/// An argument: a step's output (`step` or `step.port`), an input or accumulator by name, or a
/// literal.
#[derive(Clone, Debug, PartialEq)]
pub enum Arg {
    Ref(String, Option<String>),
    Lit(Value),
}

/// How many times a repeat runs: fixed at check.
#[derive(Clone, Debug, PartialEq)]
pub enum Count {
    Const(u32),
    /// An input whose range caps it.
    Input(String),
    /// Anything else, which the check refuses as unbounded.
    Unbounded(String),
}

/// A repeat's body (Step and the closed step list: `repeat`): each accumulator starts at its
/// initial value, and the body step named after it gives its value for the next trip.
#[derive(Clone, Debug, PartialEq)]
pub struct Body {
    pub count: Count,
    /// The loop index's name, a `u32` inside the body.
    pub index: String,
    /// Each accumulator's type and initial value, in order.
    pub accumulate: Vec<(String, Ty, Arg)>,
    pub steps: BTreeMap<String, Step>,
    /// Stops after the trip where this is true.
    pub stop_if: Option<Arg>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Step {
    /// `name@major`.
    pub op: String,
    pub args: BTreeMap<String, Arg>,
    pub when: Option<String>,
    /// The op's own literal fields, given among its args: `value` and `type` (const), `to`
    /// (convert and bitcast), `pick` (split), `of` (camera).
    pub fields: Map<String, Value>,
    pub body: Option<Box<Body>>,
    /// An `iterate@1`'s count, ping-pong targets and body pass (#483).
    pub iterate: Option<Box<Iterate>>,
}

/// `iterate {count ≤ 16, body: pass graph, ping_pong: {format, resolution}}` (Step and the closed
/// step list: structural steps): `body` runs `count` times over two targets, each run reading the
/// last run's output as the input `prev` and its run as the u32 `index`.
#[derive(Clone, Debug, PartialEq)]
pub struct Iterate {
    pub count: u64,
    pub index: String,
    pub format: String,
    pub resolution: Size,
    pub steps: BTreeMap<String, Step>,
    pub outputs: BTreeMap<String, Arg>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Class {
    Exact,
    SameMachine,
    LiveOnly,
}

impl Class {
    pub fn name(self) -> &'static str {
        match self {
            Class::Exact => "exact",
            Class::SameMachine => "same_machine",
            Class::LiveOnly => "live_only",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Blend {
    Replace,
    Over,
    Add,
    Multiply,
    Screen,
}

/// What draws while an operator compiles, after it's switched off, and in place of a live-only
/// operator in every canonical render.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Fallback {
    None,
    Look,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Origin {
    Shipped,
    Pack,
    Composed,
}

/// A pass's output size: the view's at its resolution, or (shipped chains only) an input's
/// scaled by a power of two, for mip chains.
#[derive(Clone, Debug, PartialEq)]
pub enum Size {
    Full,
    Half,
    Quarter,
    Of { input: String, scale: f64 },
}

/// The formats a compute texture output may take (Operator output).
pub const TEXTURE_FORMATS: &[&str] = &["r32uint", "r32float", "rgba16float", "rgba8unorm"];

/// A compute operator's texture output: `texture {format, size, mips}` (2D) or `texture3d
/// {format, size}` (#483).
#[derive(Clone, Debug, PartialEq)]
pub struct TexOut {
    pub format: String,
    /// Width, height and depth (1 for 2D).
    pub size: [u32; 3],
    pub dim3: bool,
    pub mips: bool,
    /// Carried state (#1993), as a storage output's: a stepped operator's 2D texture kept from
    /// step to step, with its checkpoint ring.
    pub carry: Option<Carry>,
}

impl TexOut {
    /// Bytes a texel takes.
    pub fn texel_bytes(&self) -> u64 {
        match self.format.as_str() {
            "rgba16float" => 8,
            _ => 4,
        }
    }

    /// Bytes it takes in the class's operator storage: its texels, and a third more with mips.
    pub fn bytes(&self) -> u64 {
        let base = self.texel_bytes() * self.size.iter().map(|&n| u64::from(n)).product::<u64>();
        if self.mips {
            base + base / 3
        } else {
            base
        }
    }

    /// The value one of its texels holds.
    pub fn value(&self) -> Ty {
        match self.format.as_str() {
            "r32uint" => Ty::U32,
            "r32float" => Ty::F32,
            _ => Ty::V(Sc::F32, 4),
        }
    }
}

/// A compute operator's output: storage of `count` scalars.
#[derive(Clone, Debug, PartialEq)]
pub struct StorageOut {
    pub sc: Sc,
    pub count: u32,
    /// The multi-dispatch step whose result it takes (`from: step[.port]`, #483).
    pub from: Option<Arg>,
    /// The word every row holds when the frame starts (#484); 0 unless it says.
    pub clear: u32,
    /// Carried state (#252): kept from step to step, with a checkpoint every `every` steps in a
    /// ring of at most `budget` bytes.
    pub carry: Option<Carry>,
}

/// A stepped operator's carried storage output and its checkpoint ring (#252; canvas primitives:
/// Carried state; Checkpoint ring).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Carry {
    pub every: u32,
    pub budget: u64,
}

/// A stepped operator's stability bound (#1993): what moves at `speed` m/s over cells of `cell`
/// m crosses speed × (1 ÷ rate) ÷ cell of a cell a step, which the check holds to `max`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Bound {
    pub speed: f64,
    pub cell: f64,
    pub max: f64,
}

impl Bound {
    /// The share of a cell crossed in one step at `rate` steps a second.
    pub fn ratio(&self, rate: u32) -> f64 {
        self.speed / f64::from(rate) / self.cell
    }
}

/// A compute operator's `instances` output (#484; Operator output): the instancer it draws, and
/// the compact step whose kept rows are what draws.
#[derive(Clone, Debug, PartialEq)]
pub struct InstancesOut {
    pub instancer: String,
    pub columns: Vec<String>,
    pub count: Option<String>,
}

/// The input an indirect dispatch's count arrives through (#484): it binds as any storage input,
/// and it orders the operator after the one that wrote the count.
pub const DISPATCH_COUNT: &str = "dispatch_count";

#[derive(Clone, Debug, PartialEq)]
pub struct Operator {
    pub id: String,
    pub kind: Kind,
    pub about: String,
    pub inputs: BTreeMap<String, Input>,
    pub steps: BTreeMap<String, Step>,
    /// A pass's or material's outputs, by name, each a step's value.
    pub outputs: BTreeMap<String, Arg>,
    /// A compute operator's storage outputs.
    pub storage: BTreeMap<String, StorageOut>,
    /// A compute operator's texture outputs (#483).
    pub textures: BTreeMap<String, TexOut>,
    /// A compute operator's instances outputs (#484).
    pub instances: BTreeMap<String, InstancesOut>,
    pub blend: Blend,
    pub blended: BTreeSet<String>,
    pub declared: Option<Class>,
    pub fallback: Fallback,
    /// ns per pixel (material, pass) or per element (compute).
    pub cost: Option<f64>,
    pub size: Size,
    /// A compute operator's elements per dispatch: an indirect dispatch's `max`, which the check
    /// costs it at.
    pub elements: u32,
    /// Whether a count written earlier in the frame runs it (`elements: {from, max}`, #484), read
    /// through the input [`DISPATCH_COUNT`].
    pub counted: bool,
    /// A compute operator stepped once per fixed step, `rate` steps a second, not once a frame
    /// (#252).
    pub stepped: Option<u32>,
    /// A stepped operator's stability bound (#1993).
    pub bound: Option<Bound>,
    pub workgroup: u32,
    /// A WGSL-subset source's asset ID, in place of steps.
    pub source: Option<String>,
    pub uses: Vec<String>,
    pub origin: Origin,
    /// A pass's chain (`effects` or `finish`) and order key.
    pub chain: String,
    pub order: String,
    /// A material's light responses (#485), by output (`light`, `ambient`): each a material
    /// operator of its own over its ports and the operator's value inputs. A default named, or
    /// none, leaves the core's own shading.
    pub responses: BTreeMap<String, Operator>,
    pub offset_max: Option<f64>,
    pub depth_max: Option<f64>,
    pub bind_space: bool,
}

/// The fields an operator may carry; anything else is refused, and a field that carries code is
/// refused as shader text.
const FIELDS: &[&str] = &[
    "id",
    "kind",
    "about",
    "inputs",
    "steps",
    "source",
    "outputs",
    "determinism",
    "cost",
    "resolution",
    "fallback",
    "uses",
    "origin",
    "chain",
    "order",
    "applies_to",
    "elements",
    "workgroup",
    "after",
    "stepped",
    // Whether a pixel-wise pass may fuse with its neighbours (#432: pass fusion).
    "fuse",
    // A material's light responses (#485).
    "light",
    "ambient",
    "offset_max",
    "depth_max",
    "vertex_space",
];
/// Fields that hold a program's text in other engines' formats.
const CODE_FIELDS: &[&str] = &[
    "wgsl", "glsl", "hlsl", "msl", "shader", "code", "spirv", "program", "fragment", "vertex",
];
/// An op's own literal fields, which its args may hold beside its ports.
pub const LITERAL_FIELDS: &[&str] = &[
    "value",
    "type",
    "to",
    "pick",
    "of",
    "name",
    "space",
    "period",
    "octaves",
    "lacunarity",
    "gain",
    // scan's operator (#483).
    "op",
    // blend's and adjust's mode (#430, #431).
    "mode",
    // spline's points, homography's literal quad, cells' jitter and metric (#431).
    "points",
    "quad",
    "jitter",
    "metric",
    "feature",
    "stops",
    "axis",
    "profile",
    "phase",
    "scale",
    groups::SOCKET,
];

pub(crate) fn pick_lane(c: char) -> Option<usize> {
    "xyzw".find(c).or_else(|| "rgba".find(c))
}

pub(crate) fn pick_xyzw(pick: &str) -> String {
    pick.chars()
        .map(|c| pick_lane(c).map_or(c, |i| char::from(b"xyzw"[i])))
        .collect()
}

/// The texture input a `backdrop@1` step reads (#431): the copy of the opaque scene that
/// transmission samples, the core's target `backdrop`.
pub const VERTEX_OFFSET: &str = "vertex_offset";
pub const VERTEX_NORMAL: &str = "vertex_normal";
pub const DEPTH_OFFSET: &str = "depth_offset";
pub const BIND_READS: [&str; 2] = ["position", "normal"];
pub const BONE_READS: [&str; 2] = ["rest_relative", "palette"];
pub const BIND_EXTENT: f64 = 1.0e6;

fn refs(s: &Step, out: &mut Vec<String>) {
    let mut args: Vec<&Arg> = s.args.values().collect();
    out.extend(s.when.clone());
    if let Some(b) = &s.body {
        args.extend(b.accumulate.iter().map(|(_, _, a)| a));
        args.extend(b.stop_if.iter());
        for inner in b.steps.values() {
            args.extend(inner.args.values());
            out.extend(inner.when.clone());
        }
    }
    for a in args {
        if let Arg::Ref(name, _) = a {
            out.push(name.clone());
        }
    }
}

pub fn reached(op: &Operator, from: &Arg) -> BTreeSet<String> {
    let mut todo = Vec::new();
    if let Arg::Ref(name, _) = from {
        todo.push(name.clone());
    }
    let mut seen = BTreeSet::new();
    while let Some(name) = todo.pop() {
        if let Some(s) = op.steps.get(&name) {
            if seen.insert(name) {
                refs(s, &mut todo);
            }
        }
    }
    seen
}

pub const BACKDROP_INPUT: &str = "backdrop__";

/// The slots a `spline@1`'s table takes in the input buffer: 16 of coefficients, 4 of x.
pub const SPLINE_SLOTS: u32 = 20;

/// The input a `role@1 {name}` step reads its color from.
pub fn role_input(name: &str) -> String {
    let safe: String = name
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() {
                c.to_ascii_lowercase()
            } else {
                '_'
            }
        })
        .collect();
    format!("role__{safe}")
}

fn ident(s: &str) -> bool {
    !s.is_empty()
        && s.split("__").all(|part| part.len() <= 64)
        && s.chars().next().is_some_and(|c| c.is_ascii_lowercase())
        && s.chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
}

fn arg(v: &Value) -> Arg {
    match v {
        Value::String(s) => match s.split_once('.') {
            Some((step, port)) => Arg::Ref(step.into(), Some(port.into())),
            None => Arg::Ref(s.clone(), None),
        },
        other => Arg::Lit(other.clone()),
    }
}

fn steps(v: &Value, issues: &mut Vec<Issue>) -> BTreeMap<String, Step> {
    let mut out = BTreeMap::new();
    let Some(o) = v.as_object() else {
        issues.push(Issue::at_path(
            "operator_type",
            "steps",
            "steps is an object of step ID → step",
        ));
        return out;
    };
    for (id, s) in o {
        if !ident(id) {
            issues.push(Issue::at_step(
                "operator_type",
                id,
                "a step ID is lowercase letters, digits and _",
            ));
            continue;
        }
        if let Some(step) = step(id, s, issues) {
            out.insert(id.clone(), step);
        }
    }
    out
}

fn step(id: &str, s: &Value, issues: &mut Vec<Issue>) -> Option<Step> {
    let Some(o) = s.as_object() else {
        issues.push(Issue::at_step("operator_type", id, "a step is an object"));
        return None;
    };
    let Some(op) = o.get("op").and_then(Value::as_str) else {
        issues.push(Issue::at_step(
            "operator_unknown_op",
            id,
            "a step names its op as name@major",
        ));
        return None;
    };
    if let Some(k) = o.keys().find(|k| CODE_FIELDS.contains(&k.as_str())) {
        issues.push(Issue::at_step(
            "operator_source",
            id,
            format!(
                "a step carries no shader text ({k}): every step is an op from the closed list"
            ),
        ));
        return None;
    }
    let empty = Map::new();
    let given = match o.get("args") {
        None => &empty,
        Some(Value::Object(a)) => a,
        Some(_) => {
            issues.push(Issue::at_step("operator_type", id, "args is an object"));
            &empty
        }
    };
    let repeat = op.starts_with("repeat@");
    let iterating = op == "iterate@1";
    let role = (op == "role@1")
        .then(|| given.get("name").and_then(Value::as_str))
        .flatten();
    let mut args = BTreeMap::new();
    let mut fields = Map::new();
    for (port, v) in given {
        // A quad that names a value (an array of four corners) is an argument.
        if LITERAL_FIELDS.contains(&port.as_str()) && !(port == "quad" && v.is_string()) {
            fields.insert(port.clone(), v.clone());
        } else if !(repeat
            && ["count", "accumulate", "body", "stop_if", "index"].contains(&port.as_str()))
            && !(iterating && ["count", "body", "index", "ping_pong"].contains(&port.as_str()))
        {
            args.insert(port.clone(), arg(v));
        }
    }
    let body = repeat.then(|| Box::new(body(given, issues)));
    let iterate = iterating.then(|| Box::new(iterate(id, given, issues)));
    if let Some(name) = role {
        args.insert("x".into(), Arg::Ref(role_input(name), None));
    }
    Some(Step {
        op: op.into(),
        args,
        when: o.get("when").and_then(Value::as_str).map(String::from),
        fields,
        body,
        iterate,
    })
}

fn resolution_of(v: Option<&Value>, path: &str, issues: &mut Vec<Issue>) -> Size {
    match v.and_then(Value::as_str) {
        None | Some("half") => Size::Half,
        Some("full") => Size::Full,
        Some("quarter") => Size::Quarter,
        Some(_) => {
            issues.push(Issue::at_path(
                "operator_type",
                path,
                "resolution is full, half or quarter",
            ));
            Size::Half
        }
    }
}

fn iterate(id: &str, a: &Map<String, Value>, issues: &mut Vec<Issue>) -> Iterate {
    let pp = a.get("ping_pong");
    let body = a.get("body");
    let mut outputs = BTreeMap::new();
    if let Some(o) = body
        .and_then(|b| b.get("outputs"))
        .and_then(Value::as_object)
    {
        for (name, v) in o {
            outputs.insert(name.clone(), arg(v));
        }
    }
    let count = match a.get("count").and_then(Value::as_u64) {
        Some(c) => c,
        None => {
            issues.push(Issue::at_step(
                "operator_unbounded",
                id,
                "an iterate's count is a literal, fixed at check",
            ));
            0
        }
    };
    Iterate {
        count,
        index: a
            .get("index")
            .and_then(Value::as_str)
            .unwrap_or("index")
            .to_string(),
        format: pp
            .and_then(|p| p.get("format"))
            .and_then(Value::as_str)
            .unwrap_or("rgba16float")
            .to_string(),
        resolution: resolution_of(pp.and_then(|p| p.get("resolution")), "steps", issues),
        steps: steps(
            body.and_then(|b| b.get("steps")).unwrap_or(&Value::Null),
            issues,
        ),
        outputs,
    }
}

fn body(a: &Map<String, Value>, issues: &mut Vec<Issue>) -> Body {
    let count = match a.get("count") {
        Some(Value::Number(n)) => match n.as_u64() {
            Some(c) => Count::Const(c.min(u64::from(u32::MAX)) as u32),
            None => Count::Unbounded(format!("{n}")),
        },
        Some(Value::String(s)) => Count::Input(s.clone()),
        Some(other) => Count::Unbounded(other.to_string()),
        None => Count::Unbounded("no count".into()),
    };
    let mut accumulate = Vec::new();
    if let Some(acc) = a.get("accumulate").and_then(Value::as_object) {
        for (name, init) in acc {
            // An initial value is a literal, an f32 or a vector of f32 unless it says its type.
            let (ty, init) = match init {
                Value::Object(o) => (
                    o.get("type").and_then(Value::as_str).and_then(Ty::parse),
                    o.get("init").cloned().unwrap_or(Value::Null),
                ),
                Value::Number(_) => (Some(Ty::F32), init.clone()),
                Value::Bool(_) => (Some(Ty::BOOL), init.clone()),
                Value::Array(l) if (2..=4).contains(&l.len()) => {
                    (Some(Ty::V(Sc::F32, l.len() as u8)), init.clone())
                }
                Value::String(_) => (None, init.clone()),
                _ => (None, Value::Null),
            };
            match ty {
                Some(ty) => accumulate.push((name.clone(), ty, arg(&init))),
                None => issues.push(Issue::new(
                    "operator_type",
                    format!("accumulator {name} starts at a literal, or {{type, init}}"),
                )),
            }
        }
    }
    Body {
        count,
        index: a
            .get("index")
            .and_then(Value::as_str)
            .unwrap_or("i")
            .to_string(),
        accumulate,
        steps: steps(a.get("body").unwrap_or(&Value::Null), issues),
        stop_if: a.get("stop_if").map(arg),
    }
}

fn input(name: &str, v: &Value, issues: &mut Vec<Issue>) -> Option<Input> {
    let path = format!("inputs/{name}");
    let ty = v.get("type").and_then(Value::as_str).and_then(Ty::parse);
    let bad =
        |issues: &mut Vec<Issue>, m: &str| issues.push(Issue::at_path("operator_type", &path, m));
    let from = match v.get("from") {
        Some(Value::String(s)) if s == "t" || s == "time" => From::Time,
        Some(Value::String(s)) if s == "seed" => From::Seed,
        Some(Value::Object(f)) => {
            if let Some(p) = f.get("param").and_then(Value::as_str) {
                From::Param(p.into())
            } else if let Some(side) = f.get("transition").and_then(Value::as_str) {
                // #466: an operator transition's two finished sides and its progress.
                match side {
                    "progress" => From::Param(side.into()),
                    "outgoing" | "incoming" => From::Target {
                        op: crate::transition::SIDES.into(),
                        output: side.into(),
                    },
                    _ => {
                        bad(
                            issues,
                            "a transition input is outgoing, incoming or progress",
                        );
                        return None;
                    }
                }
            } else if let Some(p) = f.get("channel").and_then(Value::as_str) {
                From::Channel(p.into())
            } else if let Some(a) = f.get("array") {
                arrays::array_from(a)
            } else if let Some(layers) = f.get("texture").and_then(|t| t["layers"].as_array()) {
                arrays::layers_from(layers)
                    .map_err(|m| bad(issues, m))
                    .ok()?
            } else if let Some(sha) = f.get("texture").and_then(Value::as_str) {
                if sha.len() != 64 || !sha.bytes().all(|b| b.is_ascii_hexdigit()) {
                    bad(
                        issues,
                        "a texture input names a target {op, output} or an image's SHA-256",
                    );
                    return None;
                }
                From::Asset(sha.to_ascii_lowercase())
            } else if let Some(t) = f.get("texture") {
                let target = t.get("target").unwrap_or(t);
                match (
                    target.get("op"),
                    target.get("output").and_then(Value::as_str),
                    target.get("collection").and_then(Value::as_str),
                ) {
                    // #1993: a carried texture as the previous step left it.
                    (Some(Value::String(op)), Some(output), None) if t.get("step").is_some() => {
                        if t["step"] != "previous" {
                            bad(issues, "a texture input's step is previous");
                            return None;
                        }
                        From::Previous {
                            op: op.clone(),
                            output: output.into(),
                        }
                    }
                    // #149: a collection's own target, which the frame draws before its passes.
                    (_, Some(output), Some(collection)) => From::Target {
                        op: format!("{COLLECTION}{collection}"),
                        output: output.into(),
                    },
                    (Some(op), Some(output), _) => From::Target {
                        op: op.as_str().unwrap_or("core").into(),
                        output: output.into(),
                    },
                    _ => {
                        bad(issues, "a texture input names a target {op, output}");
                        return None;
                    }
                }
            } else if let Some(t) = f.get("texture3d") {
                From::Texture3d {
                    op: t.get("op").and_then(Value::as_str).unwrap_or("").into(),
                    output: t.get("output").and_then(Value::as_str).unwrap_or("").into(),
                    previous: t
                        .get("frame")
                        .and_then(Value::as_str)
                        .is_some_and(|f| f != "current"),
                }
            } else if let Some(s) = f.get("storage") {
                From::Storage {
                    op: s.get("op").and_then(Value::as_str).unwrap_or("").into(),
                    output: s.get("output").and_then(Value::as_str).unwrap_or("").into(),
                    previous: match s.get("step") {
                        None => false,
                        Some(Value::String(p)) if p == "previous" => true,
                        Some(_) => {
                            bad(issues, "a storage input's step is previous");
                            return None;
                        }
                    },
                }
            } else if let Some(p) = f.get("phase") {
                From::Phase(p.get("period").and_then(Value::as_u64).unwrap_or(0))
            } else if let Some(r) = f.get("role").and_then(Value::as_str) {
                From::Role(r.into())
            } else if let Some(c) = f.get("column") {
                From::Column {
                    item: c.get("item").and_then(Value::as_str).unwrap_or("").into(),
                    name: c.get("name").and_then(Value::as_str).unwrap_or("").into(),
                }
            } else if let Some(b) = f.get("bind").and_then(Value::as_str) {
                if !BIND_READS.contains(&b) {
                    bad(issues, "a bind input reads position or normal");
                    return None;
                }
                From::Bind(b.into())
            } else if let Some(b) = f.get("bone") {
                let field = |k: &str| b.get(k).and_then(Value::as_str).unwrap_or("").to_string();
                let (of, what) = (field("of"), field("what"));
                if !of.contains('#') || !BONE_READS.contains(&what.as_str()) {
                    bad(
                        issues,
                        "a bone input is {of: <item>#<bone>, what: rest_relative | palette}",
                    );
                    return None;
                }
                From::Bone { of, what }
            } else if let Some(a) = f.get("attribute") {
                From::Attribute {
                    name: a.get("name").and_then(Value::as_str).unwrap_or("").into(),
                    domain: a.get("domain").and_then(Value::as_str).unwrap_or("").into(),
                    lanes: match ty {
                        Some(Ty::V(_, n)) => n,
                        _ => 1,
                    },
                }
            } else if f.get("time").and_then(Value::as_str) == Some("step") {
                From::Step
            } else if f.contains_key("time") || f.contains_key("t") {
                From::Time
            } else if f.contains_key("seed") {
                From::Seed
            } else {
                bad(issues, "an input's from is not one of the closed list");
                return None;
            }
        }
        _ => {
            bad(issues, "an input names where it comes from");
            return None;
        }
    };
    let ty = match (&from, ty, v.get("type").and_then(Value::as_str)) {
        (From::Array { as_, count, .. }, declared, _) => arrays::array_ty(as_, *count, declared)
            .map_err(|m| bad(issues, m))
            .ok()?,
        (From::Layers(_), None | Some(Ty::Tex(Tex::Float)), _) => Ty::Tex(Tex::Float),
        (From::Storage { .. } | From::Column { .. } | From::Attribute { .. }, _, Some(t)) => {
            match Ty::parse(t) {
                Some(Ty::V(sc, n)) if n == 1 || matches!(from, From::Attribute { .. }) => {
                    Ty::Storage(
                        sc,
                        v.get("count").and_then(Value::as_u64).unwrap_or(0) as u32,
                    )
                }
                _ => {
                    bad(issues, "a storage input holds scalars");
                    return None;
                }
            }
        }
        (From::Bind(_), None | Some(Ty::V(Sc::F32, 3)), _) => Ty::V(Sc::F32, 3),
        (From::Bone { .. }, None | Some(Ty::Mat(4)), _) => Ty::Mat(4),
        (From::Bind(_) | From::Bone { .. }, Some(_), _) => {
            bad(issues, "a bind input is a vec3 and a bone input a mat4x4");
            return None;
        }
        (_, Some(t), _) => t,
        (From::Time | From::Phase(_), None, _) => Ty::F32,
        (From::Seed | From::Step, None, _) => Ty::U32,
        (From::Role(_), None, _) => Ty::V(Sc::F32, 3),
        _ => {
            bad(issues, "an input declares its type");
            return None;
        }
    };
    let range = v
        .get("range")
        .and_then(Value::as_array)
        .and_then(|r| Some([r.first()?.as_f64()?, r.get(1)?.as_f64()?]));
    Some(Input {
        ty,
        from,
        range,
        default: v.get("default").cloned(),
    })
}

mod arrays;
mod blend;
pub mod groups;
mod issue;
pub use blend::{blend_in, frame_color};
pub use issue::Issue;
mod read;
pub use read::*;
mod spline;
pub use spline::{spline_input, spline_slots};
mod uses;
pub use uses::called_from;
use uses::{function_kind_misses, kind_word, past_written};

/// A pack's step functions by name (`<pack>.<fn>@major`), each `{about, ports: {in: {name →
/// type}, out: {name → type}}, steps}` (Shipped operators and composed graphs: pack graphs and
/// step functions).
pub type Functions = BTreeMap<String, Value>;

/// How deep step functions may call each other.
const USE_DEPTH: usize = 4;

/// A WGSL type of scene3d's response ports as a step type.
fn port_ty(t: &str) -> Ty {
    match t {
        "vec3<f32>" => Ty::V(Sc::F32, 3),
        "u32" => Ty::U32,
        _ => Ty::F32,
    }
}

/// The values a port spans, for the values stage: unit vectors, light (linear, ≥ 0), and the
/// part's own fields in [0, 1].
fn port_range(name: &str) -> Option<[f64; 2]> {
    match name {
        "n" | "v" | "l" => Some([-1.0, 1.0]),
        "radiance" | "irradiance" | "env" => Some([0.0, 1e6]),
        "light_hash" => None,
        _ => Some([0.0, 1.0]),
    }
}

/// A material's light responses (#485; Operator output: light response): each of `light` and
/// `ambient` absent, its default's name (the core's own shading), or a graph `{steps, outputs:
/// {radiance: <step>}}` read as a material operator of its own whose inputs are its ports, then
/// the operator's value inputs; its one output takes the response's name.
fn read_responses(
    o: &Map<String, Value>,
    kind: Kind,
    inputs: &BTreeMap<String, Input>,
    id: &str,
    issues: &mut Vec<Issue>,
) -> BTreeMap<String, Operator> {
    let mut out = BTreeMap::new();
    for (name, ports, default) in deep_canvas_scene3d::gpu::RESPONSES {
        let Some(v) = o.get(*name) else {
            continue;
        };
        if kind != Kind::Material {
            issues.push(Issue::at_path(
                "operator_type",
                name,
                "only a material operator answers the light loop",
            ));
            continue;
        }
        if v.as_str() == Some(*default) {
            continue;
        }
        let graph = v.as_object().filter(|g| {
            g.keys().all(|k| k == "steps" || k == "outputs")
                && g.get("outputs")
                    .and_then(Value::as_object)
                    .is_some_and(|r| r.len() == 1 && r["radiance"].is_string())
        });
        let Some(graph) = graph else {
            issues.push(Issue::at_path(
                "operator_type",
                name,
                format!("{name} is {default} or a graph {{steps, outputs: {{radiance: <step>}}}}"),
            ));
            continue;
        };
        let mut outputs = Map::new();
        outputs.insert((*name).into(), graph["outputs"]["radiance"].clone());
        let mut sub = json!({
            "id": format!("{id}.{name}"),
            "kind": "material",
            "steps": graph.get("steps").cloned().unwrap_or_else(|| json!({})),
            "outputs": outputs,
        });
        for k in ["about", "origin", "cost"] {
            if let Some(x) = o.get(k) {
                sub[k] = x.clone();
            }
        }
        let mut r = match read(&sub) {
            Ok(r) => r,
            Err(e) => {
                issues.extend(e.into_iter().map(|mut i| {
                    i.path = Some(format!("{name}/{}", i.path.take().unwrap_or_default()));
                    i
                }));
                continue;
            }
        };
        let own = deep_canvas_scene3d::gpu::response_in(ports);
        for (port, t) in &own {
            r.inputs.insert(
                (*port).into(),
                Input {
                    ty: port_ty(t),
                    from: From::Port,
                    range: port_range(port),
                    default: None,
                },
            );
        }
        // The operator's value inputs, read from its uniform as its own steps read them.
        for (n, i) in inputs {
            if own.iter().any(|(p, _)| p == n) {
                issues.push(Issue::at_path(
                    "operator_type",
                    &format!("inputs/{n}"),
                    format!("{n} is an input of the light loop's {name}"),
                ));
            } else if !matches!(
                i.ty,
                Ty::Tex(_) | Ty::Tex3(_) | Ty::Storage(..) | Ty::Arr(..)
            ) {
                r.inputs.entry(n.clone()).or_insert_with(|| i.clone());
            }
        }
        out.insert((*name).to_string(), r);
    }
    out
}

/// The step functions canvas modules ship (#486: scene3d's `core.bump@1`), which any operator
/// calls by name as it calls a pack's.
#[derive(Default)]
struct Shipped(std::cell::OnceCell<Functions>);

impl Shipped {
    fn get(&self, name: &str) -> Option<&Value> {
        self.0
            .get_or_init(|| deep_canvas_scene3d::gpu::functions().into_iter().collect())
            .get(name)
    }
}

/// The step function `name`: a pack's, else a shipped one.
fn function<'a>(functions: &'a Functions, shipped: &'a Shipped, name: &str) -> Option<&'a Value> {
    functions.get(name).or_else(|| shipped.get(name))
}

/// Whether `steps`, or a repeat's body among them, calls a shipped step function.
fn calls_shipped(steps: &Value, shipped: &Shipped) -> bool {
    steps.as_object().into_iter().flatten().any(|(_, s)| {
        let called = || s["args"]["name"].as_str().and_then(|n| shipped.get(n));
        (s["op"] == "use@1" && called().is_some()) || calls_shipped(&s["args"]["body"], shipped)
    })
}

/// Whether a step function's body takes implicit derivatives, its own or through a function it
/// calls: `ddx`, `ddy`, `fwidth`, `triplanar` or a `sample` with no `lod`.
fn holds_derivative(f: &Value, functions: &Functions, shipped: &Shipped, depth: usize) -> bool {
    fn any(
        steps: &Map<String, Value>,
        functions: &Functions,
        shipped: &Shipped,
        depth: usize,
    ) -> bool {
        steps.values().any(|s| {
            let op = s["op"].as_str().unwrap_or("");
            matches!(op, "ddx@1" | "ddy@1" | "fwidth@1" | "triplanar@1")
                || (op == "sample@1" && s["args"].get("lod").is_none())
                || (op == "use@1"
                    && depth < USE_DEPTH
                    && s["args"]["name"]
                        .as_str()
                        .and_then(|n| function(functions, shipped, n))
                        .is_some_and(|g| holds_derivative(g, functions, shipped, depth + 1)))
                || s["args"]["body"]
                    .as_object()
                    .is_some_and(|b| any(b, functions, shipped, depth))
        })
    }
    f["steps"]
        .as_object()
        .is_some_and(|s| any(s, functions, shipped, depth))
}

/// Each `use@1` step inlined (#431): a call `{op: "use@1", args: {name, <in port>: arg}}` becomes
/// its function's body, each body step named `<call>__<step>`, its in ports reading the call's
/// arguments, and every `<call>.<out port>` reading the body step of that name. A call counts as
/// the derivatives its body holds, so where pixels may diverge (inside a repeat with a `stop_if`,
/// or under a `when`) the call itself is refused with `operator_kind_rule {step, reason:
/// derivative_in_divergent_flow}` while `rule` holds. A name no function has is refused.
pub fn inline_functions(
    op: &Value,
    functions: &Functions,
    rule: bool,
) -> Result<Value, Vec<Issue>> {
    inline_with(op, functions, &Shipped::default(), rule)
}

fn inline_with(
    op: &Value,
    functions: &Functions,
    shipped: &Shipped,
    rule: bool,
) -> Result<Value, Vec<Issue>> {
    let kind = match op["kind"].as_str() {
        Some("material") => 1,
        Some("pass") => 2,
        Some("compute") => 4,
        _ => 7,
    };
    #[allow(clippy::too_many_arguments)]
    fn expand(
        steps: &mut Map<String, Value>,
        functions: &Functions,
        shipped: &Shipped,
        rule: bool,
        divergent: bool,
        chain: &[String],
        kind: u8,
        renames: &mut Vec<(String, String)>,
        issues: &mut Vec<Issue>,
    ) {
        let depth = chain.len();
        let coded = |names: &[String], group: &'static str, plain: &'static str| {
            let mut called = names.iter().filter_map(|n| function(functions, shipped, n));
            if called.any(groups::is_group) {
                group
            } else {
                plain
            }
        };
        let ids: Vec<String> = steps.keys().cloned().collect();
        for id in ids {
            let step = steps[&id].clone();
            match step["op"].as_str() {
                Some(r) if r.starts_with("repeat@") => {
                    let stop = step["args"].get("stop_if").is_some();
                    if let Some(body) = steps
                        .get_mut(&id)
                        .and_then(|s| s["args"]["body"].as_object_mut())
                    {
                        expand(
                            body,
                            functions,
                            shipped,
                            rule,
                            divergent || stop,
                            chain,
                            kind,
                            renames,
                            issues,
                        );
                    }
                    continue;
                }
                Some("use@1") => {}
                _ => continue,
            }
            let name = step["args"]["name"].as_str().unwrap_or("");
            if let Some(at) = chain.iter().position(|c| c == name) {
                let mut cycle: Vec<String> = chain[at..].to_vec();
                cycle.push(name.to_string());
                issues.push(Issue::at_step(
                    coded(&cycle, groups::CYCLE, "operator_cycle"),
                    &id,
                    format!(
                        "{} call each other: {}",
                        chain[at..].join(" and "),
                        cycle.join(" calls ")
                    ),
                ));
                continue;
            }
            let Some(f) = function(functions, shipped, name) else {
                issues.push(Issue::at_step(
                    "operator_unknown_op",
                    &id,
                    format!("use names {name}, which no installed pack's step function is"),
                ));
                continue;
            };
            if let Some(message) = past_written(name, &f["steps"]) {
                let at = Issue::at_step("operator_limit", &id, message);
                issues.push(Issue {
                    function: Some(name.to_string()),
                    ..at
                });
                continue;
            }
            if depth >= USE_DEPTH {
                let nest = [chain, &[name.to_string()]].concat();
                issues.push(Issue::at_step(
                    coded(&nest, groups::DEPTH, "operator_limit"),
                    &id,
                    format!(
                        "{} nest {} deep, past {USE_DEPTH}",
                        nest.join(" calls "),
                        depth + 1
                    ),
                ));
                continue;
            }
            if groups::is_group(f) && kind & 1 == 0 {
                issues.push(Issue::at_step(
                    "operator_kind_rule",
                    &id,
                    format!(
                        "{name} is a material's group, which a {} graph can't call",
                        kind_word(kind)
                    ),
                ));
                continue;
            }
            if let Some((bad, op)) = function_kind_misses(f, functions, shipped, kind, 0) {
                issues.push(Issue {
                    op: Some(op.clone()),
                    ..Issue::at_step(
                        "operator_kind_rule",
                        &id,
                        format!(
                            "{name} runs {op} (step {bad}), which a {} graph can't run",
                            kind_word(kind)
                        ),
                    )
                });
                continue;
            }
            if rule
                && (divergent || step.get("when").is_some())
                && holds_derivative(f, functions, shipped, 0)
            {
                issues.push(Issue {
                    reason: Some("derivative_in_divergent_flow"),
                    ..Issue::at_step(
                        "operator_kind_rule",
                        &id,
                        format!("{name}'s body takes implicit derivatives, which need every pixel of a quad to run it together: not under a when or in a repeat with a stop_if"),
                    )
                });
                continue;
            }
            let made = if groups::is_group(f) {
                groups::group(&id, name, f, &step["args"])
            } else {
                Ok(groups::function(&id, f, &step["args"]))
            };
            let groups::Inlined {
                steps: mut inlined,
                renames: outs,
            } = match made {
                Ok(made) => made,
                Err(refused) => {
                    issues.extend(refused);
                    continue;
                }
            };
            steps.remove(&id);
            renames.extend(outs);
            let deeper: Vec<String> = [chain, &[name.to_string()]].concat();
            expand(
                &mut inlined,
                functions,
                shipped,
                rule,
                divergent,
                &deeper,
                kind,
                renames,
                issues,
            );
            steps.extend(inlined);
        }
    }
    fn rewrite(v: &mut Value, renames: &[(String, String)]) {
        match v {
            Value::String(s) => {
                if let Some((_, to)) = renames.iter().find(|(from, _)| from == s) {
                    *s = to.clone();
                }
            }
            Value::Array(a) => a.iter_mut().for_each(|x| rewrite(x, renames)),
            Value::Object(o) => o.values_mut().for_each(|x| rewrite(x, renames)),
            _ => {}
        }
    }
    if let Some(message) = past_written(op["id"].as_str().unwrap_or("the operator"), &op["steps"]) {
        return Err(vec![Issue::at_path("operator_limit", "steps", message)]);
    }
    let mut op = op.clone();
    let mut renames = Vec::new();
    let mut issues = Vec::new();
    if let Some(steps) = op.get_mut("steps").and_then(Value::as_object_mut) {
        expand(
            steps,
            functions,
            shipped,
            rule,
            false,
            &[],
            kind,
            &mut renames,
            &mut issues,
        );
    }
    if !issues.is_empty() {
        return Err(issues);
    }
    if !renames.is_empty() {
        for k in ["steps", "outputs"] {
            if let Some(v) = op.get_mut(k) {
                rewrite(v, &renames);
            }
        }
    }
    Ok(op)
}
