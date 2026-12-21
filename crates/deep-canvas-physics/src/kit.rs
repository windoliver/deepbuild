//! Issue #191: the physics interface's behavior part (canvas primitives: Physics: behavior kit).
//! Each fixture is a world document with a measure, an answer worked out from the world's own laws
//! and a tolerance, all data here in the interface, so no backend adds, changes or loosens one. The
//! kit runs a backend through the backend interface only, reads each measure from what the steps
//! left, and reports `{backend, fixture, measured, answer, tolerance, pass | fail |
//! excluded_by_caps}`. A fixture whose caps the backend doesn't claim is never run; a candidate
//! backend that claims a feature no fixture tests is refused before any runs.

use serde_json::{json, Map, Value};

use crate::backend::{
    Backend, BodyState, CharacterState, Input, JointState, Query, State, Targets, VehicleState,
};
use crate::check::check;
use crate::doc::World;
use crate::occurrence::{self, Row, KINDS};
use crate::roles::TABLE;
use crate::track;

mod centres;
mod chains;
mod coupled;
mod fixtures;
mod frames;
mod grips;
mod laws;
mod pairs;
pub mod rates;
mod rolls;
mod scales;
pub mod scan;
pub mod seams;
mod sensors;
mod small;
mod soft;
mod speeds;
mod stalls;
mod still;
mod tilted;
mod turns;
mod vehicles;
pub mod walks;

pub use fixtures::{all, test_capped};
pub use vehicles::car_world;

/// The physics interface's reference implementation, which the claim rule doesn't hold.
pub const REFERENCE: &str = "rapier3d";

/// How far a measure may land from its answer.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Tolerance {
    /// A share of the answer.
    Relative(f64),
    M(f64),
    Deg(f64),
    /// Steps of the world: of a time in seconds, or of a count of steps.
    Steps(f64),
}

/// A ray, sweep or overlap and the collision groups it asks in, by name.
#[derive(Clone, Debug, PartialEq)]
pub struct Probe {
    pub query: Query,
    pub groups: Vec<&'static str>,
}

/// What a fixture reads of its run.
#[derive(Clone, Debug, PartialEq)]
pub enum Measure {
    /// How far `body` moved from its start by the end of step `step`, m.
    Travel {
        body: &'static str,
        step: usize,
    },
    /// How far along x `body` lands back at its launch height, m.
    Range {
        body: &'static str,
    },
    /// The time between `body`'s first two crossings of x = 0 toward −x, s.
    Period {
        body: &'static str,
    },
    /// `body`'s highest y after its first contact, less `base`, m.
    Apex {
        body: &'static str,
        base: f64,
    },
    /// `body`'s turn rate after step `step`, deg/s.
    Spin {
        body: &'static str,
        step: usize,
    },
    /// The largest size of `joint`'s coordinate over the run (deg or m).
    Peak {
        joint: &'static str,
    },
    Read {
        output: &'static str,
        step: usize,
    },
    Crossing {
        output: &'static str,
    },
    /// The time of the first row of `kind` between `a` and `b`, s.
    When {
        kind: &'static str,
        a: &'static str,
        b: &'static str,
    },
    /// Field `field` of the first row of `kind` between `a` and `b`.
    Field {
        kind: &'static str,
        a: &'static str,
        b: &'static str,
        field: &'static str,
    },
    /// How many rows of `kind` name `body`.
    Count {
        kind: &'static str,
        body: &'static str,
    },
    /// The steps from `body`'s speed falling under `speed` m/s, for good, to its `rest` row.
    SleepSteps {
        body: &'static str,
        speed: f64,
    },
    /// How many of the probes, asked after the first step, meet other shape uses than a scan over
    /// every shape of the world meets, or in another order.
    Queries(Vec<Probe>),
    /// The time `body` first touches `wall`, s; it fails wherever the body's centre passes `far`
    /// on x.
    Wall {
        body: &'static str,
        wall: &'static str,
        far: f64,
    },
    /// A sensor cell: the step of `mover`'s one `sensor_enter` on `sensor`; it fails unless the
    /// pair writes exactly one enter at `enter` and one exit at `exit`, each within the
    /// tolerance's steps.
    Cell {
        mover: &'static str,
        sensor: &'static str,
        enter: f64,
        exit: f64,
    },
    /// #182: how many of a character fixture's characters break their rule, each named.
    Walks(Vec<walks::Walk>),
    /// #251: each wheel of vehicle `body`'s compression after step `step`, m: the one farthest
    /// from the answer.
    Sag {
        body: &'static str,
        step: usize,
    },
    /// #251: how far `body` travels from step `step` until it stops, m.
    Stop {
        body: &'static str,
        step: usize,
    },
    /// #251: `body`'s speed after step `step`, m/s.
    Speed {
        body: &'static str,
        step: usize,
    },
    Tyres(vehicles::TyreMeasure),
    /// #251: the radius of the circle `point` on `body` traces from step `step`, over one turn.
    Circle {
        body: &'static str,
        point: [f64; 3],
        step: usize,
    },
    /// #251: the time of each wheel of `body`'s first `kind` row with `ground`, s: the one
    /// farthest from the answer.
    Wheels {
        kind: &'static str,
        body: &'static str,
        ground: &'static str,
    },
    /// #2306: `body`'s contact impulse over each step after `from` to `to`, over the step's
    /// length, N: the one farthest from the answer.
    Load {
        body: &'static str,
        from: usize,
        to: usize,
    },
    /// #2306: `joint`'s coordinate after each step from `from` on: the one farthest from the
    /// answer.
    Angle {
        joint: &'static str,
        from: usize,
    },
    /// #2306: how far `body` is after step `step` from its place on `ground`, along the ground (x
    /// and z), m.
    Carried {
        body: &'static str,
        ground: &'static str,
        step: usize,
    },
    /// #2309: how far below where it started `body` is after step `step`, along y, m.
    Sink {
        body: &'static str,
        step: usize,
    },
    /// #2240: the most `body` has turned from the orientation it was built with, at any step, deg.
    Turn {
        body: &'static str,
    },
    /// #2241: how far `body` has moved along `along` by the end of step `step`, m, signed.
    Along {
        body: &'static str,
        along: [f64; 3],
        step: usize,
    },
    /// #2241: `body`'s speed along `along` after each step from `from` on, m/s: the one farthest
    /// from the answer.
    Held {
        body: &'static str,
        along: [f64; 3],
        from: usize,
    },
    /// #2243: how far apart the axes of two character bodies that meet stand after the last
    /// step, m; it fails wherever one breaks the rule of their meeting.
    Meet(walks::Meet),
    /// #2308: how far past x = `edge` `body`'s centre is, m, after the first step that ends with
    /// it `drop` below where it started.
    Past {
        body: &'static str,
        edge: f64,
        drop: f64,
    },
    /// #2308: how deep the deepest two neighbours of the row of dominoes are inside each other
    /// after the last step, m; it fails wherever they don't pass `tilt` degrees in order, or the
    /// last passes it outside `last` seconds.
    Topple {
        last: [f64; 2],
        tilt: f64,
    },
    /// #2307: how far `body` moves from the end of step `from` to the end of step `to`, m.
    Parked {
        body: &'static str,
        from: usize,
        to: usize,
    },
    /// #2310: `body`'s distance from the point `from` after each step, m: the one farthest from
    /// the answer; it fails wherever a joint of the world opens.
    Reach {
        body: &'static str,
        from: [f64; 3],
    },
    /// #2310: `body`'s speed where it passes its lowest point, m/s: let go along `along` from
    /// `from`, square to gravity; it fails wherever a joint of the world opens.
    Lowest {
        body: &'static str,
        from: [f64; 3],
        along: [f64; 3],
    },
    Coupled {
        joint: &'static str,
        coordinate: &'static str,
    },
    /// #1931: `body`'s distance from `point` after each step, m: the one farthest from the
    /// answer; it fails too unless the body first comes back to its start line after `period`
    /// s, within the answer's tolerance.
    Orbit {
        body: &'static str,
        point: [f64; 3],
        period: f64,
    },
    /// #1931: the radius of the circle `body` turns in, m; it fails wherever its speed leaves
    /// `speed`, m/s, by more than `band`, a share, or its path leaves y `between`, m.
    Gyration {
        body: &'static str,
        speed: f64,
        band: f64,
        between: [f64; 2],
    },
    /// #1931: how far apart `a` and `b` are after step `step`, m.
    Apart {
        a: &'static str,
        b: &'static str,
        step: usize,
    },
    Curl {
        body: &'static str,
        speed: (f64, f64),
        side: [f64; 3],
        downrange: (f64, f64),
    },
    Float {
        body: &'static str,
        along: (f64, f64),
    },
    /// #2317: how far `body`'s centre is from the vertical through the origin, m, after the step
    /// that leaves it farthest from the answer; a fail names the first step that leaves it past
    /// the tolerance.
    Rides {
        body: &'static str,
    },
    Spinning {
        body: &'static str,
    },
    Momentum {
        body: &'static str,
        inertia: [f64; 3],
        turn: bool,
    },
    Kept {
        mover: &'static str,
        sensor: &'static str,
        asleep: usize,
    },
    Force {
        output: &'static str,
        from: usize,
        to: usize,
    },
    Dip {
        soft: &'static str,
        particle: usize,
        ends: [usize; 2],
        step: usize,
    },
    Spring {
        body: &'static str,
        period: f64,
    },
    Height {
        body: &'static str,
        step: usize,
    },
    Enclosed {
        soft: &'static str,
        step: usize,
    },
    Tear {
        soft: &'static str,
        strain: f64,
    },
    Slide {
        body: &'static str,
        from: usize,
    },
    Tile {
        body: &'static str,
        floor: &'static str,
        shape: u32,
        far: f64,
    },
}

