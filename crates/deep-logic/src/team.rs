use deep_canvas_sandbox::layouts;
use deep_sandbox_wasmtime::layouts::Judged;
use serde_json::{json, Map, Value};

use crate::bad;
use crate::behave::put;
use crate::pages::judged;
use crate::piece::{Item, Ty};
use crate::seeded::{Ran, Seeded};
use crate::world::World;

const HEAD: usize = 144;
const SLOT: usize = 80;
const FLICKS: f64 = 705_600_000.0;
const ARRAYS: [(&str, Ty, Option<u32>); 7] = [
    ("pos", Ty::Vec3, None),
    ("side", Ty::I32, None),
    ("alive", Ty::I32, None),
    ("ball", Ty::Vec3, Some(1)),
    ("holder", Ty::I32, Some(1)),
    ("event", Ty::I32, Some(8)),
    ("call", Ty::I32, Some(1)),
];

const GOAL: i64 = 1;
const THROW_IN: i64 = 2;
const CORNER: i64 = 3;
const GOAL_KICK: i64 = 4;
const OFFSIDE: i64 = 5;
const FOUL: i64 = 6;
const PERIOD: i64 = 7;

const PASS: i64 = 1;
const SHOT: i64 = 2;
const TOUCH: i64 = 3;
const TACKLE: i64 = 4;
const RESTART: i64 = 5;

struct Rules {
    half: [f64; 2],
    goal: [f64; 2],
    radius: f64,
    offside: bool,
    ends: Vec<i64>,
}

struct Frame {
    ahead: Vec<f64>,
    side: Vec<i64>,
    alive: Vec<bool>,
    ball: [f64; 3],
    holder: Option<usize>,
    events: Vec<Event>,
    call: i64,
}

struct Event {
    kind: i64,
    unit: usize,
    other: Option<usize>,
}

struct Referee<'a> {
    rules: &'a Rules,
    period: usize,
    dead: bool,
    to: i64,
    last: Option<usize>,
    holder: Option<usize>,
    free: bool,
    pass: i64,
    flagged: Vec<usize>,
    ball: Option<[f64; 3]>,
}

impl Rules {
    fn read(bytes: &[u8], rate: f64) -> Result<Rules, String> {
        let layout = layouts::named("team.rules@1").expect("team.rules@1 is first-party");
        match judged(&layout, bytes)? {
            Judged::Valid => {}
            Judged::Bad(o) => {
                let field = (layout.field)(bytes, o.max(0) as u64);
                return Err(format!("team.rules@1 refuses it at offset {o}, {field}"));
            }
            Judged::Trap(t) => return Err(format!("team.rules@1's validator trapped on it: {t}")),
        }
        let int = |at: usize| u32::from_le_bytes(bytes[at..at + 4].try_into().expect("4 bytes"));
        let num = |at: usize| f64::from_le_bytes(bytes[at..at + 8].try_into().expect("8 bytes"));
        debug_assert_eq!(bytes.len(), HEAD + SLOT * int(8) as usize);
        let mut sum = 0.0;
        let ends = (0..int(16) as usize)
            .map(|p| {
                sum += num(112 + 8 * p);
                (rate * sum).round() as i64
            })
            .collect();
        Ok(Rules {
            half: [num(24) / 2.0, num(32) / 2.0],
            goal: [num(40), num(48)],
            radius: num(56),
            offside: int(12) == 1,
            ends,
        })
    }
}

impl Frame {
    fn read(world: &World, at: usize, names: &Map<String, Value>) -> Option<Frame> {
        let array = |k: &str| world.array(at, names.get(k)?.as_str()?);
        let ints = |k: &str| {
            let read = array(k)?.iter().map(Value::as_i64).collect::<Option<_>>();
            read as Option<Vec<i64>>
        };
        let place = |v: &Value| -> Option<[f64; 3]> {
            let of = |i: usize| v.get(i).and_then(Value::as_f64);
            Some([of(0)?, of(2)?, of(1)?])
        };
        let unit = |u: i64| usize::try_from(u).ok();
        let ahead = array("pos")?
            .iter()
            .map(|p| Some(place(p)?[0]))
            .collect::<Option<Vec<_>>>()?;
        let (side, alive, events) = (ints("side")?, ints("alive")?, ints("event")?);
        let units = ahead.len();
        let event = |e: &[i64]| {
            Some(Event {
                kind: e[0],
                unit: unit(e[1]).filter(|u| *u < units)?,
                other: unit(e[2]).filter(|u| *u < units),
            })
        };
        Some(Frame {
            alive: alive.iter().map(|a| *a == 1).collect(),
            ball: place(array("ball")?.first()?)?,
            holder: unit(*ints("holder")?.first()?).filter(|u| *u < units),
            events: events
                .as_chunks::<4>()
                .0
                .iter()
                .filter_map(|e| event(e))
                .collect(),
            call: *ints("call")?.first()?,
            ahead,
            side,
        })
    }

