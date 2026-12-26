//! #522's fields of the world document: the inputs it declares (canvas primitives: Input track
//! entries), and the checkpoint ring's `every` and `budget` (Checkpoint ring).

use std::collections::BTreeMap;

use deep_canvas::expr::Expr;
use serde_json::{json, Map, Value};

use super::{data, join, Body, BodyKind, Force, Reader, Refusal};

/// The input kinds this backend interface runs, each with its fields and their defaults; #191
/// runs `deactivate`, which the behavior kit's sensor fixture needs; #182 a character body's
/// `move {velocity}`, `jump {height}`, `launch {vertical}`, `place {pose}` and `crouch {on}`;
/// #251 a vehicle body's, `place` too; #2371 `set`, `activate` and `blast`, and a poke's
/// `address`, `radius` and `falloff`; #5987 `thrust`.
const KINDS: [(&str, &[(&str, Field)]); 24] = [
    (
        "grab",
        &[
            ("point", Field::Vec3([0.0; 3])),
            ("plane", Field::Plane),
            ("pick_radius", Field::Num(0.0, 0.0)),
            ("hz", Field::Num(2.0, f64::MIN_POSITIVE)),
            ("damping_ratio", Field::Num(0.6, 0.0)),
            ("max_accel", Field::Num(140.0, f64::MIN_POSITIVE)),
        ],
    ),
    (
        "launch",
        &[
            ("linear", Field::Vec3([0.0; 3])),
            ("angular", Field::Vec3([0.0; 3])),
            ("from", Field::From),
            ("vertical", Field::Num(0.0, f64::MIN)),
        ],
    ),
    (
        "move",
        &[
            ("to", Field::Vec3([0.0; 3])),
            ("velocity", Field::Fired([0.0; 3])),
            ("ray", Field::Ray),
        ],
    ),
    ("jump", &[("height", Field::Num(1.0, 0.0))]),
    ("place", &[("pose", Field::Pose)]),
    ("crouch", &[("on", Field::Bool(true))]),
    (
        "poke",
        &[
            ("point", Field::Vec3([0.0; 3])),
            ("address", Field::Address),
            ("impulse", Field::Vec3([0.0; 3])),
            ("push", Field::Vec3([0.0; 3])),
            ("radius", Field::Num(0.0, 0.0)),
            ("falloff", Field::Num(0.0, 0.0)),
        ],
    ),
    ("release", &[("keeps_velocity", Field::Bool(true))]),
    (
        "set",
        &[("path", Field::Path), ("value", Field::Num(1.0, f64::MIN))],
    ),
    ("activate", &[]),
    ("deactivate", &[]),
    (
        "blast",
        &[
            ("at", Field::Vec3([0.0; 3])),
            ("radius", Field::Num(0.0, 0.0)),
            ("falloff", Field::Num(0.0, 0.0)),
            ("impulse_per_length", Field::Num(0.0, f64::MIN)),
        ],
    ),
    (
        "drive",
        &[
            ("force", Field::Num(0.0, f64::MIN)),
            ("stall", Field::Line),
            ("free_speed", Field::Line),
        ],
    ),
    ("steer", &[("angle", Field::Num(0.0, f64::MIN))]),
    ("brake", &[("force", Field::Num(0.0, 0.0))]),
    ("handbrake", &[("force", Field::Num(0.0, 0.0))]),
    ("throttle", &[("share", Field::Num(0.0, 0.0))]),
    ("shift", &[("to", Field::Num(0.0, -1.0))]),
    (
        "thrust",
        &[
            ("force", Field::Fired([0.0; 3])),
            ("at", Field::Vec3([0.0; 3])),
            ("torque", Field::Fired([0.0; 3])),
        ],
    ),
    ("lift", &[("accel", Field::Num(0.0, 0.0))]),
    ("start", &[]),
    ("board", &[("body", Field::Body)]),
    ("leave", &[]),
    ("repair", &[]),
];

pub const CHARACTER_INPUTS: [&str; 2] = ["board", "leave"];