/// One fixture of the behavior part.
#[derive(Clone, Debug, PartialEq)]
pub struct Fixture {
    pub name: String,
    pub world: Value,
    pub steps: u64,
    /// Input track entries, as a world's `track` holds them.
    pub track: Value,
    /// Each kinematic body moved at a constant velocity, m/s, from its pose.
    pub moves: Vec<(&'static str, [f64; 3])>,
    /// #2317: each joint whose motor's target rises from 0 to a value, in the motor's own unit,
    /// over its first so many steps and then holds: the part a scene's channel plays for a motor
    /// whose `target` names a path.
    pub ramps: Vec<(&'static str, f64, u64)>,
    pub lifts: Vec<(&'static str, f64, u64)>,
    pub measure: Measure,
    pub answer: f64,
    pub tolerance: Tolerance,
    /// The answer is a bound the measure may reach but never pass.
    pub never_past: bool,
    /// #2240: the answer is a bound the measure passes.
    pub past: bool,
    /// What the backend must claim to run it.
    pub caps: Vec<&'static str>,
}

impl Fixture {
    /// The fixture as the interface's data: `{name, world, measure, answer, tolerance, caps}`.
    pub fn json(&self) -> Value {
        let mut out = json!({"name": self.name, "world": self.world, "steps": self.steps, "track": self.track,
               "measure": named_measure(&self.measure), "answer": self.answer,
               "tolerance": tolerance_json(self.tolerance), "caps": self.caps});
        for (joint, to, steps) in &self.ramps {
            out["ramps"][joint] = json!({"to": to, "steps": steps});
        }
        for (body, accel, steps) in &self.lifts {
            out["lifts"][body] = json!({"accel": accel, "steps": steps});
        }
        out
    }
}

/// A planted kit (criteria 4 and 6): one that runs a fixture its caps exclude, or one that admits
/// a candidate whatever it claims; #251's, whose report counts a fixture its caps exclude as
/// passed without running it.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Planted {
    #[default]
    None,
    RunsExcluded,
    AdmitsUnfixtured,
    /// #251's, and #182's `kit_passes_excluded`.
    CountsExcludedPassed,
    /// #1931's: the kit with the force laws' fixtures taken out, so a candidate that claims a
    /// law is refused; its runner leaves them out of the fixtures it hands over.
    WithoutLaws,
    WithoutSpinLift,
    WithoutSoft,
    EveryRateAt120,
    KeepsFreeFallAnswer,
}

/// The kit's report on one backend.
#[derive(Clone, Debug, PartialEq)]
pub struct Report {
    pub backend: String,
    /// The claims a candidate was refused for, which no fixture tests; none when admitted.
    pub refused: Vec<String>,
    pub results: Vec<Value>,
    /// #251: the fixtures its caps exclude that the report counts as passed, which refuse it.
    pub miscounted: Vec<String>,
}

impl Report {
    /// `pass` when no result fails, `fail` otherwise, `refused` for a refused candidate.
    pub fn verdict(&self) -> &'static str {
        if !self.refused.is_empty() || !self.miscounted.is_empty() {
            "refused"
        } else if self.results.iter().any(|r| r["result"] == "fail") {
            "fail"
        } else {
            "pass"
        }
    }

    /// `{backend, admitted, refused?, results, verdict}`.
    pub fn json(&self) -> Value {
        let mut out = json!({"backend": self.backend, "admitted": self.refused.is_empty(),
                             "results": self.results, "verdict": self.verdict()});
        if !self.refused.is_empty() {
            out["refused"] = json!({"features": self.refused,
                "what": format!("{} is a candidate whose caps() claim {}, which no fixture of the behavior part tests, so it is refused before any fixture runs",
                                self.backend, self.refused.join(", "))});
        }
        if !self.miscounted.is_empty() {
            let named = self.miscounted.join(", ");
            out["refused"] = json!({"fixtures": self.miscounted,
                "what": format!("the report on {} counts {named} as passed, which its caps() exclude, so it is refused: a fixture its caps exclude is never passed", self.backend)});
        }
        out
    }
}

/// What a run left after each step: index k is after k steps, 0 as built.
struct Trace {
    rate: f64,
    states: Vec<State>,
    joints: Vec<Vec<JointState>>,
    rows: Vec<Row>,
    /// #182: each character body's own state.
    characters: Vec<Vec<CharacterState>>,
    /// #251: each vehicle body's own state after each step.
    vehicles: Vec<Vec<VehicleState>>,
}

fn body_of<'a>(s: &'a State, id: &str) -> Option<&'a BodyState> {
    s.bodies.iter().find(|b| b.id == id)
}

