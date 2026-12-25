use deep_canvas::grammar::FLICKS_PER_SECOND;
use deep_canvas::ops;
use serde_json::{json, Map, Value};

use crate::assembly;
use crate::doc::{time_of, Ctx};
use crate::eval::Validity;
use crate::program::{Planted as ProgramPlanted, Program, State, TRANSFORM};
use crate::shots::At as ShotAt;

pub const KIND: &str = "film.motion";
pub const MISSED: &str = "film.motion_missed";
pub const MISSED_FIX: &str =
    "Change the motion until it reads as the brief says, or ask for the reading to change if the brief was wrong.";
pub const READS_START_AND_MIDDLE: &str = "motion_reads_start_and_middle";
pub const READS_WORLD_AXIS: &str = "motion_reads_world_axis";
pub const PLANTED: [&str; 2] = [READS_START_AND_MIDDLE, READS_WORLD_AXIS];
const MOST: usize = 64;
const STILL_U: f64 = 1e-9;
const STILL_DEG: f64 = 1e-9;
const STILL_RATIO: f64 = 1e-12;
const F: f64 = FLICKS_PER_SECOND as f64;

#[derive(Clone, Copy, Debug, PartialEq)]
enum Dir {
    Left,
    Right,
    Up,
    Down,
}

impl Dir {
    fn parse(s: &str) -> Option<Dir> {
        Some(match s {
            "left" => Dir::Left,
            "right" => Dir::Right,
            "up" => Dir::Up,
            "down" => Dir::Down,
            _ => return None,
        })
    }