/// #251: the kinds only a vehicle body takes; a character body takes `place` too (#182).
pub const VEHICLE_INPUTS: [&str; 7] = [
    "drive",
    "steer",
    "brake",
    "place",
    "handbrake",
    "throttle",
    "shift",
];

#[derive(Clone, Copy)]
enum Field {
    /// Its default and its least value.
    Num(f64, f64),
    Vec3([f64; 3]),
    Fired([f64; 3]),
    Bool(bool),
    /// The plane a drag moves on: `view`, `ground` or `{normal: vec3}`, `view` by default.
    Plane,
    /// Where a launch places its body first (#540): a position `[x, y, z]`, a pose `{pos, rot}`,
    /// or `pose`, the pose its `from.pos` and `from.rot` data fields give; none by default.
    From,
    /// #182, #251: where a place puts its body, a pose `{pos, rot}`.
    Pose,
    Path,
    /// #2371: where a poke lands in place of its point, a body's anchor written `ID#anchor`.
    Address,
    Ray,
    Line,
    Body,
}

/// Where a derived input comes from (Input track entries: `on`).
#[derive(Clone, Debug, PartialEq)]
pub enum On {
    /// Each entry of the control, or with `change` each entry whose value differs from the last.
    Control { id: String, change: bool },
    /// Each entry the item `item` of the canvas module `module` fires, which that module puts on
    /// the core's input track as derived entries: `{logic: ID}` a logic item's. The physics module
    /// reads the module by name only and never depends on it.
    Module { module: String, item: String },
}

/// An input the world declares: its kind, the bodies it may target, its fields' defaults with
/// the kind's own under them, and where it's derived from.
#[derive(Clone, Debug, PartialEq)]
pub struct Input {
    pub kind: String,
    pub targets: Vec<String>,
    pub defaults: Map<String, Value>,
    pub on: Option<On>,
    /// #540: each `data` field written as an expression over controls, read at each entry's
    /// flick over the defaults (`super::data`).
    pub exprs: BTreeMap<String, Expr>,
}

/// An entry's fields over `input`'s defaults, or the refusal of a field its kind doesn't take.
pub fn resolved(
    input: &Input,
    data: &Value,
    path: &str,
) -> Result<Map<String, Value>, Box<Refusal>> {
    let mut out = input.defaults.clone();
    let Some(d) = data.as_object() else {
        return if data.is_null() {
            Ok(out)
        } else {
            Err(bad(
                join(path, "data"),
                data,
                "data must be an object".into(),
            ))
        };
    };
    for (k, v) in d {
        out.insert(k.clone(), field(&input.kind, k, v, &join(path, k))?);
    }
    Ok(out)
}

/// #2371: the refusal of a poke's `address` in `data`, at `path`, that names no anchor of a
/// body of the world.
pub fn addressed(
    bodies: &BTreeMap<String, Body>,
    data: &Map<String, Value>,
    path: &str,
) -> Result<(), Box<Refusal>> {
    let launched_from = data
        .get("from")
        .and_then(Value::as_str)
        .filter(|f| *f != "pose");
    for (field, address) in [
        ("address", data.get("address").and_then(Value::as_str)),
        ("from", launched_from),
    ] {
        let Some(address) = address else { continue };
        let held = anchor_of(address).is_some_and(|(body, anchor)| {
            bodies
                .get(body)
                .is_some_and(|b| b.anchors.contains_key(anchor))
        });
        if !held {
            return Err(Box::new(Refusal {
                code: "ref_unresolved",
                path: join(path, field),
                actual: json!(address),
                what: format!("{address} names no anchor of a body of this world"),
            }));
        }
    }
    if let Some(body) = data.get("body").and_then(Value::as_str) {
        if !bodies.contains_key(body) {
            return Err(Box::new(Refusal {
                code: "ref_unresolved",
                path: join(path, "body"),
                actual: json!(body),
                what: format!("{body} names no body of this world"),
            }));
        }
    }
    Ok(())
}

fn anchor_of(address: &str) -> Option<(&str, &str)> {
    address
        .split_once('#')
        .filter(|(body, anchor)| !body.is_empty() && !anchor.is_empty())
}