fn dist(a: [f64; 3], b: [f64; 3]) -> f64 {
    deep_canvas::ops::sqrt((0..3).map(|i| (a[i] - b[i]) * (a[i] - b[i])).sum())
}

/// Steps `b` through `f` from its built world `w`.
fn trace(b: &mut dyn Backend, w: &World, f: &Fixture) -> Result<Trace, String> {
    let entries = track::read(w, &f.track, false).map_err(|r| r.what)?;
    let by_step = track::by_step(&entries);
    let rank = occurrence::ranks(w);
    let rate = w.step_rate;
    let start = b.read();
    let mut t = Trace {
        rate,
        states: vec![start.clone()],
        joints: vec![b.joints()],
        rows: Vec::new(),
        characters: vec![b.characters()],
        vehicles: vec![b.vehicles()],
    };
    let motors = crate::motor::Motors::of(w, crate::motor::Falls::WithSpeed);
    for k in 1..=f.steps {
        let inputs: Vec<Input> = by_step
            .get(&(k - 1))
            .into_iter()
            .flatten()
            .map(|e| Input {
                kind: e.kind.clone(),
                target: e.target.clone(),
                data: Value::Object(e.data.clone()),
            })
            .collect();
        let mut targets = Targets::default();
        for (id, v) in &f.moves {
            let from = body_of(&start, id)
                .ok_or_else(|| format!("{id} isn't a body"))?
                .pos;
            let s = k as f64 / rate;
            targets
                .poses
                .insert((*id).into(), [0, 1, 2].map(|i| from[i] + v[i] * s));
        }
        for (id, a, steps) in &f.lifts {
            let from = body_of(&start, id)
                .ok_or_else(|| format!("{id} isn't a body"))?
                .pos;
            let (s, held) = (k as f64 / rate, *steps as f64 / rate);
            let rise = if s <= held {
                0.5 * a * s * s
            } else {
                0.5 * a * held * held + a * held * (s - held)
            };
            targets
                .poses
                .insert((*id).into(), [from[0], from[1] + rise, from[2]]);
        }
        for (joint, to, steps) in &f.ramps {
            let target = to * k.min(*steps) as f64 / *steps as f64;
            targets.motors.insert((*joint).into(), target);
        }
        crate::motor::step(b, w, motors, &inputs, &targets).map_err(|r| r.what)?;
        t.rows
            .extend(occurrence::sorted(k as u32, b.occurrences(), &rank));
        t.states.push(b.read());
        t.joints.push(b.joints());
        t.characters.push(b.characters());
        t.vehicles.push(b.vehicles());
    }
    Ok(t)
}

/// #182: whether character `id` reads `read` (grounded or sliding) after step `k`.
fn landing(t: &Trace, id: &str, from: usize, last: usize) -> usize {
    let grounded = |k: usize| reads(t, id, "grounded", k) == Some(true);
    (from + 1..=last)
        .find(|&k| !grounded(k))
        .and_then(|up| (up + 1..=last).find(|&k| grounded(k)))
        .unwrap_or(last)
}

fn reads(t: &Trace, id: &str, read: &str, k: usize) -> Option<bool> {
    let c = t.characters.get(k)?.iter().find(|c| c.id == id)?;
    Some(if read == "sliding" {
        c.sliding
    } else {
        c.grounded
    })
}

/// #182: each failure of a character fixture's characters, named: the body, what it met, the
/// step and the height its lowest point reached over its start, m.
fn walked(t: &Trace, cases: &[walks::Walk]) -> Vec<Value> {
    use walks::Rule;
    let mut out = Vec::new();
    for c in cases {
        let p = path(t, c.body);
        let y0 = p.first().map_or(0.0, |x| x[1]);
        let rise = |k: usize| p.get(k).map_or(0.0, |x| x[1] - y0);
        let (body, meets) = (c.body, c.meets);
        let fail = |step: usize, height: f64, what: String| json!({"body": body, "obstacle": meets, "step": step, "height": height, "what": what});
        match &c.rule {
            Rule::Climbs {
                rise: want,
                within,
                by,
            } => {
                let k = (*by).min(p.len().saturating_sub(1));
                if (rise(k) - want).abs() > *within {
                    out.push(fail(k, rise(k), format!("body {body} on {meets} stands {:.4} m above its start at step {k}, where {want} m within {within} m is due", rise(k))));
                }
            }
            Rule::Stops { most } => {
                if let Some(k) = (0..p.len()).find(|&k| rise(k) > *most) {
                    let top = (0..p.len()).map(rise).fold(f64::MIN, f64::max);
                    out.push(fail(k, top, format!("body {body} climbed {meets}: its lowest point rose more than the {most} m it may at step {k} and reached {top:.4} m")));
                }
            }
            Rule::Peaks { rise: want, within } => {
                let (k, top) = (0..p.len())
                    .map(|k| (k, rise(k)))
                    .fold((0, f64::MIN), |a, x| if x.1 > a.1 { x } else { a });
                if (top - want).abs() > *within {
                    out.push(fail(k, top, format!("body {body}'s lowest point peaks {top:.4} m up at step {k}, where {want:.4} m within {within} m is due")));
                }
            }
            Rule::Reads { read, on } => {
                let off = (1..t.characters.len()).find(|&k| reads(t, body, read, k) != Some(*on));
                if let Some(k) = off {
                    let shown = if *on { "false" } else { "true" };
                    out.push(fail(k, rise(k), format!("body {body} on {meets} read {read} {shown} at step {k}, where every step reads it {on}")));
                }
            }
            Rule::LeavesGround => {
                if (1..t.characters.len()).all(|k| reads(t, body, "grounded", k) == Some(true)) {
                    let k = t.characters.len() - 1;
                    out.push(fail(k, rise(k), format!("body {body} on {meets} read grounded at every step, where it leaves the ground at least once")));
                }
            }
            Rule::Behind {
                platform,
                from,
                lost,
                within,
            } => {
                let q = path(t, platform);
                let last = p.len().min(q.len()).saturating_sub(1);
                let k = landing(t, body, *from, last);
                let off = |k: usize| p[k][0] - q[k][0];
                let got = off(*from) - off(k);
                let due = lost * k.saturating_sub(*from) as f64 / t.rate;
                if (got - due).abs() > *within {
                    out.push(fail(k, rise(k), format!("body {body} ends step {k} {got:.4} m behind where it stood on {platform} at step {from}, where {due:.4} m within {within} m is due, {lost} m/s over its flight")));
                }
            }
            Rule::Above { platform, within } => {
                let q = path(t, platform);
                let under = |k: usize| (q[k][1] - q[0][1]) - rise(k);
                if let Some(k) = (1..p.len().min(q.len())).find(|&k| under(k) > *within) {
                    out.push(fail(k, rise(k), format!("body {body}'s lowest point ends step {k} {:.4} m inside {platform}, where it may sink {within} m at most", under(k))));
                }
            }
            Rule::Flies {
                from,
                rise: want,
                within,
                ..
            } => {
                let land = landing(t, body, *from, p.len().saturating_sub(1));
                let (k, top) = (from + 1..=land)
                    .map(|k| (k, rise(k) - rise(*from)))
                    .fold((*from, f64::MIN), |a, x| if x.1 > a.1 { x } else { a });
                if (top - want).abs() > *within {
                    out.push(fail(k, top, format!("body {body}'s lowest point peaks {top:.4} m above its take-off at step {from}, at step {k}, where {want:.4} m within {within} m is due")));
                }
            }
        }
    }
    out
}