    fn name(self) -> &'static str {
        match self {
            Dir::Left => "left",
            Dir::Right => "right",
            Dir::Up => "up",
            Dir::Down => "down",
        }
    }

    fn along(self, d: [f64; 2]) -> f64 {
        match self {
            Dir::Right => d[0],
            Dir::Left => -d[0],
            Dir::Down => d[1],
            Dir::Up => -d[1],
        }
    }

    fn of(d: [f64; 2]) -> Option<Dir> {
        if d[0].abs().max(d[1].abs()) <= STILL_U {
            None
        } else if d[0].abs() >= d[1].abs() {
            Some(if d[0] > 0.0 { Dir::Right } else { Dir::Left })
        } else {
            Some(if d[1] > 0.0 { Dir::Down } else { Dir::Up })
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
enum What {
    Moves(Dir),
    Toward(String),
    Away(String),
    Turns(bool),
    Grows,
    Shrinks,
}

#[derive(Clone, Debug)]
struct Reading {
    of: String,
    what: What,
    by: Option<[f64; 2]>,
    stated: Value,
}

#[derive(Clone, Debug)]
enum Expect {
    One(Reading),
    Order {
        a: Box<Reading>,
        b: Box<Reading>,
        rel: Rel,
        stated: Value,
    },
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Rel {
    Before,
    While,
    After,
}

fn refusal(path: String, why: &str) -> Value {
    json!({"code": "bad_input", "path": path, "why": why})
}

fn range(v: Option<&Value>, path: &str) -> Result<Option<[f64; 2]>, Value> {
    let Some(v) = v else { return Ok(None) };
    let pair = v.as_array().map(Vec::as_slice);
    match pair {
        Some([lo, hi]) => match (lo.as_f64(), hi.as_f64()) {
            (Some(lo), Some(hi)) if lo.is_finite() && hi.is_finite() && lo <= hi => {
                Ok(Some([lo, hi]))
            }
            _ => Err(refusal(path.into(), "a range [min, max]")),
        },
        _ => Err(refusal(path.into(), "a range [min, max]")),
    }
}

fn reading(r: &Value, of: Option<&str>, path: &str) -> Result<Reading, Value> {
    let of = r
        .get("of")
        .and_then(Value::as_str)
        .or(of)
        .ok_or_else(|| refusal(format!("{path}/of"), "the item the reading is of"))?
        .to_string();
    let named = |k: &str| r.get(k).filter(|v| v.is_object());
    let (key, body) = ["moves", "turns", "grows", "shrinks"]
        .iter()
        .find_map(|k| named(k).map(|b| (*k, b)))
        .ok_or_else(|| refusal(path.into(), "one of moves, turns, grows, shrinks or order"))?;
    let sub = format!("{path}/{key}");
    let what = match key {
        "moves" => {
            let text = |k: &str| body.get(k).and_then(Value::as_str).map(str::to_string);
            match (body.get("dir"), text("toward"), text("away")) {
                (Some(d), None, None) => What::Moves(
                    d.as_str()
                        .and_then(Dir::parse)
                        .ok_or_else(|| refusal(format!("{sub}/dir"), "left, right, up or down"))?,
                ),
                (None, Some(id), None) => What::Toward(id),
                (None, None, Some(id)) => What::Away(id),
                _ => return Err(refusal(sub, "one of dir, toward or away")),
            }
        }
        "turns" => match body.get("dir").and_then(Value::as_str) {
            Some("cw") => What::Turns(true),
            Some("ccw") => What::Turns(false),
            _ => return Err(refusal(format!("{sub}/dir"), "cw or ccw")),
        },
        "grows" => What::Grows,
        _ => What::Shrinks,
    };
    Ok(Reading {
        of,
        what,
        by: range(body.get("by"), &format!("{sub}/by"))?,
        stated: r.clone(),
    })
}

fn expects(input: &Value) -> Result<Vec<Expect>, Value> {
    let of = input.get("of").and_then(Value::as_str);
    let list = input.get("expect").and_then(Value::as_array);
    let list = list
        .filter(|l| (1..=MOST).contains(&l.len()))
        .ok_or_else(|| refusal("expect".into(), "1 to 64 readings"))?;
    let mut out = Vec::new();
    for (k, r) in list.iter().enumerate() {
        let path = format!("expect/{k}");
        let Some(order) = r.get("order") else {
            out.push(Expect::One(reading(r, of, &path)?));
            continue;
        };
        let rel = match order.get("rel").and_then(Value::as_str) {
            Some("before") => Rel::Before,
            Some("while") => Rel::While,
            Some("after") => Rel::After,
            _ => {
                return Err(refusal(
                    format!("{path}/order/rel"),
                    "before, while or after",
                ))
            }
        };
        let side = |s: &str| {
            let v = order
                .get(s)
                .ok_or_else(|| refusal(format!("{path}/order/{s}"), "a reading"))?;
            reading(v, of, &format!("{path}/order/{s}"))
        };
        out.push(Expect::Order {
            a: Box::new(side("a")?),
            b: Box::new(side("b")?),
            rel,
            stated: r.clone(),
        });
    }
    Ok(out)
}

struct Body {
    slot: usize,
    centre: [f64; 3],
    flat: bool,
}

struct View<'a> {
    program: &'a Program,
    doc: &'a Value,
    camera: Option<usize>,
    world_axis: bool,
}

#[derive(Clone, Debug)]
struct Seen {
    screen: [f64; 2],
    angle: f64,
    size: f64,
    shot: Option<String>,
    unknown: bool,
}

impl View<'_> {
    fn body(&self, id: &str) -> Option<Body> {
        let i = self.program.items.iter().position(|x| x == id)?;
        let item = self.doc.get("items")?.get(id)?;
        let e = crate::anchored::extent(id, item, None).unwrap_or([[0.0; 3]; 2]);
        let pivot = item.pointer("/at/pivot").and_then(Value::as_array);
        let p = |k: usize| {
            pivot
                .and_then(|p| p.get(k))
                .and_then(Value::as_f64)
                .unwrap_or(0.0)
        };
        let mid = |k: usize| (e[0][k] + e[1][k]) / 2.0 - p(k);
        let flat = !matches!(
            item.get("kind").and_then(Value::as_str),
            Some("mark.box@1" | "mark.cylinder@1" | "mark.sphere@1")
        );
        Some(Body {
            slot: i * TRANSFORM,
            centre: [mid(0), mid(1), mid(2)],
            flat,
        })
    }

    fn frame(&self, state: &State, t: i64) -> Option<Frame> {
        let plan = self.program.shots.as_deref()?;
        let t = self.program.shot_position(t);
        let cam = plan.showing(self.doc, self.camera?, t);
        let keyed = |c: usize| plan.keyed_pose(c, self.program, state);
        let shown = plan.shown(
            cam,
            t,
            &ShotAt {
                reduced: false,
                planted: ProgramPlanted::None,
                indexed: None,
                keyed: &keyed,
            },
        );
        Some(Frame {
            projector: shown.pose.projector(plan.size),
            flat: shown.pose.flat,
            shot: shown.shot.map(|i| plan.shots[i].id.clone()),
        })
    }

    fn seen(&self, state: &State, frame: Option<&Frame>, b: &Body) -> Seen {
        let s = &state.slots[b.slot..b.slot + TRANSFORM];
        let pos = [s[0], s[1], s[2]];
        let m = assembly::local_of(pos, [s[3], s[4], s[5]], [s[6], s[7], s[8]], [1.0; 3]);
        let world = assembly::apply(&m, b.centre);
        let size = if b.flat {
            ops::sqrt((s[6] * s[7]).abs())
        } else {
            ops::cbrt((s[6] * s[7] * s[8]).abs())
        };
        let mut seen = Seen {
            screen: [world[0], world[1]],
            angle: s[5],
            size,
            shot: frame.and_then(|f| f.shot.clone()),
            unknown: false,
        };
        let Some(frame) = frame.filter(|_| !self.world_axis) else {
            return seen;
        };
        let ahead = assembly::apply(&m, [b.centre[0] + 1.0, b.centre[1], b.centre[2]]);
        match (
            frame.projector.project(world),
            frame.projector.project(ahead),
        ) {
            (Some(c), Some(a)) => {
                seen.screen = [c.x, c.y];
                if !(b.flat && frame.flat) {
                    seen.angle = ops::deg(ops::atan2(a.y - c.y, a.x - c.x));
                }
            }
            _ => seen.unknown = true,
        }
        seen
    }
}

struct Frame {
    projector: deep_canvas::camera::Projector,
    flat: bool,
    shot: Option<String>,
}

fn turn(from: f64, to: f64) -> f64 {
    let d = (to - from) % 360.0;
    if d > 180.0 {
        d - 360.0
    } else if d <= -180.0 {
        d + 360.0
    } else {
        d
    }
}

struct Track {
    seen: Vec<Seen>,
}

impl Track {
    fn angles(&self) -> Vec<f64> {
        let mut out: Vec<f64> = Vec::with_capacity(self.seen.len());
        for s in &self.seen {
            let next = match out.last() {
                Some(&a) => a + turn(a, s.angle),
                None => s.angle,
            };
            out.push(next);
        }
        out
    }
}

fn value(r: &Reading, own: &Seen, other: Option<&Seen>, angle: f64) -> Vec<f64> {
    match &r.what {
        What::Moves(_) => own.screen.to_vec(),
        What::Toward(_) | What::Away(_) => {
            let o = other.map_or(own.screen, |o| o.screen);
            vec![ops::hypot(own.screen[0] - o[0], own.screen[1] - o[1])]
        }
        What::Turns(_) => vec![angle],
        What::Grows | What::Shrinks => vec![own.size],
    }
}

fn secs(t: i64) -> f64 {
    t as f64 / F
}

pub struct Read {
    pub results: Vec<Value>,
    pub issues: Vec<Value>,
    pub unknown: bool,
}

struct Reader<'a> {
    view: View<'a>,
    state: State,
    times: Vec<i64>,
    tracks: std::collections::BTreeMap<String, (Body, Track)>,
    planted: Option<&'a str>,
}