fn bad(path: String, actual: &Value, what: String) -> Box<Refusal> {
    Box::new(Refusal {
        code: "out_of_range",
        path,
        actual: actual.clone(),
        what,
    })
}

/// `v` as field `key` of `kind`, or its refusal.
/// #194: the number fields of an input kind, in the kind's order: what a logic item that fires an
/// input of this kind writes in its slot, after the count.
pub fn number_fields(input: &Value) -> Vec<String> {
    let kind = input.get("kind").and_then(Value::as_str);
    let kind = kind.unwrap_or_default();
    let moves_as_given = kind == "move"
        && ["velocity", "to", "ray"]
            .iter()
            .any(|f| input.get(f).is_some());
    KINDS
        .iter()
        .find(|(n, _)| *n == kind)
        .map_or(&[][..], |k| k.1)
        .iter()
        .flat_map(|(n, f)| match f {
            Field::Num(..) => vec![n.to_string()],
            Field::Fired(_) if moves_as_given => Vec::new(),
            Field::Fired(_) => (0..3).map(|i| format!("{n}.{i}")).collect(),
            _ => Vec::new(),
        })
        .collect()
}

fn field(kind: &str, key: &str, v: &Value, path: &str) -> Result<Value, Box<Refusal>> {
    let fields = KINDS
        .iter()
        .find(|(n, _)| *n == kind)
        .map_or(&[][..], |k| k.1);
    let Some((_, f)) = fields.iter().find(|(n, _)| *n == key) else {
        let names: Vec<&str> = fields.iter().map(|(n, _)| *n).collect();
        return Err(Box::new(Refusal {
            code: "unknown_field",
            path: path.into(),
            actual: v.clone(),
            what: format!(
                "{path} is not a field of {kind}; its fields are {}",
                names.join(", ")
            ),
        }));
    };
    let ok = match f {
        Field::Num(_, min) => v.as_f64().is_some_and(|x| x >= *min && x.is_finite()),
        Field::Vec3(_) | Field::Fired(_) => three(v),
        Field::Bool(_) => v.is_boolean(),
        Field::Plane => {
            v == "view"
                || v == "ground"
                || v.get("normal")
                    .and_then(Value::as_array)
                    .is_some_and(|a| a.len() == 3)
        }
        Field::From => match v {
            Value::String(s) => s == "pose" || anchor_of(s).is_some(),
            Value::Array(_) => three(v),
            Value::Object(_) => pose(v),
            _ => false,
        },
        Field::Pose => pose(v),
        Field::Path => v == "strength" || v == "deflect",
        Field::Address => v.as_str().and_then(anchor_of).is_some(),
        Field::Ray => v.get("origin").is_some_and(three) && v.get("dir").is_some_and(three),
        Field::Line => v.as_f64().is_some_and(|x| x > 0.0 && x.is_finite()),
        Field::Body => v.as_str().is_some_and(|b| !b.is_empty()),
    };
    if ok {
        Ok(v.clone())
    } else {
        let want = match f {
            Field::Num(_, min) => format!("a number of at least {min}"),
            Field::Vec3(_) | Field::Fired(_) => "three numbers".into(),
            Field::Bool(_) => "true or false".into(),
            Field::Plane => "view, ground or {normal: vec3}".into(),
            Field::From => {
                "a position [x, y, z], a pose {pos, rot}, pose or a body's anchor ID#anchor".into()
            }
            Field::Pose => "a pose {pos, rot}".into(),
            Field::Path => "strength or a wing's deflect, the fields of a force a set sets".into(),
            Field::Address => "a body's anchor, written ID#anchor".into(),
            Field::Ray => "a ray {origin, dir}, three numbers each".into(),
            Field::Line => "a number above 0".into(),
            Field::Body => "a body's ID".into(),
        };
        Err(bad(path.into(), v, format!("{path} must be {want}")))
    }
}

/// Whether `v` is a pose `{pos, rot}`: three numbers and a quaternion or degrees, either absent.
fn pose(v: &Value) -> bool {
    v.as_object().is_some_and(|o| {
        o.keys().all(|k| k == "pos" || k == "rot")
            && o.get("pos").is_none_or(three)
            && o.get("rot").is_none_or(|r| {
                r.as_array().is_some_and(|a| {
                    (3..=4).contains(&a.len()) && a.iter().all(|x| x.as_f64().is_some())
                })
            })
    })
}