/// #2243: a meeting's reading, and each way the run breaks its rule, named: a step that ends
/// with the two axes under the least they keep, with what it read; a body that wants no move and
/// moves; one that leaves where it rests; and one whose controller doesn't first touch the
/// other, writing `contact_begin`, at the step they meet.
fn met(t: &Trace, m: &walks::Meet) -> Reading {
    let (a, b) = (path(t, m.walker), path(t, m.other));
    let extra = json!({"bodies": [m.walker, m.other]});
    let Some(last) = a.len().min(b.len()).checked_sub(1).filter(|n| *n > 0) else {
        return reading(None, extra);
    };
    let apart = |k: usize| dist([a[k][0], 0.0, a[k][2]], [b[k][0], 0.0, b[k][2]]);
    let mut r = reading(Some(apart(last)), extra);
    let mut broke = Vec::new();
    if let Some(k) = (1..=last).find(|&k| apart(k) < walks::LEAST) {
        r.extra.insert("step".into(), json!(k));
        broke.push(format!("step {k} ends with the axes of {} and {} {:.4} m apart, under the {} m they keep at the end of every step", m.walker, m.other, apart(k), walks::LEAST));
    }
    // The first step from `from` on that ends with `p` more than `most` m from where step
    // `from` left it.
    let strays = |p: &[[f64; 3]], from: usize, most: f64| {
        (from..=last).find(|&k| dist(p[k], p[from]) > most)
    };
    if m.stands {
        if let Some(k) = strays(&b, 0, walks::STILL) {
            broke.push(format!("body {}, which wants no move, is {:e} m from where it was built at step {k}, more than {:e} m", m.other, dist(b[k], b[0]), walks::STILL));
        }
    } else {
        let (rest, due) = ((t.rate as usize).min(last), walks::MEETS * t.rate);
        for (id, other, p) in [(m.walker, m.other, &a), (m.other, m.walker, &b)] {
            if let Some(k) = strays(p, rest, walks::RESTS) {
                broke.push(format!("body {id} is {:.4} m from where it stood at step {rest} by step {k}, more than the {} m it may move at rest", dist(p[k], p[rest]), walks::RESTS));
            }
            let touches = |k: &usize| {
                let own = t.characters[*k].iter().find(|c| c.id == id);
                own.is_some_and(|c| c.touching.iter().any(|u| u.body == other))
            };
            let first = (1..=last).find(touches);
            let begun = |k: usize| {
                let at = |r: &&Row| r.step as usize == k && kind_is(r, "contact_begin");
                t.rows.iter().filter(at).any(|r| between(r, id, other))
            };
            let on_time = |k: usize| (k as f64 - due).abs() <= walks::WITHIN_STEPS;
            if !first.is_some_and(|k| begun(k) && on_time(k)) {
                let at = first.map_or_else(|| "no step".into(), |k| format!("step {k}"));
                broke.push(format!("body {id}'s controller first touches {other}, writing contact_begin, at {at}, where step {due:.1} within {} steps is due", walks::WITHIN_STEPS));
            }
        }
    }
    if !broke.is_empty() {
        r.broke = Some(broke.join("; "));
    }
    r
}

/// A position of `id` after each step.
fn path(t: &Trace, id: &str) -> Vec<[f64; 3]> {
    t.states
        .iter()
        .filter_map(|s| body_of(s, id).map(|b| b.pos))
        .collect()
}

fn between(r: &Row, a: &str, b: &str) -> bool {
    let (x, y) = (r.raw.a.as_str(), r.raw.b.as_deref());
    (x == a && y == Some(b)) || (x == b && y == Some(a))
}

fn kind_is(r: &Row, kind: &str) -> bool {
    KINDS.get(r.raw.kind as usize) == Some(&kind)
}

/// A reading: the measure, the fields a report adds beside it, and whether something the measure
/// watches failed whatever its value (a wall passed, a cell's rows off).
struct Reading {
    value: Option<f64>,
    extra: Map<String, Value>,
    broke: Option<String>,
}

fn reading(value: Option<f64>, extra: Value) -> Reading {
    Reading {
        value,
        extra: extra.as_object().cloned().unwrap_or_default(),
        broke: None,
    }
}

fn farthest(values: impl Iterator<Item = (usize, f64)>, answer: f64) -> Option<(usize, f64)> {
    values.reduce(|a, b| {
        if (b.1 - answer).abs() > (a.1 - answer).abs() {
            b
        } else {
            a
        }
    })
}

