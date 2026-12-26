//! #182: a character body's own fields (canvas primitives: Body `body@1`: character). Its
//! `shapes` hold one capsule and no `follow`; `character` sets its slope limit, step, snap,
//! offset, jump and an optional crouching capsule, each with the design's default.

use serde_json::{json, Map, Value};

use super::{join, Body, BodyKind, Input, Reader, Shape, ShapeUse};
use std::collections::BTreeMap;

/// What a character body is, besides a body: the controller's limits and its jump.
#[derive(Clone, Debug, PartialEq)]
pub struct Character {
    /// deg: the steepest surface it walks on and climbs.
    pub slope_limit: f64,
    /// m: the highest step it climbs, and the free width a step's top needs.
    pub step_height: f64,
    pub step_width: f64,
    /// m: how far below it ground snaps it down while it walks down; 0 never.
    pub snap: f64,
    /// m: the gap it keeps from what it meets.
    pub offset: f64,
    /// m: the height a jump with none of its own rises.
    pub jump: f64,
    /// The capsule: radius and half height of its cylinder, m.
    pub radius: f64,
    pub half_height: f64,
    /// m: the crouching capsule's height, tip to tip, when declared.
    pub crouch: Option<f64>,
    pub carry: bool,
    pub on_leave: OnLeave,
    pub board: Board,
    pub knock: Option<Knock>,
    pub document_rate: bool,
    pub lift_max: Option<f64>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Knock {
    pub speed: f64,
    pub ragdoll: String,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Board {
    pub seat: String,
    pub exits: Vec<String>,
    pub reach: f64,
    pub leave_below: f64,
}

impl Default for Board {
    fn default() -> Board {
        Board {
            seat: "seat".into(),
            exits: vec!["exit_left".into(), "exit_right".into()],
            reach: 1.5,
            leave_below: 0.5,
        }
    }
}

pub const EXITS: usize = 4;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum OnLeave {
    Keep,
    AddVelocity,
    AddUpward,
}

impl Character {
    /// m: the gap under it within which a walkable surface grounds it (`offset` + 0.05 m).
    pub fn ground_distance(&self) -> f64 {
        self.offset + 0.05
    }

    /// The cosine of the slope limit: a surface whose normal's part along up is at least this
    /// is walkable (pinned math, so every machine reads it alike).
    pub fn walkable(&self) -> f64 {
        deep_canvas::ops::cos(self.slope_limit.to_radians())
    }

    /// The vertical speed a jump of `height` m sets under gravity `g` × `gravity_scale`, m/s.
    pub fn jump_speed(g: f64, gravity_scale: f64, height: f64) -> f64 {
        deep_canvas::ops::sqrt(2.0 * g * gravity_scale * height)
    }

    /// The half height of the crouching capsule's cylinder, m.
    pub fn crouch_half_height(&self) -> Option<f64> {
        self.crouch.map(|h| h / 2.0 - self.radius)
    }
}

/// The fields of `character` and their defaults, as `deep_kinds` lists them.
pub const FIELDS: [(&str, &str); 17] = [
    ("slope_limit", "deg = 45"),
    ("step.height", "m = 0.3"),
    ("step.width", "m = the capsule's radius"),
    ("snap", "m = 0.2"),
    ("offset", "m = 0.01"),
    ("jump.height", "m = 1"),
    (
        "crouch.height",
        "m (optional): a second, lower capsule of the same radius",
    ),
    ("platform.carry", "bool = true"),
    (
        "platform.on_leave",
        "keep | add_velocity | add_upward = add_velocity",
    ),
    ("board.seat", "anchor name = seat"),
    ("board.exits", "[anchor name] ≤ 4 = [exit_left, exit_right]"),
    ("board.reach", "m = 1.5"),
    ("board.leave_below", "m/s = 0.5"),
    ("knock.speed", "m/s = 4"),
    (
        "knock.ragdoll",
        "ragdoll ID (required when knock is written)",
    ),
    ("rate", "world | document = world"),
    (
        "fly.lift_max",
        "m/s² = 20 (optional): the most its lift input holds",
    ),
];

impl Body {
    pub fn flies(&self) -> bool {
        let own = self.character.as_ref();
        own.is_some_and(|c| c.lift_max.is_some())
    }
}

impl Reader {
    /// Body `p`'s `character` when its kind is character: one capsule, no follow, and the
    /// fields within their ranges; a `character` on another kind is refused.
    pub(super) fn character(
        &mut self,
        b: &Map<String, Value>,
        p: &str,
        kind: BodyKind,
        uses: &[ShapeUse],
        shapes: &BTreeMap<String, Shape>,
    ) -> Option<Character> {
        if kind != BodyKind::Character {
            if let Some(x) = b.get("character") {
                self.refuse(
                    "out_of_range",
                    join(p, "character"),
                    x,
                    "only a body of kind character takes character".into(),
                );
            }
            return None;
        }
        let capsule = match uses {
            [u] => match shapes.get(&u.shape) {
                Some(Shape::Capsule {
                    half_height,
                    radius,
                }) => Some((*radius, *half_height)),
                Some(_) => {
                    self.refuse(
                        "out_of_range",
                        join(p, "shapes/0/shape"),
                        &b["shapes"][0]["shape"],
                        format!(
                            "a character body holds one capsule, and {} isn't one",
                            u.shape
                        ),
                    );
                    None
                }
                None => None,
            },
            _ => {
                self.refuse(
                    "out_of_range",
                    join(p, "shapes"),
                    b.get("shapes").unwrap_or(&Value::Null),
                    format!(
                        "a character body holds one capsule, not {} shapes",
                        uses.len()
                    ),
                );
                None
            }
        };
        let cp = join(p, "character");
        let c = &self.obj(
            b.get("character").unwrap_or(&Value::Null),
            &cp,
            &[
                "slope_limit",
                "step",
                "snap",
                "offset",
                "jump",
                "crouch",
                "platform",
                "board",
                "knock",
                "rate",
                "fly",
            ],
        );
        let sp = join(&cp, "step");
        let step = &self.obj(
            c.get("step").unwrap_or(&Value::Null),
            &sp,
            &["height", "width"],
        );
        let jp = join(&cp, "jump");
        let jump = &self.obj(c.get("jump").unwrap_or(&Value::Null), &jp, &["height"]);
        let pp = join(&cp, "platform");
        let platform = &self.obj(
            c.get("platform").unwrap_or(&Value::Null),
            &pp,
            &["carry", "on_leave"],
        );
        let carry = self.flag(platform, "carry", &pp, true);
        let on_leave = match self.word(
            platform,
            "on_leave",
            &pp,
            "add_velocity",
            &["keep", "add_velocity", "add_upward"],
        ) {
            "keep" => OnLeave::Keep,
            "add_upward" => OnLeave::AddUpward,
            _ => OnLeave::AddVelocity,
        };
        let board = self.board(c, &cp);
        let knock = self.knock(c, &cp);
        let fp = join(&cp, "fly");
        let lift_max = c.get("fly").map(|v| {
            let fly = &self.obj(v, &fp, &["lift_max"]);
            self.num(fly, "lift_max", &fp, 20.0, 0.0, f64::MAX)
        });
        let document_rate =
            self.word(c, "rate", &cp, "world", &["world", "document"]) == "document";
        let (radius, half_height) = capsule?;
        let crp = join(&cp, "crouch");
        let crouch = c.get("crouch").map(|x| {
            let o = &self.obj(x, &crp, &["height"]);
            o.get("height").cloned().unwrap_or(Value::Null)
        });
        let tall = 2.0 * (half_height + radius);
        let crouch = match crouch {
            None => None,
            Some(h) => match h.as_f64() {
                Some(x) if x >= 2.0 * radius && x < tall => Some(x),
                _ => {
                    self.refuse(
                        "out_of_range",
                        join(&crp, "height"),
                        &h,
                        format!("a crouching capsule's height is at least twice its radius ({} m) and under the standing capsule's height ({tall} m)", 2.0 * radius),
                    );
                    None
                }
            },
        };
        Some(Character {
            slope_limit: self.num(c, "slope_limit", &cp, 45.0, 0.0, 90.0),
            step_height: self.num(step, "height", &sp, 0.3, 0.0, f64::MAX),
            step_width: self.num(step, "width", &sp, radius, 0.0, f64::MAX),
            snap: self.num(c, "snap", &cp, 0.2, 0.0, f64::MAX),
            offset: self.num(c, "offset", &cp, 0.01, f64::MIN_POSITIVE, f64::MAX),
            jump: self.num(jump, "height", &jp, 1.0, 0.0, f64::MAX),
            radius,
            half_height,
            crouch,
            carry,
            on_leave,
            board,
            knock,
            document_rate,
            lift_max,
        })
    }

    fn knock(&mut self, c: &Map<String, Value>, cp: &str) -> Option<Knock> {
        let kp = join(cp, "knock");
        let v = c.get("knock").filter(|v| !v.is_null() && *v != "none")?;
        let k = &self.obj(v, &kp, &["speed", "ragdoll"]);
        let speed = self.num(k, "speed", &kp, 4.0, 0.0, f64::MAX);
        let path = join(&kp, "ragdoll");
        let Some(named) = k.get("ragdoll") else {
            let what = format!("{path} must name the ragdoll a knock starts");
            self.refuse("physics.missing_field", path, &Value::Null, what);
            return None;
        };
        let Some(ragdoll) = named.as_str().filter(|s| !s.is_empty()) else {
            let what = format!("{path} must be a ragdoll ID");
            self.refuse("out_of_range", path, named, what);
            return None;
        };
        Some(Knock {
            speed,
            ragdoll: ragdoll.into(),
        })
    }

    pub(super) fn knocks(
        &mut self,
        bodies: &BTreeMap<String, Body>,
        inputs: &BTreeMap<String, Input>,
    ) {
        let starts = |ragdoll: &String| {
            let mut starts = inputs.values().filter(|i| i.kind == "start");
            starts.any(|i| i.targets.contains(ragdoll))
        };
        for (id, b) in bodies {
            let Some(knock) = b.character.as_ref().and_then(|c| c.knock.as_ref()) else {
                continue;
            };
            let (path, named) = (
                format!("bodies/{id}/character/knock/ragdoll"),
                &knock.ragdoll,
            );
            if !starts(named) {
                let what = format!("{named} names no ragdoll of this world");
                self.refuse("ref_unresolved", path, &json!(named), what);
                continue;
            }
            let bones = format!("{named}#");
            let held = bodies
                .iter()
                .find(|(b, of)| b.starts_with(&bones) && of.kind == BodyKind::Kinematic);
            if let Some((bone, _)) = held {
                let what = format!("a knock starts {named}, whose bone {bone} is kinematic; a body that follows its clip takes no share of a car's momentum");
                self.refuse("out_of_range", path, &json!(named), what);
            }
        }
    }

    fn board(&mut self, c: &Map<String, Value>, cp: &str) -> Board {
        let bp = join(cp, "board");
        let b = &self.obj(
            c.get("board").unwrap_or(&Value::Null),
            &bp,
            &["seat", "exits", "reach", "leave_below"],
        );
        let mut out = Board::default();
        if let Some(v) = b.get("seat") {
            match v.as_str().filter(|s| !s.is_empty()) {
                Some(s) => out.seat = s.into(),
                None => self.refuse(
                    "out_of_range",
                    join(&bp, "seat"),
                    v,
                    format!("{} must be an anchor name", join(&bp, "seat")),
                ),
            }
        }
        if let Some(v) = b.get("exits") {
            let names: Option<Vec<String>> = v.as_array().and_then(|a| {
                a.iter()
                    .map(|x| x.as_str().filter(|s| !s.is_empty()).map(String::from))
                    .collect()
            });
            match names.filter(|n| n.len() <= EXITS) {
                Some(n) => out.exits = n,
                None => self.refuse(
                    "out_of_range",
                    join(&bp, "exits"),
                    v,
                    format!(
                        "{} must list at most {EXITS} anchor names",
                        join(&bp, "exits")
                    ),
                ),
            }
        }
        out.reach = self.num(b, "reach", &bp, 1.5, 0.0, f64::MAX);
        out.leave_below = self.num(b, "leave_below", &bp, 0.5, 0.0, f64::MAX);
        out
    }
}
