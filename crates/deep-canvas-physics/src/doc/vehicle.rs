//! #251's fields of the world document: a vehicle body's chassis on ray-cast wheels (canvas
//! primitives: Body `body@1`: vehicle). A vehicle body is a dynamic body whose `vehicle` holds its
//! wheels, at most 8, each with its mount point, radius, suspension, grip and what it does, and the
//! steer limit; it runs in 3D worlds only and follows no channel.

use std::collections::BTreeMap;

use deep_canvas::ops;
use serde_json::{Map, Value};

use super::{join, BodyKind, Reader, Refusal};

/// The most wheels a vehicle body holds.
pub const MOST_WHEELS: usize = 8;

/// What the reader takes for a field of `vehicle` left out.
const DAMPING_RATIO: f64 = 0.3;
const GRIP: f64 = 1.0;
const STEERS: bool = false;
const DRIVES: bool = false;
const BRAKES: bool = true;
const STEER_MAX: f64 = 35.0;
const SLIP_RATIO: f64 = 0.1;
const SLIP_ANGLE: f64 = 6.0;
const SLIDE: f64 = 0.8;
const TYRE_INERTIA: f64 = 1.0;
const HANDBRAKE: bool = false;
const IDLE: f64 = 900.0;
const ENGINE_INERTIA: f64 = 0.1;
const BALANCE_SPEED: f64 = 2.0;
const STAND: bool = true;
const LEAN_MAX: f64 = 45.0;

/// A default the reader takes, as `deep_kinds` prints it after its field's unit or type.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Taken {
    Num(f64),
    Flag(bool),
    Word(&'static str),
}

/// #2717: the fields of `vehicle` as `deep_kinds` lists them, each with its path under
/// `vehicle`, its unit or type, and the default the reader takes when it is left out; a field
/// with none is one a wheel must give.
pub const FIELDS: [(&str, &str, Option<Taken>); 28] = [
    ("wheels.<name>.at", "local point, m", None),
    ("wheels.<name>.radius", "m", None),
    ("wheels.<name>.suspension.rest", "m", None),
    ("wheels.<name>.suspension.travel", "m", None),
    ("wheels.<name>.suspension.hz", "f32", None),
    (
        "wheels.<name>.suspension.damping_ratio",
        "f32",
        Some(Taken::Num(DAMPING_RATIO)),
    ),
    ("wheels.<name>.grip", "f32", Some(Taken::Num(GRIP))),
    ("wheels.<name>.steers", "bool", Some(Taken::Flag(STEERS))),
    ("wheels.<name>.drives", "bool", Some(Taken::Flag(DRIVES))),
    ("wheels.<name>.brakes", "bool", Some(Taken::Flag(BRAKES))),
    ("steer_max", "deg", Some(Taken::Num(STEER_MAX))),
    (
        "wheels.<name>.tyre.slip_ratio",
        "f32",
        Some(Taken::Num(SLIP_RATIO)),
    ),
    (
        "wheels.<name>.tyre.slip_angle",
        "deg",
        Some(Taken::Num(SLIP_ANGLE)),
    ),
    ("wheels.<name>.tyre.slide", "0..1", Some(Taken::Num(SLIDE))),
    (
        "wheels.<name>.tyre.inertia",
        "kg·m²",
        Some(Taken::Num(TYRE_INERTIA)),
    ),
    ("wheels.<name>.contact_material", "ID, optional", None),
    (
        "wheels.<name>.handbrake",
        "bool",
        Some(Taken::Flag(HANDBRAKE)),
    ),
    ("engine.torque", "[[rpm, N·m]] 2..16", None),
    ("engine.idle", "rpm", Some(Taken::Num(IDLE))),
    ("engine.redline", "rpm", None),
    ("engine.inertia", "kg·m²", Some(Taken::Num(ENGINE_INERTIA))),
    ("gearbox.ratios", "[f32] 1..10", None),
    ("gearbox.reverse", "f32", None),
    ("gearbox.final", "f32", None),
    ("differential", "open | locked", Some(Taken::Word("open"))),
    ("balance.speed", "m/s", Some(Taken::Num(BALANCE_SPEED))),
    ("balance.stand", "bool", Some(Taken::Flag(STAND))),
    ("balance.lean_max", "deg", Some(Taken::Num(LEAN_MAX))),
];