/// The measure's reading of a run.
fn read(m: &Measure, t: &Trace, b: &dyn Backend, w: &World, f: &Fixture) -> Reading {
    let s = |k: usize| k as f64 / t.rate;
    match m {
        Measure::Travel { body, step } => {
            let p = path(t, body);
            reading(
                p.get(*step).zip(p.first()).map(|(a, z)| dist(*a, *z)),
                json!({"body": body}),
            )
        }
        Measure::Range { body } => {
            let p = path(t, body);
            let y0 = p.first().map_or(0.0, |x| x[1]);
            let at = (2..p.len()).find(|&k| p[k - 1][1] >= y0 && p[k][1] < y0);
            let x = at.map(|k| {
                let a = (p[k - 1][1] - y0) / (p[k - 1][1] - p[k][1]);
                p[k - 1][0] + a * (p[k][0] - p[k - 1][0]) - p[0][0]
            });
            reading(x, json!({"body": body}))
        }
        Measure::Period { body } => {
            let p = path(t, body);
            let cross: Vec<f64> = (1..p.len())
                .filter(|&k| p[k - 1][0] > 0.0 && p[k][0] <= 0.0)
                .map(|k| s(k - 1) + (p[k - 1][0] / (p[k - 1][0] - p[k][0])) / t.rate)
                .collect();
            reading(cross.get(1).map(|c| c - cross[0]), json!({"body": body}))
        }
        Measure::Apex { body, base } => {
            let first = t.rows.iter().find(|r| {
                kind_is(r, "contact_begin")
                    && (r.raw.a == *body || r.raw.b.as_deref() == Some(body))
            });
            let p = path(t, body);
            let peak = first.and_then(|r| {
                let mut k = r.step as usize;
                while k + 1 < p.len() && p[k + 1][1] <= p[k][1] {
                    k += 1;
                }
                let rested = k + 1 == p.len();
                while k + 1 < p.len() && p[k + 1][1] > p[k][1] {
                    k += 1;
                }
                (rested || k + 1 < p.len()).then(|| p[k][1] - base)
            });
            reading(peak, json!({"body": body}))
        }
        Measure::Spin { body, step } => {
            let w = t
                .states
                .get(*step)
                .and_then(|st| body_of(st, body))
                .map(|b| b.angular);
            reading(w.map(|a| dist(a, [0.0; 3])), json!({"body": body}))
        }
        Measure::Read { output, step } => {
            let value = w.outputs.get(*output).and_then(|o| {
                let (s, joints) = (t.states.get(*step)?, t.joints.get(*step)?);
                let change = crate::reading::Accelerations::new();
                crate::reading::value(o, w, s, joints, &[], &change, crate::Planted::default())
            });
            let size = value.map(|v| match v.as_slice() {
                [x] => *x,
                v => dist([v[0], v[1], v[2]], [0.0; 3]),
            });
            reading(size, json!({"output": output, "step": step}))
        }
        Measure::Crossing { output } => {
            let crossings: Vec<(i64, i8)> = t
                .rows
                .iter()
                .filter_map(|r| match &r.raw.payload {
                    occurrence::Payload::Crossing {
                        t,
                        output: o,
                        direction,
                        ..
                    } if o == output => Some((*t, *direction)),
                    _ => None,
                })
                .collect();
            let flicks = occurrence::step_flicks(w) as f64 * t.rate;
            let rising_once = match crossings.as_slice() {
                [(at, 1)] => Some(*at as f64 / flicks),
                _ => None,
            };
            reading(
                rising_once,
                json!({"output": output, "crossings": crossings.len()}),
            )
        }
        Measure::Peak { joint } => {
            let top = t
                .joints
                .iter()
                .enumerate()
                .filter_map(|(k, js)| {
                    Some((k, js.iter().find(|j| j.id == *joint)?.coordinate?.abs()))
                })
                .reduce(|best, x| if x.1 > best.1 { x } else { best });
            reading(
                top.map(|x| x.1),
                json!({"joint": joint, "step": top.map(|x| x.0)}),
            )
        }
        Measure::When { kind, a, b } => {
            let row = t.rows.iter().find(|r| kind_is(r, kind) && between(r, a, b));
            reading(
                row.map(|r| s(r.step as usize)),
                json!({"step": row.map(|r| r.step)}),
            )
        }
        Measure::Field { kind, a, b, field } => {
            let row = t.rows.iter().find(|r| kind_is(r, kind) && between(r, a, b));
            reading(
                row.and_then(|r| occurrence::json(r).get(*field)?.as_f64()),
                json!({"step": row.map(|r| r.step)}),
            )
        }
        Measure::Count { kind, body } => {
            let n = t
                .rows
                .iter()
                .filter(|r| {
                    kind_is(r, kind) && (r.raw.a == *body || r.raw.b.as_deref() == Some(body))
                })
                .count();
            reading(Some(n as f64), json!({"body": body}))
        }
        Measure::SleepSteps { body, speed } => {
            let rest = t
                .rows
                .iter()
                .find(|r| kind_is(r, "rest") && r.raw.a == *body)
                .map(|r| r.step as usize);
            let fast = |k: usize| {
                body_of(&t.states[k], body).is_some_and(|x| dist(x.linear, [0.0; 3]) >= *speed)
            };
            let under = rest.map(|r| (0..=r).rev().find(|&k| fast(k)).map_or(0, |k| k + 1));
            let v = rest.zip(under).map(|(r, u)| (r - u) as f64);
            reading(v, json!({"body": body, "under": under, "rest": rest}))
        }
        Measure::Queries(probes) => {
            let mask = |groups: &[&str]| {
                groups
                    .iter()
                    .filter_map(|g| w.groups.iter().position(|x| x == g))
                    .fold(0u32, |m, i| m | 1 << i)
            };
            let mut differ = 0;
            let mut counts = json!({"ray": 0, "sweep": 0, "overlap": 0});
            let mut first = None;
            for (i, p) in probes.iter().enumerate() {
                let kind = scan::kind(&p.query);
                counts[kind] = json!(counts[kind].as_u64().unwrap_or(0) + 1);
                let (got, want) = (
                    b.query(&p.query, mask(&p.groups)),
                    scan::hits(w, &p.query, mask(&p.groups)),
                );
                if !scan::same(&got, &want) {
                    differ += 1;
                    first.get_or_insert_with(|| scan::differs(i, p, &got, &want));
                }
            }
            let mut extra = json!({"probes": counts});
            if let Some(Value::Object(d)) = first {
                extra
                    .as_object_mut()
                    .into_iter()
                    .for_each(|e| e.extend(d.clone()));
            }
            reading(Some(f64::from(differ)), extra)
        }
        Measure::Wall { body, wall, far } => {
            let row = t
                .rows
                .iter()
                .find(|r| kind_is(r, "contact_begin") && between(r, body, wall));
            let crossed = path(t, body).iter().position(|p| p[0] > *far);
            let mut r = reading(row.map(|r| s(r.step as usize)), json!({"body": body}));
            if let Some(k) = crossed {
                r.extra.insert("step".into(), json!(k));
                r.broke = Some(format!(
                    "body {body}'s centre passed the wall's far face (x = {far} m) at step {k}"
                ));
            }
            r
        }
        Measure::Cell {
            mover,
            sensor,
            enter,
            exit,
        } => {
            let rows: Vec<&Row> = t
                .rows
                .iter()
                .filter(|r| {
                    (kind_is(r, "sensor_enter") || kind_is(r, "sensor_exit"))
                        && between(r, mover, sensor)
                })
                .collect();
            let listed: Vec<Value> = rows
                .iter()
                .map(|r| json!({"kind": KINDS[r.raw.kind as usize], "step": r.step}))
                .collect();
            let within = match f.tolerance {
                Tolerance::Steps(n) => n,
                _ => 0.0,
            };
            let at = |kind: &str| {
                rows.iter()
                    .filter(|r| kind_is(r, kind))
                    .map(|r| f64::from(r.step))
                    .collect::<Vec<_>>()
            };
            let (ins, outs) = (at("sensor_enter"), at("sensor_exit"));
            let ok = |got: &[f64], want: f64| got.len() == 1 && (got[0] - want).abs() <= within;
            let mut r = reading(ins.first().copied(), json!({"occurrences": listed}));
            if !ok(&ins, *enter) || !ok(&outs, *exit) {
                r.broke = Some(format!("{mover} and {sensor} wrote enters at steps {ins:?} and exits at steps {outs:?}, where one enter at step {enter} and one exit at step {exit} are due, within {within} steps"));
            }
            r
        }
        Measure::Walks(cases) => {
            let failed = walked(t, cases);
            let mut extra = json!({"failures": failed});
            if let Some(first) = failed.first() {
                for k in ["body", "obstacle", "step", "height"] {
                    extra[k] = first[k].clone();
                }
            }
            let mut r = reading(Some(failed.len() as f64), extra);
            if !failed.is_empty() {
                let whats: Vec<&str> = failed.iter().filter_map(|f| f["what"].as_str()).collect();
                r.broke = Some(whats.join("; "));
            }
            r
        }
        Measure::Sag { body, step } => {
            let rest = w.bodies.get(*body).and_then(|b| b.vehicle.as_ref());
            let rest = rest
                .and_then(|v| v.wheels.values().next())
                .map_or(0.0, |x| x.rest);
            let (v, extra) = vehicles::sag_of(&t.vehicles, body, *step, rest, f.answer);
            reading(v, extra)
        }
        Measure::Stop { body, step } => reading(
            vehicles::stop_of(&t.states, body, *step),
            json!({"body": body}),
        ),
        Measure::Speed { body, step } => reading(
            vehicles::speed_of(&t.states, body, *step),
            json!({"body": body}),
        ),
        Measure::Tyres(m) => vehicles::measured(m, &t.states, &t.vehicles, t.rate),
        Measure::Circle { body, point, step } => reading(
            vehicles::circle_of(&t.states, body, *point, *step),
            json!({"body": body}),
        ),
        Measure::Wheels { kind, body, ground } => {
            let (v, extra) =
                vehicles::wheels_of(&t.rows, &t.vehicles, (kind, body, ground), t.rate, f.answer);
            reading(v, extra)
        }
        Measure::Load { body, from, to } => {
            let steps = t.states.iter().enumerate().take(to + 1).skip(from + 1);
            let loads =
                steps.filter_map(|(k, s)| Some((k, body_of(s, body)?.contact_impulse * t.rate)));
            let worst = farthest(loads, f.answer);
            reading(
                worst.map(|w| w.1),
                json!({"body": body, "step": worst.map(|w| w.0)}),
            )
        }
        Measure::Force { output, from, to } => {
            let o = w.outputs.get(*output);
            let steps = t.states.iter().enumerate().take(to + 1).skip(from + 1);
            let forces = steps.filter_map(|(k, s)| {
                let v = crate::reading::value(
                    o?,
                    w,
                    s,
                    &t.joints[k],
                    &t.characters[k],
                    &crate::reading::Accelerations::new(),
                    crate::Planted::default(),
                )?;
                Some((k, v[0]))
            });
            let worst = farthest(forces, f.answer);
            reading(
                worst.map(|w| w.1),
                json!({"output": output, "step": worst.map(|w| w.0)}),
            )
        }
        Measure::Angle { joint, from } => {
            let at = t.joints.iter().enumerate().skip(*from);
            let angles =
                at.filter_map(|(k, js)| Some((k, js.iter().find(|j| j.id == *joint)?.coordinate?)));
            let worst = angles.reduce(|a, b| {
                if (b.1 - f.answer).abs() > (a.1 - f.answer).abs() {
                    b
                } else {
                    a
                }
            });
            reading(
                worst.map(|w| w.1),
                json!({"joint": joint, "step": worst.map(|w| w.0)}),
            )
        }
        Measure::Carried { body, ground, step } => {
            let (p, q) = (path(t, body), path(t, ground));
            let off = p.get(*step).zip(q.get(*step)).zip(p.first().zip(q.first()));
            let off = off.map(|((a, b), (a0, b0))| {
                let off = |i: usize| a[i] - a0[i] - b[i] + b0[i];
                dist([off(0), 0.0, off(2)], [0.0; 3])
            });
            reading(off, json!({"body": body, "ground": ground}))
        }
        Measure::Sink { body, step } => {
            let p = path(t, body);
            let sink = p.get(*step).zip(p.first()).map(|(a, z)| z[1] - a[1]);
            reading(sink, json!({"body": body}))
        }
        Measure::Turn { body } => {
            let rots: Vec<[f64; 4]> = t
                .states
                .iter()
                .filter_map(|s| body_of(s, body).map(|b| b.rot))
                .collect();
            let turns = rots.iter().map(|q| centres::turn_between(rots[0], *q));
            let most = turns
                .enumerate()
                .reduce(|a, b| if b.1 > a.1 { b } else { a });
            reading(
                most.map(|m| m.1),
                json!({"body": body, "step": most.map(|m| m.0)}),
            )
        }
        Measure::Along { body, along, step } => {
            let p = path(t, body);
            let ends = p.get(*step).zip(p.first());
            let moved = ends.map(|(a, z)| (0..3).map(|i| (a[i] - z[i]) * along[i]).sum());
            reading(moved, json!({"body": body}))
        }
        Measure::Held { body, along, from } => {
            let steps = t.states.iter().enumerate().skip(*from);
            let speeds = steps.filter_map(|(k, s)| {
                let v = body_of(s, body)?.linear;
                Some((k, (0..3).map(|i| v[i] * along[i]).sum::<f64>()))
            });
            let off = |x: &(usize, f64)| (x.1 - f.answer).abs();
            let worst = speeds.max_by(|a, b| off(a).total_cmp(&off(b)));
            reading(
                worst.map(|w| w.1),
                json!({"body": body, "step": worst.map(|w| w.0)}),
            )
        }
        Measure::Meet(m) => met(t, m),
        Measure::Slide { body, from } => seams::slid(t, body, *from, f.answer),
        Measure::Tile {
            body,
            floor,
            shape,
            far,
        } => seams::tile(t, body, floor, *shape, *far),
        Measure::Past { body, edge, drop } => small::past(&path(t, body), body, *edge, *drop),
        Measure::Topple { last, tilt } => small::toppled(t, *last, *tilt),
        Measure::Rides { body } => turns::rode(&path(t, body), body, f.answer, room(f, t.rate)),
        Measure::Parked { body, from, to } => {
            let p = path(t, body);
            let moved = p.get(*from).zip(p.get(*to)).map(|(a, z)| dist(*a, *z));
            reading(moved, json!({"body": body}))
        }
        Measure::Reach { body, from } => chains::reach(w, t, body, *from, f.answer),
        Measure::Lowest { body, from, along } => chains::lowest(w, t, body, (*from, *along)),
        Measure::Coupled { joint, coordinate } => coupled::accelerates(w, t, joint, coordinate),
        Measure::Orbit {
            body,
            point,
            period,
        } => laws::orbit_of(t, (body, *point), *period, (f.answer, room(f, t.rate))),
        Measure::Gyration {
            body,
            speed,
            band,
            between,
        } => laws::gyration_of(t, body, (*speed, *band), *between, room(f, t.rate)),
        Measure::Apart { a, b, step } => laws::apart_of(t, a, b, *step),
        Measure::Curl {
            body,
            speed,
            side,
            downrange,
        } => laws::curl_of(
            t,
            body,
            *speed,
            *side,
            *downrange,
            room(f, t.rate) / f.answer,
        ),
        Measure::Float { body, along } => laws::float_of(t, body, *along, room(f, t.rate)),
        Measure::Dip {
            soft,
            particle,
            ends,
            step,
        } => soft::dip_of(t, soft, *particle, *ends, *step),
        Measure::Spring { body, period } => soft::spring_of(t, body, (f.answer, *period)),
        Measure::Height { body, step } => soft::height_of(t, body, *step),
        Measure::Enclosed { soft, step } => soft::ratio_of(t, w, soft, *step),
        Measure::Tear { soft, strain } => soft::tear_of(t, w, soft, *strain),
        Measure::Spinning { body } => rolls::spinning(t, body, f.answer),
        Measure::Momentum {
            body,
            inertia,
            turn,
        } => rolls::conserved(t, body, *inertia, *turn, f.answer),
        Measure::Kept {
            mover,
            sensor,
            asleep,
        } => rolls::kept(t, mover, sensor, *asleep),
    }
}