impl Reader<'_> {
    fn load(&mut self, ids: &[String], over: (i64, i64)) -> Result<(), Value> {
        let mut bodies = Vec::new();
        for id in ids {
            if bodies.iter().any(|(x, _): &(String, Body)| x == id) {
                continue;
            }
            let b = self
                .view
                .body(id)
                .ok_or_else(|| json!({"code": "ref_unresolved", "id": id}))?;
            bodies.push((id.clone(), b));
        }
        if self.planted != Some(READS_START_AND_MIDDLE) {
            let keys = bodies
                .iter()
                .flat_map(|(_, b)| b.slot..b.slot + TRANSFORM)
                .flat_map(|s| self.view.program.slot_key_times(s))
                .filter(|t| (over.0..=over.1).contains(t));
            self.times.extend(keys);
            self.times.sort_unstable();
            self.times.dedup();
        }
        let mut seen: Vec<Vec<Seen>> = vec![Vec::with_capacity(self.times.len()); bodies.len()];
        for &t in &self.times {
            self.view
                .program
                .evaluate(t, Validity::Full, &mut self.state);
            let frame = self.view.frame(&self.state, t);
            for (k, (_, b)) in bodies.iter().enumerate() {
                seen[k].push(self.view.seen(&self.state, frame.as_ref(), b));
            }
        }
        for ((id, b), seen) in bodies.into_iter().zip(seen) {
            self.tracks.insert(id, (b, Track { seen }));
        }
        Ok(())
    }

    fn at(&mut self, r: &Reading, t: i64, reference: f64) -> Vec<f64> {
        self.view
            .program
            .evaluate(t, Validity::Full, &mut self.state);
        let frame = self.view.frame(&self.state, t);
        let (b, _) = &self.tracks[&r.of];
        let own = self.view.seen(&self.state, frame.as_ref(), b);
        let other = match &r.what {
            What::Toward(id) | What::Away(id) => {
                let (o, _) = &self.tracks[id];
                Some(self.view.seen(&self.state, frame.as_ref(), o))
            }
            _ => None,
        };
        let angle = reference + turn(reference, own.angle);
        value(r, &own, other.as_ref(), angle)
    }

    fn edge(&mut self, r: &Reading, span: (i64, i64), at: &[f64], start: bool) -> i64 {
        let (mut lo, mut hi) = span;
        let reference = at[0];
        let near = if start { lo + 1 } else { hi - 1 };
        if hi - lo > 1 && self.at(r, near, reference) != at {
            return if start { lo } else { hi };
        }
        while hi - lo > 1 {
            let m = lo + (hi - lo) / 2;
            let same = self.at(r, m, reference) == at;
            if same == start {
                lo = m;
            } else {
                hi = m;
            }
        }
        if start {
            lo
        } else {
            hi
        }
    }

    fn read_one(&mut self, r: &Reading) -> Value {
        let (_, own) = &self.tracks[&r.of];
        let other = match &r.what {
            What::Toward(id) | What::Away(id) => Some(&self.tracks[id].1),
            _ => None,
        };
        let angles = own.angles();
        let n = self.times.len();
        let values: Vec<Vec<f64>> = (0..n)
            .map(|k| value(r, &own.seen[k], other.map(|o| &o.seen[k]), angles[k]))
            .collect();
        let unknown = own
            .seen
            .iter()
            .chain(other.iter().flat_map(|o| &o.seen))
            .any(|s| s.unknown);
        let shot = own.seen.iter().find_map(|s| s.shot.clone());
        let first_change = (1..n).find(|&k| values[k] != values[0]);
        let last_change = (0..n - 1).rev().find(|&k| values[k] != values[n - 1]);
        let stretch = match (first_change, last_change) {
            (Some(_), Some(_)) if self.planted == Some(READS_START_AND_MIDDLE) => {
                Some((self.times[0], self.times[n - 1]))
            }
            (Some(f), Some(l)) => {
                let (first, last) = (values[0].clone(), values[n - 1].clone());
                let s = self.edge(r, (self.times[f - 1], self.times[f]), &first, true);
                let e = self.edge(r, (self.times[l], self.times[l + 1]), &last, false);
                Some((s, e))
            }
            _ => None,
        };
        let (v0, vn) = (&values[0], &values[n - 1]);
        let within = |x: f64| r.by.is_none_or(|[lo, hi]| (lo..=hi).contains(&x));
        let mut peak = Value::Null;
        let (held, actual) = match &r.what {
            What::Moves(dir) => {
                let d = [vn[0] - v0[0], vn[1] - v0[1]];
                let far = values.iter().map(|v| [v[0] - v0[0], v[1] - v0[1]]).fold(
                    [0.0, 0.0],
                    |a: [f64; 2], x| {
                        if ops::hypot(x[0], x[1]) > ops::hypot(a[0], a[1]) {
                            x
                        } else {
                            a
                        }
                    },
                );
                peak = json!({"moves": Dir::of(far).map_or("none", Dir::name), "by": ops::hypot(far[0], far[1])});
                let along = dir.along(d);
                let actual = match Dir::of(d) {
                    Some(seen) => json!({"moves": seen.name(), "by": seen.along(d), "net": d}),
                    None => json!({"moves": "none", "by": 0.0, "net": d}),
                };
                (
                    Dir::of(d) == Some(*dir) && along > STILL_U && within(along),
                    actual,
                )
            }
            What::Toward(id) | What::Away(id) => {
                let (from, to) = (v0[0], vn[0]);
                let toward = matches!(r.what, What::Toward(_));
                let held = if toward { to < from } else { to > from };
                let word = if to == from {
                    "none"
                } else if to < from {
                    "toward"
                } else {
                    "away"
                };
                (
                    held && within((to - from).abs()),
                    json!({"moves": word, "of": id, "from": from, "to": to}),
                )
            }
            What::Turns(cw) => {
                let net = vn[0] - v0[0];
                let far = values.iter().map(|v| v[0] - v0[0]).fold(0.0, |a: f64, x| {
                    if x.abs() > a.abs() {
                        x
                    } else {
                        a
                    }
                });
                let side = if far.abs() <= STILL_DEG {
                    "none"
                } else if far > 0.0 {
                    "cw"
                } else {
                    "ccw"
                };
                peak = json!({"turns": side, "by": far.abs()});
                let along = if *cw { net } else { -net };
                let word = if net.abs() <= STILL_DEG {
                    "none"
                } else if net > 0.0 {
                    "cw"
                } else {
                    "ccw"
                };
                (
                    along > STILL_DEG && within(along),
                    json!({"turns": word, "by": net.abs()}),
                )
            }
            What::Grows | What::Shrinks => {
                let ratio = vn[0] / v0[0];
                let grows = matches!(r.what, What::Grows);
                let held = ratio.is_finite()
                    && if grows {
                        ratio > 1.0 + STILL_RATIO
                    } else {
                        ratio < 1.0 - STILL_RATIO
                    }
                    && within(ratio);
                let word = if !ratio.is_finite() || (ratio - 1.0).abs() <= STILL_RATIO {
                    "none"
                } else if ratio > 1.0 {
                    "grows"
                } else {
                    "shrinks"
                };
                (held, json!({"size": word, "by": ratio}))
            }
        };
        json!({
            "of": r.of, "reading": r.stated,
            "stretch": stretch.map(|(s, e)| json!([secs(s), secs(e)])),
            "shot": shot, "actual": actual, "peak": peak,
            "held": if unknown { json!("unknown") } else { json!(held) },
        })
    }
}