/// Whether `v` is three finite numbers.
fn three(v: &Value) -> bool {
    v.as_array()
        .is_some_and(|a| a.len() == 3 && a.iter().all(|x| x.as_f64().is_some_and(f64::is_finite)))
}

/// Whether `kind` takes a data expression for `key`: one of its fields, or a launch's
/// `from.pos` and `from.rot`.
fn takes_expr(kind: &str, key: &str) -> bool {
    let fields = KINDS
        .iter()
        .find(|(n, _)| *n == kind)
        .map_or(&[][..], |k| k.1);
    fields.iter().any(|(n, _)| *n == key)
        || (kind == "launch" && matches!(key, "from.pos" | "from.rot"))
}

/// The kind's own defaults.
fn own(kind: &str) -> Map<String, Value> {
    let fields = KINDS
        .iter()
        .find(|(n, _)| *n == kind)
        .map_or(&[][..], |k| k.1);
    fields
        .iter()
        // A poke's fields have no default: it takes the point or address, the impulse or push
        // and the radius it is written with.
        .filter(|_| kind != "poke")
        .filter(|(_, f)| !matches!(f, Field::Line | Field::Body))
        // #182: a launch's vertical, a jump's height and a place's pose have no default (a jump
        // without a height takes its body's own), nor a move's velocity beside a grab's `to`.
        .filter(|(n, _)| {
            !matches!(
                *n,
                "from" | "vertical" | "height" | "pose" | "velocity" | "ray"
            ) && !(kind == "thrust" && *n == "at")
        })
        .map(|(n, f)| {
            let v = match f {
                Field::Num(d, _) => json!(d),
                Field::Vec3(d) | Field::Fired(d) => json!(d),
                Field::Bool(b) => json!(b),
                Field::Plane => json!("view"),
                Field::Path => json!("strength"),
                Field::From
                | Field::Pose
                | Field::Address
                | Field::Ray
                | Field::Line
                | Field::Body => Value::Null,
            };
            ((*n).to_string(), v)
        })
        .collect()
}

impl Reader {
    /// `checkpoint: {every, budget}`: steps between deep checkpoints, 60 by default, and the
    /// ring's bytes, 16 MiB by default.
    pub(super) fn checkpoint(&mut self, m: &Map<String, Value>) -> (u64, u64) {
        let cp = &self.obj(
            m.get("checkpoint").unwrap_or(&Value::Null),
            "checkpoint",
            &["every", "budget"],
        );
        let every = self.num(cp, "every", "checkpoint", 60.0, 1.0, f64::from(u32::MAX)) as u64;
        let budget = self.num(
            cp,
            "budget",
            "checkpoint",
            16.0 * 1024.0 * 1024.0,
            1.0,
            9e15,
        );
        (every, budget as u64)
    }

    /// #2371: a force's `strength`: a number, 1 by default, or as a string the `set` input that
    /// sets it, whose `value` it then starts at (`set_strengths`).
    pub(super) fn strength(&mut self, f: &Map<String, Value>, p: &str) -> (f64, Option<String>) {
        match f.get("strength").and_then(Value::as_str) {
            Some(input) => (1.0, Some(input.into())),
            None => (self.num(f, "strength", p, 1.0, f64::MIN, f64::MAX), None),
        }
    }