fn tolerance_json(t: Tolerance) -> Value {
    match t {
        Tolerance::Relative(x) => json!({"relative": x}),
        Tolerance::M(x) => json!({"m": x}),
        Tolerance::Deg(x) => json!({"deg": x}),
        Tolerance::Steps(x) => json!({"steps": x}),
    }
}

/// A tolerance as a report's text says it: `1%`, `0.5°`, `1 mm`, `1 step`.
fn tolerance_text(t: Tolerance) -> String {
    match t {
        Tolerance::Relative(x) => format!("{}%", x * 100.0),
        Tolerance::M(x) => format!("{x} m"),
        Tolerance::Deg(x) => format!("{x}°"),
        Tolerance::Steps(x) => format!("{x} steps"),
    }
}

/// A measure as a report names it.
fn named_measure(m: &Measure) -> String {
    match m {
        Measure::Travel { body, step } => format!("distance {body} moved by step {step}, m"),
        Measure::Range { body } => format!("range of {body} back at its launch height, m"),
        Measure::Period { body } => format!("period of {body}, s"),
        Measure::Apex { body, .. } => format!("height of {body}'s first bounce, m"),
        Measure::Spin { body, step } => format!("turn rate of {body} after step {step}, deg/s"),
        Measure::Peak { joint } => format!("largest coordinate joint {joint} reached"),
        Measure::Read { output, step } => format!("value of output {output} after step {step}"),
        Measure::Crossing { output } => {
            format!("time of output {output}'s one rising crossing, s")
        }
        Measure::When { kind, a, b } => format!("time of the first {kind} of {a} and {b}, s"),
        Measure::Field { kind, a, b, field } => {
            format!("{field} of the first {kind} of {a} and {b}")
        }
        Measure::Count { kind, body } => format!("count of {kind} rows of {body}"),
        Measure::SleepSteps { body, .. } => {
            format!("steps from {body}'s speed falling under the sleep speed to its rest")
        }
        Measure::Queries(_) => "probes whose hits differ from a scan over every shape".into(),
        Measure::Wall { body, wall, .. } => format!("time {body} first touches {wall}, s"),
        Measure::Cell { mover, sensor, .. } => {
            format!("step of {mover}'s sensor_enter on {sensor}")
        }
        Measure::Walks(cases) => {
            let bodies: Vec<&str> = cases.iter().map(|c| c.body).collect();
            format!("characters of {} that break their rule", bodies.join(", "))
        }
        Measure::Sag { body, step } => {
            format!("compression of {body}'s springs after step {step}, m")
        }
        Measure::Stop { body, step } => {
            format!("distance {body} travels from step {step} until it stops, m")
        }
        Measure::Speed { body, step } => format!("speed of {body} after step {step}, m/s"),
        Measure::Tyres(m) => m.what(),
        Measure::Circle { body, .. } => {
            format!("radius of the circle {body}'s rear axle traces over one turn, m")
        }
        Measure::Wheels { kind, body, ground } => {
            format!("time of each of {body}'s wheels' first {kind} with {ground}, s")
        }
        Measure::Load { body, from, to } => {
            format!("contact impulse of {body} per step's length over steps {from} to {to}, N")
        }
        Measure::Force { output, from, to } => {
            format!("output {output}'s reading over steps {from} to {to}")
        }
        Measure::Angle { joint, from } => {
            format!("coordinate of joint {joint} from step {from} on, deg")
        }
        Measure::Carried { body, ground, step } => {
            format!("distance along the ground of {body} from its place on {ground} after step {step}, m")
        }
        Measure::Sink { body, step } => {
            format!("how far {body} is below where it started after step {step}, m")
        }
        Measure::Turn { body } => format!("most {body} turned from how it was built, deg"),
        Measure::Along { body, step, .. } => {
            format!("how far {body} has moved along its belt by step {step}, m")
        }
        Measure::Held { body, from, .. } => {
            format!("speed of {body} along its belt from step {from} on, m/s")
        }
        Measure::Meet(m) => format!(
            "distance between the axes of {} and {} after the last step, m",
            m.walker, m.other
        ),
        Measure::Past { body, drop, .. } => {
            format!("how far past the edge {body}'s centre is once it has dropped {drop} m, m")
        }
        Measure::Topple { .. } => {
            "how deep the deepest two neighbouring dominoes are inside each other after the last step, m".into()
        }
        Measure::Parked { body, from, to } => {
            format!("distance {body} moves from step {from} to step {to}, m")
        }
        Measure::Reach { body, .. } => {
            format!("distance of {body}'s centre from the fixed point at every step, m")
        }
        Measure::Lowest { body, .. } => format!("speed of {body} at its lowest point, m/s"),
        Measure::Coupled { joint, coordinate } => {
            format!("acceleration of joint {coordinate}'s coordinate, coupled by {joint}, m/s² or rad/s²")
        }
        Measure::Orbit { body, .. } => {
            format!("distance of {body} from the point farthest from the answer, m")
        }
        Measure::Gyration { body, .. } => format!("radius of the circle {body} turns in, m"),
        Measure::Curl { body, .. } => format!("radius of the circle {body} curls on, m"),
        Measure::Float { body, .. } => {
            format!("height of {body} from its launch, the one farthest from it, m")
        }
        Measure::Apart { a, b, step } => {
            format!("distance between {a} and {b} after step {step}, m")
        }
        Measure::Rides { body } => {
            format!("distance of {body}'s centre from the axis after the step that leaves it farthest from the answer, m")
        }
        Measure::Dip { soft, particle, step, .. } => {
            format!("how far particle {particle} of {soft} rests below its pins after step {step}, m")
        }
        Measure::Spring { body, .. } => {
            format!("how far {body} swings from the point between passes, the swing farthest from the answer, m")
        }
        Measure::Height { body, step } => {
            format!("height of {body}'s centre above the fluid plane after step {step}, m")
        }
        Measure::Enclosed { soft, step } => {
            format!("volume {soft} encloses after step {step} over its rest volume")
        }
        Measure::Tear { soft, strain } => {
            format!("step of {soft}'s tear occurrence, against the first step the kit measures an edge of it past {} × its rest length", 1.0 + strain)
        }
        Measure::Spinning { body } => {
            format!("turn rate of {body} after the step that leaves it farthest from the answer, deg/s")
        }
        Measure::Momentum {
            body, turn: true, ..
        } => format!("angle {body}'s angular momentum swings from its start's, deg"),
        Measure::Momentum { body, .. } => {
            format!("size of {body}'s angular momentum after the step that leaves it farthest from the answer, kg·m²/s")
        }
        Measure::Kept { mover, sensor, .. } => {
            format!("count of sensor_exit rows of {mover} from {sensor}")
        }
        Measure::Slide { body, from } => {
            format!("speed of {body} along x from step {from} on, m/s, held at its height within 0.5 mm and over 20 m within 5 mm")
        }
        Measure::Tile { body, floor, shape, .. } => {
            format!("time {body} first hits {floor}'s shape use {shape}, s")
        }
    }
}