fn stated_over(input: &Value, ctx: &Ctx) -> Result<(i64, i64), Value> {
    let over = input
        .get("over")
        .and_then(Value::as_array)
        .map(Vec::as_slice);
    let Some([a, b]) = over else {
        return Err(refusal("over".into(), "two times or markers"));
    };
    let t = |v: &Value, k: usize| {
        time_of(Some(v), ctx, &format!("over/{k}"))
            .map_err(|r| json!({"code": r.code, "path": r.path}))
    };
    let (a, b) = (t(a, 0)?, t(b, 1)?);
    if b <= a {
        return Err(refusal("over".into(), "a span that ends after it starts"));
    }
    Ok((a, b))
}

fn frames(a: i64, b: i64, rate: (u32, u32)) -> Vec<i64> {
    let (p, q) = (i128::from(rate.0.max(1)), i128::from(rate.1.max(1)));
    let fl = i128::from(FLICKS_PER_SECOND);
    let mut k = (i128::from(a) * p).div_euclid(fl * q);
    let mut out = vec![a];
    loop {
        let t = (k * fl * q / p) as i64;
        if t >= b {
            break;
        }
        if t > a {
            out.push(t);
        }
        k += 1;
    }
    out.push(b);
    out
}

fn missed(r: &Reading, path: &str, row: &Value) -> Value {
    let a = &row["actual"];
    let what = match &r.what {
        What::Moves(d) => format!(
            "{} was to move {} but moved {} by {}, at most {} {}",
            r.of,
            d.name(),
            a["moves"].as_str().unwrap_or("none"),
            a["by"],
            row["peak"]["moves"].as_str().unwrap_or("none"),
            row["peak"]["by"]
        ),
        What::Toward(id) | What::Away(id) => format!(
            "{} was to move {} {id} but its distance went from {} to {}",
            r.of,
            if matches!(r.what, What::Toward(_)) {
                "toward"
            } else {
                "away from"
            },
            a["from"],
            a["to"]
        ),
        What::Turns(cw) => format!(
            "{} was to turn {} but turned {} by {}°",
            r.of,
            if *cw { "cw" } else { "ccw" },
            a["turns"].as_str().unwrap_or("none"),
            a["by"]
        ),
        What::Grows | What::Shrinks => format!(
            "{} was to {} but its size went by {}",
            r.of,
            if matches!(r.what, What::Grows) {
                "grow"
            } else {
                "shrink"
            },
            a["by"]
        ),
    };
    let mut ids = vec![r.of.clone()];
    if let What::Toward(id) | What::Away(id) = &r.what {
        ids.push(id.clone());
    }
    json!({
        "check": KIND, "code": MISSED, "severity": "error", "ids": ids, "path": path,
        "reading": r.stated, "actual": a, "shot": row["shot"], "what": what, "fix": MISSED_FIX,
    })
}