    /// `inputs: {ID → {kind, targets, on, ...defaults}}`, each target a body of the world, or
    /// for a `set` (#2371) a force whose `strength` names the input, which then takes its value.
    pub(super) fn inputs(
        &mut self,
        m: &Map<String, Value>,
        bodies: &BTreeMap<String, Body>,
        forces: &mut BTreeMap<String, Force>,
    ) -> BTreeMap<String, Input> {
        let mut out = BTreeMap::new();
        for (id, v) in self.map(m, "inputs") {
            let p = format!("inputs/{id}");
            let Some(o) = v.as_object() else {
                self.refuse(
                    "out_of_range",
                    p,
                    v,
                    format!("inputs/{id} must be an object"),
                );
                continue;
            };
            let kind = o.get("kind").and_then(Value::as_str).unwrap_or("");
            if !KINDS.iter().any(|(n, _)| *n == kind) {
                let names: Vec<&str> = KINDS.iter().map(|(n, _)| *n).collect();
                let what = format!("{p}/kind must be one of {}", names.join(", "));
                self.refuse(
                    "out_of_range",
                    join(&p, "kind"),
                    o.get("kind").unwrap_or(&Value::Null),
                    what,
                );
                continue;
            }
            let mut defaults = own(kind);
            let mut exprs = BTreeMap::new();
            // The kind's defaults as fields, then `data`'s values over them: a constant here, an
            // expression over controls read at each entry's flick (#540).
            if let Some(d) = o.get("data").filter(|d| !d.is_object()) {
                self.refuse(
                    "out_of_range",
                    join(&p, "data"),
                    d,
                    format!("{p}/data must be an object"),
                );
            }
            let fields = o
                .iter()
                .filter(|(k, _)| !matches!(k.as_str(), "kind" | "targets" | "on" | "data"));
            let given: Vec<(String, Value, String)> = fields
                .map(|(k, x)| (k.clone(), x.clone(), join(&p, k)))
                .chain(
                    o.get("data")
                        .and_then(Value::as_object)
                        .into_iter()
                        .flatten()
                        .map(|(k, x)| (k.clone(), x.clone(), format!("{p}/data/{k}"))),
                )
                .collect();
            for (k, x, path) in given {
                if let (Some(text), true) = (x.as_str(), path.contains("/data/")) {
                    // #552: this copy's player is a view value no world input reads.
                    if text.contains("match.me") {
                        let what = format!("{path} names match.me, this copy's player: a view value no world input reads, so every copy's world stays the same");
                        self.refuse("out_of_range", path, &x, what);
                        continue;
                    }
                    if !takes_expr(kind, &k) {
                        let what = format!("{path} is not a field of {kind}");
                        self.refuse("unknown_field", path, &x, what);
                        continue;
                    }
                    match data::compile(text) {
                        Ok(e) => {
                            exprs.insert(k, e);
                        }
                        Err(why) => {
                            let what = format!(
                                "{path} must be an expression over controls and constants: {why}"
                            );
                            self.refuse("out_of_range", path, &x, what);
                        }
                    }
                    continue;
                }
                match field(kind, &k, &x, &path) {
                    Ok(x) => {
                        defaults.insert(k, x);
                    }
                    Err(r) => self.out.push(*r),
                }
            }
            if let Err(r) = addressed(bodies, &defaults, &p) {
                self.out.push(*r);
            }
            if kind == "poke" && defaults.contains_key("impulse") && defaults.contains_key("push") {
                self.refuse(
                    "out_of_range",
                    p.clone(),
                    v,
                    format!("{p} takes impulse or push, not both"),
                );
            }
            let mut targets = Vec::new();
            for (i, t) in o
                .get("targets")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .enumerate()
            {
                if kind == "set" {
                    let field = defaults.get("path").and_then(Value::as_str);
                    let field = field.unwrap_or_default();
                    let named = |n: &&str| {
                        forces
                            .get(*n)
                            .is_some_and(|f| f.set_from(field) == Some(id))
                    };
                    match t.as_str().filter(named) {
                        Some(n) => targets.push(n.to_string()),
                        None => self.refuse(
                            "ref_unresolved",
                            format!("{p}/targets/{i}"),
                            t,
                            format!("{t} names no force of this world whose {field} is {id}"),
                        ),
                    }
                    continue;
                }
                if kind == "start" {
                    let ragdoll = |n: &&str| bodies.keys().any(|b| b.starts_with(&format!("{n}#")));
                    match t.as_str().filter(ragdoll) {
                        Some(n) => targets.push(n.to_string()),
                        None => self.refuse(
                            "ref_unresolved",
                            format!("{p}/targets/{i}"),
                            t,
                            format!("{t} names no ragdoll of this world"),
                        ),
                    }
                    continue;
                }
                match t.as_str().filter(|n| bodies.contains_key(*n)) {
                    Some(n)
                        if VEHICLE_INPUTS.contains(&kind)
                            && bodies[n].vehicle.is_none()
                            && !(kind == "place" && bodies[n].character.is_some()) =>
                    {
                        let what = match kind {
                            "place" => format!(
                                "place moves a vehicle or character body, and {n} is neither"
                            ),
                            _ => format!("{kind} moves a vehicle body, and {n} isn't one"),
                        };
                        self.refuse("out_of_range", format!("{p}/targets/{i}"), t, what);
                    }
                    Some(n)
                        if CHARACTER_INPUTS.contains(&kind) && bodies[n].character.is_none() =>
                    {
                        let what = format!("{kind} moves a character body, and {n} isn't one");
                        self.refuse("out_of_range", format!("{p}/targets/{i}"), t, what);
                    }
                    Some(n) if kind == "lift" && !bodies[n].flies() => {
                        let what = format!("{id} is a lift, which holds up a character body with fly, and {n} has no fly");
                        self.refuse("out_of_range", format!("{p}/targets/{i}"), t, what);
                    }
                    Some(n)
                        if matches!(kind, "drive" | "throttle" | "shift")
                            && bodies[n]
                                .vehicle
                                .as_ref()
                                .is_some_and(|v| (kind == "drive") == v.engine.is_some()) =>
                    {
                        let what = match kind {
                            "drive" => format!(
                                "{n} has an engine, so throttle and shift drive it, not drive"
                            ),
                            _ => format!("{kind} turns a vehicle body's engine, and {n} has none"),
                        };
                        self.refuse("out_of_range", format!("{p}/targets/{i}"), t, what);
                    }
                    Some(n) if kind == "repair" && bodies[n].dents.is_none() => {
                        let what = format!("{id} repairs a body's dents, and {n} has none to take");
                        self.refuse("out_of_range", format!("{p}/targets/{i}"), t, what);
                    }
                    Some(n)
                        if kind == "thrust"
                            && (bodies[n].kind != BodyKind::Dynamic
                                || bodies[n].character.is_some()) =>
                    {
                        let is = match bodies[n].kind {
                            BodyKind::Static => "static",
                            BodyKind::Kinematic => "kinematic",
                            _ => "a character body",
                        };
                        let what = format!(
                            "{id} is a thrust, which pushes a dynamic or vehicle body, and {n} is {is}"
                        );
                        self.refuse("out_of_range", format!("{p}/targets/{i}"), t, what);
                    }
                    Some(n) => targets.push(n.to_string()),
                    None => self.refuse(
                        "ref_unresolved",
                        format!("{p}/targets/{i}"),
                        t,
                        format!("{t} names no body of this world"),
                    ),
                }
            }
            if targets.is_empty() {
                let what = match kind {
                    "set" => format!("{p} must target at least one force"),
                    _ => format!("{p} must target at least one body"),
                };
                self.refuse(
                    "physics.missing_field",
                    join(&p, "targets"),
                    o.get("targets").unwrap_or(&Value::Null),
                    what,
                );
            }
            targets.sort();
            let on = o.get("on").and_then(|x| self.on(x, &join(&p, "on")));
            out.insert(
                id.clone(),
                Input {
                    kind: kind.into(),
                    targets,
                    defaults,
                    on,
                    exprs,
                },
            );
        }
        self.set_strengths(forces, &out);
        self.knocks(bodies, &out);
        out
    }