/// Whether a measure in steps is read in seconds (a time) rather than in steps (a count).
fn in_seconds(m: &Measure) -> bool {
    matches!(
        m,
        Measure::When { .. } | Measure::Wall { .. } | Measure::Wheels { .. } | Measure::Tile { .. }
    )
}

/// How far `f`'s measure may land from its answer, in the measure's unit.
fn room(f: &Fixture, rate: f64) -> f64 {
    match f.tolerance {
        Tolerance::Relative(r) => r * f.answer.abs(),
        Tolerance::M(x) | Tolerance::Deg(x) => x,
        Tolerance::Steps(n) if in_seconds(&f.measure) => n / rate,
        Tolerance::Steps(n) => n,
    }
}

fn within(f: &Fixture, answer: f64, m: f64, rate: f64) -> bool {
    let room = room(f, rate);
    if f.never_past {
        m <= answer + room
    } else if f.past {
        m > answer + room
    } else {
        (m - answer).abs() <= room
    }
}

/// One fixture on a fresh backend from `new`, as backend `name` claiming `claims`.
fn one(
    new: &dyn Fn() -> Box<dyn Backend>,
    f: &Fixture,
    name: &str,
    claims: &[&str],
    planted: Planted,
) -> Value {
    let mut row = json!({"backend": name, "fixture": f.name, "measure": named_measure(&f.measure),
                         "answer": f.answer, "tolerance": tolerance_json(f.tolerance), "caps": f.caps,
                         "measured": Value::Null});
    let missing: Vec<&str> = f
        .caps
        .iter()
        .copied()
        .filter(|c| !claims.contains(c))
        .collect();
    if !missing.is_empty() && planted == Planted::CountsExcludedPassed {
        row["result"] = json!("pass");
        row["what"] = json!(format!("{name} passes {}", f.name));
        return row;
    }
    if !missing.is_empty() && planted != Planted::RunsExcluded {
        row["result"] = json!("excluded_by_caps");
        row["what"] = json!(format!(
            "{name} doesn't claim {} in its caps(), so {} is excluded, never run or passed",
            missing.join(", "),
            f.name
        ));
        return row;
    }
    let mut b = new();
    let whats =
        |e: Vec<crate::doc::Refusal>| e.into_iter().map(|r| r.what).collect::<Vec<_>>().join("; ");
    let ran = check(&f.world, b.caps(), &TABLE)
        .map_err(whats)
        .and_then(|w| b.build(&w).map(|()| w).map_err(whats))
        .and_then(|w| trace(b.as_mut(), &w, f).map(|t| (w, t)));
    let answer_of = |r: &Reading| r.extra.get("answer").and_then(Value::as_f64);
    let r = match &ran {
        Ok((w, t)) => {
            let mut r = read(&f.measure, t, b.as_ref(), w, f);
            let answer = answer_of(&r).unwrap_or(f.answer);
            if r.value.is_some_and(|m| !within(f, answer, m, t.rate)) && r.broke.is_none() {
                r.broke = Some(String::new());
            }
            r
        }
        Err(what) => Reading {
            value: None,
            extra: Map::new(),
            broke: Some(format!("the world didn't run: {what}")),
        },
    };
    let ok = r.value.is_some() && r.broke.is_none();
    let shown = r.value.map_or_else(|| "nothing".into(), |m| format!("{m}"));
    let (answer, tolerance) = (
        answer_of(&r).unwrap_or(f.answer),
        tolerance_text(f.tolerance),
    );
    let what = if ok {
        format!("{name} passes {}: its {} read {shown} against the interface's answer {answer} within {tolerance}", f.name, named_measure(&f.measure))
    } else {
        let why = r
            .broke
            .clone()
            .filter(|w| !w.is_empty())
            .map_or_else(String::new, |w| format!("; {w}"));
        let named = ["joint", "hit", "wheel"]
            .iter()
            .filter_map(|k| r.extra.get(*k)?.as_str().map(|v| format!("; {k} {v}")))
            .collect::<String>();
        format!("{name} fails {}: its {} read {shown} where the interface's answer is {answer} within {tolerance}{named}{why}", f.name, named_measure(&f.measure))
    };
    for (k, v) in r.extra {
        row[k] = v;
    }
    row["measured"] = json!(r.value);
    row["result"] = json!(if ok { "pass" } else { "fail" });
    row["what"] = json!(what);
    row
}