fn ordered(a: &Reading, b: &Reading, rel: Rel, ra: &Value, rb: &Value) -> (bool, Value) {
    let span = |r: &Value| -> Option<[f64; 2]> {
        let s = r["stretch"].as_array()?;
        Some([s.first()?.as_f64()?, s.get(1)?.as_f64()?])
    };
    let (Some(x), Some(y)) = (span(ra), span(rb)) else {
        let still: Vec<&str> = [(a, ra), (b, rb)]
            .iter()
            .filter(|(_, r)| r["stretch"].is_null())
            .map(|(x, _)| x.of.as_str())
            .collect();
        return (false, json!({"still": still}));
    };
    let overlap = (x[1].min(y[1]) - x[0].max(y[0])).max(0.0);
    let held = match rel {
        Rel::Before => x[1] <= y[0],
        Rel::After => x[0] >= y[1],
        Rel::While => x[0] < y[1] && y[0] < x[1],
    };
    let actual = if overlap > 0.0 {
        json!({"rel": "while", "overlap": overlap, "a": x, "b": y})
    } else if x[1] <= y[0] {
        json!({"rel": "before", "gap": y[0] - x[1], "a": x, "b": y})
    } else {
        json!({"rel": "after", "gap": x[0] - y[1], "a": x, "b": y})
    };
    (held, actual)
}