    fn flagged(&self, passer: usize) -> Vec<usize> {
        let side = self.side[passer];
        let forward = if side == 1 { 1.0 } else { -1.0 };
        let live = || (0..self.ahead.len()).filter(|u| self.alive[*u]);
        let mut theirs: Vec<f64> = live()
            .filter(|u| self.side[*u] != side)
            .map(|u| forward * self.ahead[u])
            .collect();
        theirs.sort_by(|a, b| b.total_cmp(a));
        let second = theirs.get(1).copied().unwrap_or(f64::NEG_INFINITY);
        let line = second.max(forward * self.ball[0]).max(0.0);
        live()
            .filter(|u| *u != passer && self.side[*u] == side)
            .filter(|u| forward * self.ahead[*u] > line)
            .collect()
    }
}

impl<'a> Referee<'a> {
    fn new(rules: &'a Rules) -> Self {
        Referee {
            rules,
            period: 0,
            dead: true,
            to: 1,
            last: None,
            holder: None,
            free: false,
            pass: -1,
            flagged: Vec::new(),
            ball: None,
        }
    }

    fn takes(&mut self, unit: usize) -> bool {
        self.last = Some(unit);
        if self.flagged.contains(&unit) {
            return true;
        }
        self.flagged.clear();
        false
    }

    fn gives(&mut self, code: i64, to: i64) -> i64 {
        self.dead = true;
        self.to = to;
        self.holder = None;
        self.free = matches!(code, THROW_IN | CORNER | GOAL_KICK);
        self.flagged.clear();
        code
    }

    fn step(&mut self, k: i64, now: &Frame) -> i64 {
        let before = self.ball.replace(now.ball).unwrap_or(now.ball);
        let (mut foul, mut caught) = (None, false);
        for e in &now.events {
            let alive = now.alive[e.unit];
            if self.dead {
                if e.kind == RESTART && alive && now.side[e.unit] == self.to {
                    self.dead = false;
                    self.holder = Some(e.unit);
                    self.last = Some(e.unit);
                    self.flagged.clear();
                }
                continue;
            }
            let holds = self.holder == Some(e.unit);
            match e.kind {
                PASS | SHOT if holds => {
                    self.flagged.clear();
                    if e.kind == PASS {
                        self.pass = k;
                        if self.rules.offside && !self.free {
                            self.flagged = now.flagged(e.unit);
                        }
                    }
                    self.holder = None;
                    self.last = Some(e.unit);
                    self.free = false;
                }
                TOUCH if alive => {
                    caught |= !caught && self.takes(e.unit);
                    self.holder = None;
                }
                TACKLE if alive => match e.other {
                    Some(other) if self.holder == Some(other) => {
                        caught |= !caught && self.takes(e.unit);
                        self.holder = Some(e.unit);
                    }
                    Some(other) => foul = foul.or(Some(other)),
                    None => {}
                },
                _ => {}
            }
        }
        if let Some(h) = now.holder.filter(|_| !self.dead) {
            if self.holder != Some(h) {
                caught |= !caught && self.takes(h);
            }
        }
        self.holder = now.holder.filter(|_| !self.dead);
        if self.rules.ends.get(self.period) == Some(&k) {
            self.period += 1;
            let more = self.period < self.rules.ends.len();
            let to = if more {
                1 + (self.period % 2) as i64
            } else {
                0
            };
            return self.gives(PERIOD, to);
        }
        if self.dead {
            return 0;
        }
        let last = self.last.map_or(0, |u| now.side[u]);
        if let Some(other) = foul {
            return self.gives(FOUL, now.side[other]);
        }
        if caught {
            return self.gives(OFFSIDE, 3 - last);
        }
        match self.over(before, now.ball, last) {
            Some((code, to)) => self.gives(code, to),
            None => 0,
        }
    }