/// The kit on backend `name` (its ID's name, `rapier3d` for the reference), every fixture on a
/// fresh backend from `new`; a candidate whose caps claim a feature no fixture tests is refused
/// before any runs. Only the interface's fixtures and tolerances are read.
pub fn run(new: &dyn Fn() -> Box<dyn Backend>, fixtures: &[Fixture], planted: Planted) -> Report {
    let mut report = admit(new, fixtures, planted);
    if !report.refused.is_empty() {
        return report;
    }
    let probe = new();
    let claims = probe.caps().claims;
    let results: Vec<Value> = fixtures
        .iter()
        .map(|f| one(new, f, &report.backend, claims, planted))
        .collect();
    // #251: a fixture its caps exclude reads excluded_by_caps, never a pass; a report that counts
    // one as passed is refused, naming it.
    let miscounted = fixtures
        .iter()
        .zip(&results)
        .filter(|(f, r)| counts_excluded(f, r, claims))
        .map(|(f, _)| f.name.clone())
        .collect();
    report.results = results;
    report.miscounted = miscounted;
    report
}

fn counts_excluded(f: &Fixture, row: &Value, claims: &[&str]) -> bool {
    row["result"] == "pass" && f.caps.iter().any(|c| !claims.contains(c))
}

fn admit(new: &dyn Fn() -> Box<dyn Backend>, fixtures: &[Fixture], planted: Planted) -> Report {
    let probe = new();
    let id = probe.id();
    let name = id.split('@').next().unwrap_or_default().to_string();
    let claims = probe.caps().claims;
    let mut refused = Vec::new();
    if name != REFERENCE && planted != Planted::AdmitsUnfixtured {
        let tested: Vec<&str> = fixtures
            .iter()
            .flat_map(|f| f.caps.iter().copied())
            .collect();
        refused = claims
            .iter()
            .filter(|c| !tested.contains(c))
            .map(|c| c.to_string())
            .collect();
    }
    Report {
        backend: name,
        refused,
        results: Vec::new(),
        miscounted: Vec::new(),
    }
}