pub fn read(
    doc: &Value,
    program: &Program,
    input: &Value,
    planted: Option<&str>,
) -> Result<Read, Value> {
    let list = expects(input)?;
    let empty = Map::new();
    let map = doc.as_object().unwrap_or(&empty);
    let ctx = Ctx::timeline(map, program.motion.frame_rate)
        .map_err(|r| json!({"code": r.code, "path": r.path}))?;
    let over = stated_over(input, &ctx)?;
    let camera = program
        .shots
        .as_deref()
        .zip(doc.get("camera").and_then(Value::as_str))
        .and_then(|(plan, id)| plan.camera(id));
    let times = match planted {
        Some(READS_START_AND_MIDDLE) => vec![over.0, over.0 + (over.1 - over.0) / 2],
        _ => frames(over.0, over.1, program.motion.frame_rate),
    };
    let mut reader = Reader {
        view: View {
            program,
            doc,
            camera,
            world_axis: planted == Some(READS_WORLD_AXIS),
        },
        state: program.state(),
        times,
        tracks: Default::default(),
        planted,
    };
    let mut ids = Vec::new();
    for e in &list {
        let readings = match e {
            Expect::One(r) => vec![r],
            Expect::Order { a, b, .. } => vec![a.as_ref(), b.as_ref()],
        };
        for r in readings {
            ids.push(r.of.clone());
            if let What::Toward(id) | What::Away(id) = &r.what {
                ids.push(id.clone());
            }
        }
    }
    reader.load(&ids, over).map_err(|mut why| {
        why["path"] = json!("of");
        why
    })?;
    let mut out = Read {
        results: Vec::new(),
        issues: Vec::new(),
        unknown: false,
    };
    for (k, e) in list.iter().enumerate() {
        let path = format!("expect/{k}");
        match e {
            Expect::One(r) => {
                let row = reader.read_one(r);
                if row["held"] == "unknown" {
                    out.unknown = true;
                } else if row["held"] == false {
                    out.issues.push(missed(r, &path, &row));
                }
                out.results.push(row);
            }
            Expect::Order { a, b, rel, stated } => {
                let ra = reader.read_one(a);
                let rb = reader.read_one(b);
                let (in_order, actual) = ordered(a, b, *rel, &ra, &rb);
                let unknown = ra["held"] == "unknown" || rb["held"] == "unknown";
                out.unknown |= unknown;
                let rel_name = stated["order"]["rel"].as_str().unwrap_or_default();
                for (r, row, side) in [(a, &ra, "a"), (b, &rb, "b")] {
                    if row["held"] == false {
                        out.issues
                            .push(missed(r, &format!("{path}/order/{side}"), row));
                    }
                }
                let held = in_order && ra["held"] == true && rb["held"] == true;
                if !in_order && !unknown {
                    let what = match actual.get("overlap") {
                        Some(o) => format!(
                            "{} was to move {rel_name} {} but the two overlap by {o} s",
                            a.of, b.of
                        ),
                        None => format!(
                            "{} was to move {rel_name} {} but it moved {}",
                            a.of,
                            b.of,
                            actual["rel"].as_str().unwrap_or("not at all")
                        ),
                    };
                    out.issues.push(json!({
                        "check": KIND, "code": MISSED, "severity": "error", "ids": [a.of, b.of],
                        "path": path, "reading": stated, "actual": actual, "what": what, "fix": MISSED_FIX,
                    }));
                }
                out.results.push(json!({
                    "reading": stated, "a": ra, "b": rb, "actual": actual,
                    "held": if unknown { json!("unknown") } else { json!(held) },
                }));
            }
        }
    }
    Ok(out)
}