    fn over(&self, before: [f64; 3], now: [f64; 3], last: i64) -> Option<(i64, i64)> {
        let crossed = |axis: usize| {
            let past = self.rules.half[axis] + self.rules.radius;
            let (a, b) = (before[axis], now[axis]);
            if b.abs() <= past {
                return None;
            }
            let was = a.abs() > past && a.signum() == b.signum();
            let share = if was {
                0.0
            } else {
                (b.signum() * past - a) / (b - a)
            };
            let on = |j: usize| before[j] + share * (now[j] - before[j]);
            Some((share, if was { now } else { [on(0), on(1), on(2)] }))
        };
        let (goal_line, touchline) = (crossed(0), crossed(1));
        let Some((share, at)) = goal_line else {
            return touchline.map(|_| (THROW_IN, 3 - last));
        };
        if touchline.is_some_and(|(t, _)| t < share) {
            return Some((THROW_IN, 3 - last));
        }
        let attacks = if now[0] > 0.0 { 1 } else { 2 };
        let ([width, height], r) = (self.rules.goal, self.rules.radius);
        Some(if at[1].abs() + r < width / 2.0 && at[2] + r < height {
            (GOAL, 3 - attacks)
        } else if last == attacks {
            (GOAL_KICK, 3 - attacks)
        } else {
            (CORNER, attacks)
        })
    }
}

fn blocked(why: String) -> Value {
    json!({"verdict": "BLOCKED", "runs": 0, "fails": [], "why": why})
}

fn calls(seeded: &Seeded, item: &Item, params: &Value) -> Result<Value, Value> {
    let declared = seeded.declared(item);
    let Some(names) = declared.get("team").and_then(Value::as_object) else {
        return Ok(blocked(
            "team.calls reads the arrays an item's team names, and it names none".into(),
        ));
    };
    for (name, ty, count) in ARRAYS {
        let array = names.get(name).and_then(Value::as_str).unwrap_or_default();
        let written = item.writes.iter().find(|w| w.name == array);
        if !written.is_some_and(|w| w.ty == ty && count.is_none_or(|c| c == w.count)) {
            return Ok(blocked(format!(
                "team.{name} names {array}, and the item writes no such array of the right type"
            )));
        }
    }
    if seeded.steps == 0 {
        return Ok(blocked("team.calls reads at least one step".into()));
    }
    let table = names.get("rules").and_then(Value::as_u64);
    let sha = table.and_then(|i| declared["assets"][i as usize].as_str());
    let (_, bytes) = (item.assets.iter())
        .find(|(held, _)| Some(held.as_str()) == sha)
        .ok_or_else(|| bad("team.rules is an index of the item's assets"))?;
    let rules = Rules::read(bytes, FLICKS / item.step as f64)
        .map_err(|why| bad(&format!("team.rules isn't a table: {why}")))?;
    let mut referee = Referee::new(&rules);
    let mut fails: Vec<Value> = Vec::new();
    let mut failed = None;
    let ran: Ran = seeded.runs(item, params, &mut |run, step, world, at| {
        if step == 0 {
            referee = Referee::new(&rules);
        }
        if failed == Some(run) {
            return;
        }
        let Some(now) = Frame::read(world, at, names) else {
            return;
        };
        let expected = referee.step(step, &now);
        if expected != now.call {
            let mut fail =
                json!({"run": run, "step": step, "call": now.call, "expected": expected});
            if [expected, now.call].contains(&OFFSIDE) {
                fail["pass"] = json!(referee.pass);
            }
            fails.push(fail);
            failed = Some(run);
        }
    })?;
    Ok(ran.rule(fails))
}

pub(crate) fn judge(
    seeded: &Seeded,
    rules: &Value,
    out: &mut Map<String, Value>,
) -> Result<(), Value> {
    let Some(params) = rules.get("team.calls") else {
        return Ok(());
    };
    for item in &seeded.piece.items {
        put(out, &item.id, "team.calls", calls(seeded, item, params)?);
    }
    Ok(())
}