    /// #2371: each force whose `strength` names an input takes that `set` input's `value` until
    /// an entry sets it, or is refused when the name isn't a `set` input that targets it.
    fn set_strengths(
        &mut self,
        forces: &mut BTreeMap<String, Force>,
        inputs: &BTreeMap<String, Input>,
    ) {
        for (id, f) in forces.iter_mut() {
            for field in ["strength", "deflect"] {
                let Some(name) = f.set_from(field).cloned() else {
                    continue;
                };
                let by = inputs
                    .get(&name)
                    .filter(|i| i.kind == "set" && i.targets.contains(id));
                let Some(value) = by.and_then(|i| i.defaults.get("value")?.as_f64()) else {
                    let what = format!("{name} is not a set input of this world that targets {id}");
                    let at = format!("forces/{id}/{field}");
                    self.refuse("ref_unresolved", at, &json!(name), what);
                    continue;
                };
                if let Some(most) = f.past_deflect_max(field, value) {
                    let at = format!("inputs/{name}/value");
                    let what = format!("{at} is {value}°, and wing {id} deflects at most its deflect_max, {most}° either way");
                    self.refuse("out_of_range", at, &json!(value), what);
                }
                f.set(field, value);
            }
        }
    }

    fn on(&mut self, v: &Value, p: &str) -> Option<On> {
        let bad = |r: &mut Reader| {
            let what = format!("{p} must be {{control: ID, each}} or {{<canvas module>: item ID}}");
            r.refuse("out_of_range", p.into(), v, what);
            None
        };
        let Some(o) = v.as_object() else {
            return bad(self);
        };
        if o.contains_key("control") {
            let o = &self.obj(v, p, &["control", "each"]);
            let each = self.word(o, "each", p, "entry", &["entry", "change"]);
            return match o.get("control") {
                Some(Value::String(c)) => Some(On::Control {
                    id: c.clone(),
                    change: each == "change",
                }),
                _ => bad(self),
            };
        }
        match o.iter().collect::<Vec<_>>()[..] {
            [(module, Value::String(item))] => Some(On::Module {
                module: module.clone(),
                item: item.clone(),
            }),
            _ => bad(self),
        }
    }
}