/// One wheel: its mount point on the chassis, its radius, its suspension, its grip and whether it
/// steers, drives and brakes. Its ray points down the chassis's −Y, its axle along X and its
/// heading along +Z.
#[derive(Clone, Debug, PartialEq)]
pub struct Wheel {
    /// m, in the chassis's frame.
    pub at: [f64; 3],
    pub radius: f64,
    /// The suspension's rest length and travel, m.
    pub rest: f64,
    pub travel: f64,
    pub hz: f64,
    pub damping_ratio: f64,
    pub grip: f64,
    pub steers: bool,
    pub drives: bool,
    pub brakes: bool,
    pub tyre: Option<Tyre>,
    pub contact_material: Option<String>,
    pub handbrake: bool,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Tyre {
    pub slip_ratio: f64,
    pub slip_angle: f64,
    pub slide: f64,
    pub inertia: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Engine {
    pub torque: Vec<[f64; 2]>,
    pub idle: f64,
    pub redline: f64,
    pub inertia: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Gearbox {
    pub ratios: Vec<f64>,
    pub reverse: f64,
    pub last: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Differential {
    Open,
    Locked,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct BikeBalance {
    pub speed: f64,
    pub stand: bool,
    pub lean_max: f64,
}

/// A vehicle body's `vehicle`: its wheels by name and its steer limit, deg.
#[derive(Clone, Debug, PartialEq)]
pub struct Vehicle {
    pub wheels: BTreeMap<String, Wheel>,
    pub steer_max: f64,
    pub engine: Option<Engine>,
    pub gearbox: Option<Gearbox>,
    pub differential: Differential,
    pub balance: Option<BikeBalance>,
}

impl Vehicle {
    /// L, the distance from the steering wheels' axle to the middle of the other axles; the
    /// steering wheels' middle across, and half their track, m.
    fn geometry(&self) -> (f64, f64, f64) {
        let mean = |a: &[f64]| a.iter().sum::<f64>() / a.len().max(1) as f64;
        let steering: Vec<&Wheel> = self.wheels.values().filter(|w| w.steers).collect();
        let mut axles: Vec<f64> = self
            .wheels
            .values()
            .filter(|w| !w.steers)
            .map(|w| w.at[2])
            .collect();
        axles.sort_by(f64::total_cmp);
        axles.dedup();
        let front = mean(&steering.iter().map(|w| w.at[2]).collect::<Vec<_>>());
        let xs = steering.iter().map(|w| w.at[0]);
        let lo = xs.clone().fold(f64::MAX, f64::min);
        let hi = xs.fold(f64::MIN, f64::max);
        (
            (front - mean(&axles)).abs(),
            (lo + hi) / 2.0,
            (hi - lo) / 2.0,
        )
    }

    pub fn wheelbase(&self) -> f64 {
        self.geometry().0
    }

    /// The largest steer angle, deg, that keeps the wheel inside the turn within `steer_max`.
    pub fn steer_limit(&self) -> f64 {
        let (l, _, half) = self.geometry();
        if l == 0.0 {
            return self.steer_max;
        }
        ops::deg(ops::atan(
            l / (l / ops::tan(ops::rad(self.steer_max)) + half),
        ))
    }

    /// Each wheel's steer, deg, by Ackermann's rule for steer angle `delta`, unclamped: a wheel
    /// x to the left of the steering wheels' middle turns atan(L ÷ (L ÷ tan δ − x)), so the
    /// middle of the other axle circles at L ÷ tan δ; 0 for a wheel that doesn't steer.
    pub fn ackermann(&self, delta: f64) -> Vec<f64> {
        let (l, middle, _) = self.geometry();
        let turn = |w: &Wheel| match () {
            _ if !w.steers || delta == 0.0 => 0.0,
            _ if l == 0.0 => delta,
            _ => ops::deg(ops::atan(
                l / (l / ops::tan(ops::rad(delta)) - (w.at[0] - middle)),
            )),
        };
        self.wheels.values().map(turn).collect()
    }
}

impl Reader {
    /// A body's kind; a vehicle body's is dynamic, its wheels in its `vehicle`.
    pub(super) fn kind(&mut self, b: &Map<String, Value>, p: &str) -> BodyKind {
        match b.get("kind").and_then(Value::as_str) {
            Some("static") => BodyKind::Static,
            Some("dynamic" | "vehicle") => BodyKind::Dynamic,
            Some("kinematic") => BodyKind::Kinematic,
            Some("character") => BodyKind::Character,
            _ => {
                let what = "a body's kind must be static, kinematic, dynamic, character or vehicle";
                let at = b.get("kind").unwrap_or(&Value::Null);
                self.refuse("out_of_range", join(p, "kind"), at, what.into());
                BodyKind::Static
            }
        }
    }

    /// A vehicle body's `vehicle` at `p`, refused when it has none; another kind's is refused.
    pub(super) fn vehicle<T>(
        &mut self,
        b: &Map<String, Value>,
        p: &str,
        materials: &BTreeMap<String, T>,
    ) -> Option<Vehicle> {
        let p = join(p, "vehicle");
        if b.get("kind").and_then(Value::as_str) != Some("vehicle") {
            if let Some(v) = b.get("vehicle") {
                let what = format!("{p} is a vehicle body's field, and this body isn't one");
                self.refuse("unknown_field", p, v, what);
            }
            return None;
        }
        let Some(v) = b.get("vehicle") else {
            self.refuse(
                "physics.missing_field",
                p.clone(),
                &Value::Null,
                format!("a vehicle body needs {p}: its wheels and its steer limit"),
            );
            return None;
        };
        let m = &self.obj(
            v,
            &p,
            &[
                "wheels",
                "steer_max",
                "engine",
                "gearbox",
                "differential",
                "balance",
            ],
        );
        let wp = join(&p, "wheels");
        let wheels = m.get("wheels").and_then(Value::as_object);
        let n = wheels.map_or(0, Map::len);
        if n == 0 || n > MOST_WHEELS {
            let what = if n == 0 {
                format!("{wp} must hold at least one wheel")
            } else {
                format!("{wp} holds {n} wheels; a vehicle body holds at most {MOST_WHEELS}")
            };
            let at = m.get("wheels").unwrap_or(&Value::Null);
            self.refuse("out_of_range", wp.clone(), at, what);
        }
        let mut out = BTreeMap::new();
        for (name, w) in wheels.into_iter().flatten() {
            let p = join(&wp, name);
            if name.is_empty() || name.contains(['#', '/']) {
                let what =
                    format!("{p}: a wheel's name is its address after #, so it holds no # or /");
                self.refuse("out_of_range", p.clone(), w, what);
            }
            let w = &self.obj(
                w,
                &p,
                &[
                    "at",
                    "radius",
                    "suspension",
                    "grip",
                    "steers",
                    "drives",
                    "brakes",
                    "tyre",
                    "contact_material",
                    "handbrake",
                ],
            );
            let sp = join(&p, "suspension");
            let s = &self.obj(
                w.get("suspension").unwrap_or(&Value::Null),
                &sp,
                &["rest", "travel", "hz", "damping_ratio"],
            );
            for (m, key, path) in [(w, "at", &p), (w, "radius", &p)]
                .into_iter()
                .chain(["rest", "travel", "hz"].map(|k| (s, k, &sp)))
            {
                if !m.contains_key(key) {
                    let what = format!("wheel {name} needs {}", join(path, key));
                    self.refuse("physics.missing_field", join(path, key), &Value::Null, what);
                }
            }
            out.insert(
                name.clone(),
                Wheel {
                    at: self.vec3(w, "at", &p, [0.0; 3]),
                    radius: self.num(w, "radius", &p, 0.1, f64::MIN_POSITIVE, f64::MAX),
                    rest: self.num(s, "rest", &sp, 0.0, 0.0, f64::MAX),
                    travel: self.num(s, "travel", &sp, 0.0, 0.0, f64::MAX),
                    hz: self.num(s, "hz", &sp, 1.0, f64::MIN_POSITIVE, f64::MAX),
                    damping_ratio: self.num(s, "damping_ratio", &sp, DAMPING_RATIO, 0.0, f64::MAX),
                    grip: self.num(w, "grip", &p, GRIP, 0.0, f64::MAX),
                    steers: self.flag(w, "steers", &p, STEERS),
                    drives: self.flag(w, "drives", &p, DRIVES),
                    brakes: self.flag(w, "brakes", &p, BRAKES),
                    tyre: w.get("tyre").map(|t| self.tyre(t, &join(&p, "tyre"))),
                    contact_material: self.material(w, &p, materials),
                    handbrake: self.flag(w, "handbrake", &p, HANDBRAKE),
                },
            );
        }
        let engine = m.get("engine").map(|e| self.engine(e, &join(&p, "engine")));
        let gearbox = m
            .get("gearbox")
            .map(|g| self.gearbox(g, &join(&p, "gearbox")));
        let differential = match m.get("differential") {
            None => Differential::Open,
            Some(Value::String(s)) if s == "open" => Differential::Open,
            Some(Value::String(s)) if s == "locked" => Differential::Locked,
            Some(v) => {
                let at = join(&p, "differential");
                let what = format!("{at} must be open or locked");
                self.refuse("out_of_range", at, v, what);
                Differential::Open
            }
        };
        let needs = |key: &str| m.get(key).filter(|_| engine.is_none()).cloned();
        for key in ["gearbox", "differential"] {
            if let Some(v) = needs(key) {
                let at = join(&p, key);
                let what = format!("{at} needs {}", join(&p, "engine"));
                self.refuse("physics.missing_field", at, &v, what);
            }
        }
        if engine.is_some() {
            let at = join(&p, "engine");
            if gearbox.is_none() {
                let what = format!("{at} needs {}", join(&p, "gearbox"));
                self.refuse(
                    "physics.missing_field",
                    join(&p, "gearbox"),
                    &Value::Null,
                    what,
                );
            }
            let driving = out.iter().filter(|(_, w)| w.drives);
            for (name, _) in driving.filter(|(_, w)| w.tyre.is_none()) {
                let tyre = join(&join(&wp, name), "tyre");
                let what =
                    format!("{at} needs a tyre on every wheel that drives, and {name} has none");
                self.refuse("physics.missing_field", tyre, &Value::Null, what);
            }
        }
        let balance = m
            .get("balance")
            .map(|b| self.balance(b, &join(&p, "balance"), &out));
        Some(Vehicle {
            wheels: out,
            steer_max: self.num(m, "steer_max", &p, STEER_MAX, 0.0, 89.0),
            engine,
            gearbox,
            differential,
            balance,
        })
    }

    fn balance(&mut self, v: &Value, p: &str, wheels: &BTreeMap<String, Wheel>) -> BikeBalance {
        let m = &self.obj(v, p, &["speed", "stand", "lean_max"]);
        let mut rows: Vec<(&String, &Wheel)> = wheels.iter().collect();
        rows.sort_by(|a, b| b.1.at[2].total_cmp(&a.1.at[2]));
        let wrong = match rows[..] {
            [(front, f), (rear, r)] if f.at[0] != r.at[0] || f.at[2] == r.at[2] => {
                Some(format!("{front} and {rear} aren't in line"))
            }
            [(front, f), _] if !f.steers => {
                Some(format!("its front wheel, {front}, doesn't steer"))
            }
            [_, (rear, r)] if r.steers => Some(format!("its rear wheel, {rear}, steers")),
            [(front, f), (rear, r)] if f.tyre.is_some() != r.tyre.is_some() => {
                Some(format!("only one of {front} and {rear} has a tyre"))
            }
            [_, _] => None,
            _ => Some(format!("it has {}", rows.len())),
        };
        if let Some(wrong) = wrong {
            let what = format!(
                "{p} needs a body of two wheels, one ahead of the other, the front one alone steering, and {wrong}"
            );
            self.refuse("out_of_range", p.to_string(), v, what);
        }
        BikeBalance {
            speed: self.num(m, "speed", p, BALANCE_SPEED, f64::MIN_POSITIVE, f64::MAX),
            stand: self.flag(m, "stand", p, STAND),
            lean_max: self.num(m, "lean_max", p, LEAN_MAX, 0.0, 89.0),
        }
    }

    fn tyre(&mut self, v: &Value, p: &str) -> Tyre {
        let m = &self.obj(v, p, &["slip_ratio", "slip_angle", "slide", "inertia"]);
        let least = f64::MIN_POSITIVE;
        Tyre {
            slip_ratio: self.num(m, "slip_ratio", p, SLIP_RATIO, least, f64::MAX),
            slip_angle: self.num(m, "slip_angle", p, SLIP_ANGLE, least, 89.0),
            slide: self.num(m, "slide", p, SLIDE, 0.0, 1.0),
            inertia: self.num(m, "inertia", p, TYRE_INERTIA, least, f64::MAX),
        }
    }

    fn material<T>(
        &mut self,
        w: &Map<String, Value>,
        p: &str,
        materials: &BTreeMap<String, T>,
    ) -> Option<String> {
        let id = self.text(w, "contact_material", p)?;
        if !materials.contains_key(&id) {
            let at = join(p, "contact_material");
            let what = format!("{id:?} is not a contact material of this world");
            self.refuse("ref_unresolved", at, &w["contact_material"], what);
        }
        Some(id)
    }

    fn engine(&mut self, v: &Value, p: &str) -> Engine {
        let m = &self.obj(v, p, &["torque", "idle", "redline", "inertia"]);
        let tp = join(p, "torque");
        let rows: Option<Vec<[f64; 2]>> = m.get("torque").and_then(Value::as_array).and_then(|a| {
            a.iter()
                .map(|r| match r.as_array().map(Vec::as_slice) {
                    Some([x, y]) => Some([x.as_f64()?, y.as_f64()?]),
                    _ => None,
                })
                .collect()
        });
        let rising = |r: &Vec<[f64; 2]>| {
            r.windows(2).all(|w| w[1][0] > w[0][0]) && r.iter().all(|x| x[0] >= 0.0 && x[1] >= 0.0)
        };
        let torque = match rows {
            Some(r) if (2..=16).contains(&r.len()) && rising(&r) => r,
            _ => {
                let at = m.get("torque").unwrap_or(&Value::Null);
                let what = format!(
                    "{tp} must hold 2 to 16 rows [rpm, N·m], their rpm rising and none below 0"
                );
                self.refuse("out_of_range", tp, at, what);
                vec![[0.0, 0.0], [1.0, 0.0]]
            }
        };
        let idle = self.num(m, "idle", p, IDLE, 0.0, f64::MAX);
        if !m.contains_key("redline") {
            let at = join(p, "redline");
            let what = format!("an engine needs {at}");
            self.refuse("physics.missing_field", at, &Value::Null, what);
        }
        let redline = self.num(m, "redline", p, idle + 1.0, idle, f64::MAX);
        if redline <= idle && m.contains_key("redline") {
            let at = join(p, "redline");
            let what = format!("{at} must be above the idle, {idle} rpm");
            self.refuse("out_of_range", at, &m["redline"], what);
        }
        Engine {
            torque,
            idle,
            redline: redline.max(idle + 1.0),
            inertia: self.num(m, "inertia", p, ENGINE_INERTIA, f64::MIN_POSITIVE, f64::MAX),
        }
    }

    fn gearbox(&mut self, v: &Value, p: &str) -> Gearbox {
        let m = &self.obj(v, p, &["ratios", "reverse", "final"]);
        let rp = join(p, "ratios");
        let ratios: Option<Vec<f64>> = m
            .get("ratios")
            .and_then(Value::as_array)
            .and_then(|a| a.iter().map(Value::as_f64).collect());
        let ratios = match ratios {
            Some(r) if (1..=10).contains(&r.len()) && r.iter().all(|x| *x > 0.0) => r,
            _ => {
                let at = m.get("ratios").unwrap_or(&Value::Null);
                let what = format!("{rp} must hold 1 to 10 ratios, each above 0");
                self.refuse("out_of_range", rp, at, what);
                vec![1.0]
            }
        };
        for key in ["reverse", "final"] {
            if !m.contains_key(key) {
                let at = join(p, key);
                let what = format!("a gearbox needs {at}");
                self.refuse("physics.missing_field", at, &Value::Null, what);
            }
        }
        let least = f64::MIN_POSITIVE;
        Gearbox {
            ratios,
            reverse: self.num(m, "reverse", p, 1.0, least, f64::MAX),
            last: self.num(m, "final", p, 1.0, least, f64::MAX),
        }
    }
}

/// Each vehicle body of a world document that isn't 3D, as written, refused, naming its kind: it
/// runs in 3D worlds only.
pub fn flat(doc: &Value) -> Vec<Refusal> {
    let d = doc.get("dimensions").and_then(Value::as_f64).unwrap_or(3.0);
    if d == 3.0 {
        return Vec::new();
    }
    let bodies = doc
        .get("bodies")
        .and_then(Value::as_object)
        .into_iter()
        .flatten();
    bodies
        .filter(|(_, b)| b["kind"] == "vehicle")
        .map(|(id, _)| Refusal {
            code: "out_of_range",
            path: format!("bodies/{id}/kind"),
            actual: "vehicle".into(),
            what: format!("vehicle body {id} runs in 3D worlds only, and this world is {d}D"),
        })
        .collect()
}