pub fn issues(lowered: &Value, input: &Value) -> Vec<(String, deep_canvas::registry::Raised)> {
    let Some(doc) = lowered.as_object() else {
        return Vec::new();
    };
    let Ok(program) = Program::compile(doc) else {
        return Vec::new();
    };
    let found = read(lowered, &program, input, None).map(|r| r.issues);
    let raised = |i: Value| {
        let text = |name: &str| i[name].as_str().unwrap_or_default().to_string();
        let raised = deep_canvas::registry::Raised {
            actual: None,
            code: MISSED,
            severity: "error",
            path: text("path"),
            what: text("what"),
            fix_ops: None,
        };
        (i["ids"][0].as_str().unwrap_or_default().to_string(), raised)
    };
    found.unwrap_or_default().into_iter().map(raised).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn film(channels: Value) -> Value {
        json!({
            "format": 1, "profile": "film", "title": "Readings", "description": "A square read over a span.",
            "size": [1920, 1080], "transport": {"frame_rate": "24/1", "span": "4s"},
            "items": {
                "sq": {"id": "sq", "name": "sq", "order": "a0", "kind": "rect@1",
                       "params": {"box": [-20, -20, 40, 40]}, "at": {"pos": [960, 540, 0]}},
                "door": {"id": "door", "name": "door", "order": "a1", "kind": "rect@1",
                         "params": {"box": [-40, -100, 80, 200]}, "at": {"pos": [1500, 540, 0]}},
            },
            "channels": channels,
        })
    }

    fn keyed(target: &str, kind: &str, keys: &[(i64, Value)]) -> Value {
        let n = keys.len();
        let keys: Map<String, Value> = keys
            .iter()
            .enumerate()
            .map(|(k, (t, v))| {
                let interp = if k + 1 == n { "hold" } else { "linear" };
                (
                    format!("k{k}"),
                    json!({"t": t, "value": v, "interp": interp}),
                )
            })
            .collect();
        json!({"target": target, "type": kind, "keys": keys})
    }

    fn read_doc(doc: &Value, expect: Value) -> Result<Read, Value> {
        let program = Program::compile(doc.as_object().expect("a document")).expect("compiles");
        let input = json!({"kind": KIND, "of": "sq", "over": ["0s", "4s"], "expect": [expect]});
        read(doc, &program, &input, None)
    }

    struct Seeds(u64);

    impl Seeds {
        fn next(&mut self) -> f64 {
            self.0 ^= self.0 << 13;
            self.0 ^= self.0 >> 7;
            self.0 ^= self.0 << 17;
            (self.0 >> 11) as f64 / (1u64 << 53) as f64
        }

        fn flicks(&mut self, lo: f64, hi: f64) -> i64 {
            ((lo + (hi - lo) * self.next()) * F) as i64
        }
    }

    #[test]
    fn a_straight_move_reads_its_net_and_its_stretch_to_the_flick_whatever_its_times() {
        let mut seeds = Seeds(0x3266_0001);
        for _ in 0..40 {
            let (dx, dy) = ((seeds.next() - 0.5) * 2000.0, (seeds.next() - 0.5) * 2000.0);
            let (a, b) = (seeds.flicks(0.1, 1.5), seeds.flicks(2.0, 3.9));
            let path = keyed(
                "items/sq/at/pos",
                "vec3",
                &[
                    (a, json!([960, 540, 0])),
                    (b, json!([960.0 + dx, 540.0 + dy, 0.0])),
                ],
            );
            let doc = film(json!({"walk": path}));
            let dir = Dir::of([dx, dy]).expect("a move");
            let along = dir.along([dx, dy]);
            let r = read_doc(&doc, json!({"moves": {"dir": dir.name()}})).expect("a reading");
            let row = &r.results[0];
            assert_eq!(row["held"], true, "{row}");
            assert_eq!(row["stretch"], json!([secs(a), secs(b)]), "{row}");
            let by = row["actual"]["by"].as_f64().expect("by");
            assert!((by - along).abs() <= 1e-9 * along.abs().max(1.0), "{row}");
            let other = match dir {
                Dir::Left => Dir::Right,
                Dir::Right => Dir::Left,
                Dir::Up => Dir::Down,
                Dir::Down => Dir::Up,
            };
            let missed =
                read_doc(&doc, json!({"moves": {"dir": other.name()}})).expect("a reading");
            assert_eq!(
                missed.issues[0]["actual"]["moves"],
                dir.name(),
                "{:?}",
                missed.issues
            );
        }
    }

    #[test]
    fn a_move_holds_only_its_larger_direction_whatever_its_slant() {
        let mut seeds = Seeds(0x3266_0003);
        for _ in 0..40 {
            let (dx, dy) = ((seeds.next() - 0.5) * 2000.0, (seeds.next() - 0.5) * 2000.0);
            let path = keyed(
                "items/sq/at/pos",
                "vec3",
                &[
                    (0, json!([960, 540, 0])),
                    (FLICKS_PER_SECOND, json!([960.0 + dx, 540.0 + dy, 0.0])),
                ],
            );
            let doc = film(json!({"walk": path}));
            let seen = Dir::of([dx, dy]).expect("a move");
            for dir in [Dir::Left, Dir::Right, Dir::Up, Dir::Down] {
                let r = read_doc(&doc, json!({"moves": {"dir": dir.name()}})).expect("a reading");
                assert_eq!(
                    r.results[0]["held"],
                    dir == seen,
                    "{dx},{dy} {}: {:?}",
                    dir.name(),
                    r.results
                );
            }
        }
    }

    #[test]
    fn an_order_whose_own_reading_misses_does_not_hold() {
        let doc = film(json!({
            "sq": keyed("items/sq/at/pos", "vec3", &[(0, json!([960, 540, 0])), (FLICKS_PER_SECOND, json!([1160, 540, 0]))]),
            "door": keyed("items/door/at/pos", "vec3", &[(FLICKS_PER_SECOND * 2, json!([1500, 540, 0])), (FLICKS_PER_SECOND * 3, json!([1300, 540, 0]))]),
        }));
        let order = |a: &str| json!({"order": {"a": {"of": "sq", "moves": {"dir": a}}, "b": {"of": "door", "moves": {"dir": "left"}}, "rel": "before"}});
        let r = read_doc(&doc, order("right")).expect("a reading");
        assert_eq!(r.results[0]["held"], true, "{:?}", r.results);
        let r = read_doc(&doc, order("left")).expect("a reading");
        assert_eq!(r.results[0]["held"], false, "{:?}", r.results);
        assert_eq!(r.issues[0]["actual"]["moves"], "right", "{:?}", r.issues);
    }

    #[test]
    fn a_turn_past_half_a_circle_reads_the_whole_turn_in_its_direction() {
        let mut seeds = Seeds(0x3266_0002);
        for _ in 0..40 {
            let deg = (seeds.next() - 0.5) * 1440.0;
            let mut turn = keyed(
                "items/sq/at/rot/2",
                "angle",
                &[(0, json!(0)), (FLICKS_PER_SECOND * 2, json!(deg))],
            );
            turn["space"] = json!("absolute");
            let doc = film(json!({"turn": turn}));
            let cw = deg > 0.0;
            let dir = if cw { "cw" } else { "ccw" };
            let r = read_doc(&doc, json!({"turns": {"dir": dir}})).expect("a reading");
            let row = &r.results[0];
            assert_eq!(row["held"], true, "{deg}: {row}");
            let by = row["actual"]["by"].as_f64().expect("by");
            assert!((by - deg.abs()).abs() <= 1e-6, "{deg}: {row}");
        }
    }

    #[test]
    fn a_scale_down_reads_shrinks_by_its_ratio_and_a_walk_off_reads_away() {
        let shrink = keyed(
            "items/sq/at/scale",
            "vec3",
            &[
                (0, json!([2, 2, 1])),
                (FLICKS_PER_SECOND, json!([0.5, 0.5, 1])),
            ],
        );
        let shrunk = film(json!({"s": shrink}));
        let r = read_doc(&shrunk, json!({"shrinks": {"by": [0.25, 0.25]}})).expect("a reading");
        assert_eq!(r.results[0]["held"], true, "{:?}", r.results);
        let grown = read_doc(&shrunk, json!({"grows": {}})).expect("a reading");
        assert_eq!(
            grown.issues[0]["actual"]["size"], "shrinks",
            "{:?}",
            grown.issues
        );
        let walk = keyed(
            "items/sq/at/pos",
            "vec3",
            &[
                (0, json!([1300, 540, 0])),
                (FLICKS_PER_SECOND, json!([1000, 540, 0])),
            ],
        );
        let r = read_doc(
            &film(json!({"w": walk})),
            json!({"moves": {"away": "door"}}),
        )
        .expect("a reading");
        assert_eq!(r.results[0]["held"], true, "{:?}", r.results);
        assert_eq!(r.results[0]["actual"]["from"], 200.0, "{:?}", r.results);
        assert_eq!(r.results[0]["actual"]["to"], 500.0, "{:?}", r.results);
    }

    #[test]
    fn an_item_that_never_moves_has_no_stretch_and_reads_no_move() {
        let r = read_doc(&film(json!({})), json!({"moves": {"dir": "right"}})).expect("a reading");
        assert_eq!(r.results[0]["stretch"], Value::Null, "{:?}", r.results);
        assert_eq!(r.issues[0]["actual"]["moves"], "none", "{:?}", r.issues);
    }

    #[test]
    fn an_input_the_check_cant_read_is_refused_by_its_path() {
        let doc = film(json!({}));
        let path = |e: Value| {
            read_doc(&doc, e)
                .err()
                .map(|w| (w["code"].clone(), w["path"].clone()))
        };
        let bad = json!("bad_input");
        assert_eq!(
            path(json!({"moves": {"dir": "north"}})),
            Some((bad.clone(), json!("expect/0/moves/dir")))
        );
        assert_eq!(
            path(json!({"turns": {"dir": "cw", "by": [90]}})),
            Some((bad.clone(), json!("expect/0/turns/by")))
        );
        assert_eq!(
            path(json!({"spins": {}})),
            Some((bad.clone(), json!("expect/0")))
        );
        assert_eq!(
            path(json!({"order": {"a": {"moves": {"dir": "up"}}, "rel": "after"}})),
            Some((bad, json!("expect/0/order/b")))
        );
        assert_eq!(
            path(json!({"of": "ghost", "moves": {"dir": "up"}})),
            Some((json!("ref_unresolved"), json!("of")))
        );
        let program = Program::compile(doc.as_object().expect("a document")).expect("compiles");
        let backwards = json!({"of": "sq", "over": ["2s", "1s"], "expect": [{"grows": {}}]});
        let why = read(&doc, &program, &backwards, None)
            .err()
            .expect("a refusal");
        assert_eq!(why["path"], "over", "{why}");
    }
}