#[cfg(test)]
mod tests {
    use serde_json::{json, Value};

    /// A world whose force `push` has `strength` and whose one input is `input`, as read.
    fn read(
        strength: Value,
        input: Value,
    ) -> Result<crate::doc::World, Vec<(&'static str, String)>> {
        let doc = json!({
            "kind": "physics.world@1",
            "capacity": {"bodies": 1, "shapes": 1, "joints": 0, "contacts": 0, "particles": 0},
            "contact_materials": {"m": {"density": 1000}},
            "shapes": {"ball": {"kind": "sphere", "radius": 0.25}},
            "bodies": {"puck": {"kind": "dynamic", "shapes": [{"shape": "ball", "contact_material": "m"}]}},
            "forces": {"push": {"kind": {"uniform": {"accel": [2, 0, 0]}}, "applies_to": ["puck"], "strength": strength}},
            "inputs": {"throttle": input}
        });
        crate::doc::read(&doc).map_err(|e| e.into_iter().map(|r| (r.code, r.path)).collect())
    }

    /// A force's strength and the set input that sets it name each other, and the force starts
    /// at the input's value; a set of anything else, and a poke's address that isn't an anchor
    /// of a body, are refused at their field.
    #[test]
    fn a_strength_and_its_set_input_name_each_other() {
        let set =
            |path: &str| json!({"kind": "set", "targets": ["push"], "path": path, "value": 0.5});
        let w = read(json!("throttle"), set("strength")).unwrap();
        assert_eq!(w.forces["push"].strength, 0.5);
        assert_eq!(w.inputs["throttle"].targets, ["push"]);

        let refused = |strength: Value, input: Value, code: &'static str, path: &str| {
            let all = read(strength, input).err().unwrap_or_default();
            assert!(all.contains(&(code, path.to_string())), "{all:?}");
        };
        let target = "inputs/throttle/targets/0";
        refused(json!(2), set("strength"), "ref_unresolved", target);
        let halt = json!({"kind": "deactivate", "targets": ["puck"]});
        refused(
            json!("throttle"),
            halt,
            "ref_unresolved",
            "forces/push/strength",
        );
        refused(
            json!("throttle"),
            set("accel"),
            "out_of_range",
            "inputs/throttle/path",
        );
        let poke = json!({"kind": "poke", "targets": ["puck"], "address": "rim"});
        refused(json!(1), poke, "out_of_range", "inputs/throttle/address");
        let poke = json!({"kind": "poke", "targets": ["puck"], "address": "puck#rim"});
        refused(json!(1), poke, "ref_unresolved", "inputs/throttle/address");
    }
}
