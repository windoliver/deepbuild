use std::collections::BTreeMap;

use serde_json::{json, Value};

use crate::piece::{Piece, Read, Shape};
use crate::track::{Entry, Given};
use crate::world::World;
use crate::{Planted, F};

pub(crate) const READING: &str = "reading:clock";
const WRITER: &str = "clock";

pub(crate) fn read() -> Read {
    Read::Reading {
        each: false,
        max: 1,
        shape: Shape::Vec(2),
    }
}

fn refused(what: &str) -> Value {
    json!({"ok": false, "code": "bad_input", "source": "clock", "what": what})
}

struct Script {
    start: f64,
    rate: f64,
    offset: f64,
    jumps: Vec<(i64, f64)>,
}

impl Script {
    fn of(v: &Value) -> Option<Script> {
        let only = |v: &Value, names: &[&str]| {
            v.as_object()
                .filter(|o| o.keys().all(|k| names.contains(&k.as_str())))
                .map(|_| ())
        };
        let jump = |j: &Value| {
            only(j, &["at", "by"])?;
            Some((j["at"].as_i64().filter(|at| *at >= 0)?, j["by"].as_f64()?))
        };
        only(v, &["start", "rate", "offset", "jumps"])?;
        Some(Script {
            start: v["start"].as_f64()?,
            rate: v.get("rate").map_or(Some(1.0), Value::as_f64)?,
            offset: v.get("offset").map_or(Some(0.0), Value::as_f64)?,
            jumps: match v.get("jumps") {
                None => Vec::new(),
                Some(list) => list.as_array()?.iter().map(jump).collect::<Option<_>>()?,
            },
        })
    }

    fn seconds(&self, k: i64, step: i64) -> f64 {
        let jumped = self.jumps.iter().filter(|(at, _)| *at <= k);
        let jumped: f64 = jumped.map(|(_, by)| by).sum();
        (self.start + self.rate * (k * step) as f64 / F as f64 + jumped).floor()
    }
}

fn entry(t: i64, [seconds, offset]: [f64; 2], as_of: i64) -> Entry {
    Entry {
        as_of: Some(as_of),
        ..Entry::by(WRITER, t, READING, Given::Vector(vec![seconds, offset]))
    }
}

fn last(entries: &[Entry]) -> Option<&Entry> {
    let readings = entries.iter().filter(|e| e.control == READING);
    readings.max_by_key(|e| (e.t, e.seq))
}

impl Piece {
    fn clock_steps(&self) -> Option<(i64, i64)> {
        let readers = self.items.iter().filter(|i| reads(&i.reads));
        let steps: Vec<i64> = readers.map(|i| i.step).collect();
        Some((*steps.iter().min()?, *steps.iter().max()?))
    }

    pub fn holds_clock(&self, entries: &[Entry], first: i64) -> Result<(), Value> {
        let Some((step, _)) = self.clock_steps() else {
            return Ok(());
        };
        let given = |e: &Entry| e.control == READING && e.t <= first * step;
        match entries.iter().any(given) {
            true => Ok(()),
            false => Err(refused("the piece reads reading:clock, and neither a clock script nor the track gives its first step a reading")),
        }
    }
}

const SHAPE: &str =
    "clock: {start: Unix seconds, rate: number = 1, offset: minutes = 0, jumps: [{at: step, by: seconds}]}";

#[derive(Clone, Default)]
pub enum Clock {
    #[default]
    Unread,
    Script(Value),
    Read(BTreeMap<i64, [f64; 2]>),
}

impl Clock {
    pub fn of(script: Option<&Value>) -> Clock {
        let script = script.filter(|s| !s.is_null());
        script.map_or(Clock::Unread, |s| Clock::Script(s.clone()))
    }

    pub(crate) fn at(&self, k: i64, step: i64) -> Result<[f64; 2], Value> {
        let unread = || {
            refused("the shell's daily level reads the clock, and neither a clock script nor the player gives it a reading")
        };
        match self {
            Clock::Unread => Err(unread()),
            Clock::Script(v) => {
                let script = Script::of(v).ok_or_else(|| refused(SHAPE))?;
                Ok([script.seconds(k, step), script.offset])
            }
            Clock::Read(readings) => {
                let last = readings.range(..=k).next_back();
                last.map(|(_, reading)| *reading).ok_or_else(unread)
            }
        }
    }
}

pub(crate) fn scripted(
    piece: &Piece,
    script: Option<&Value>,
    (first, until): (i64, i64),
    planted: &Planted,
    entries: &mut Vec<Entry>,
) -> Result<(), Value> {
    let Some((step, slowest)) = piece.clock_steps().filter(|_| first < until) else {
        return Ok(());
    };
    let shaped = |e: &Entry| matches!(&e.value, Given::Vector(v) if v.len() == 2);
    if entries.iter().any(|e| e.control == READING && !shaped(e)) {
        return Err(refused("a clock reading on the track is [seconds, offset]"));
    }
    let Some(script) = script.filter(|s| !s.is_null()) else {
        return piece.holds_clock(entries, first);
    };
    let script = Script::of(script).ok_or_else(|| refused(SHAPE))?;
    let held = last(entries);
    let from = held.map_or(first, |e| first.max(e.t.div_euclid(step) + 1));
    let mut now = held.map(|e| e.value.clone());
    for k in from..until * slowest / step {
        let seconds = script.seconds(k, step);
        let next = entry(k * step, [seconds, script.offset], (seconds * 1e6) as i64);
        let back = matches!(&now, Some(Given::Vector(v)) if seconds < v[0]);
        if now.as_ref() == Some(&next.value) || (back && planted.clock_drops_backwards) {
            continue;
        }
        now = Some(next.value.clone());
        entries.push(next);
    }
    entries.sort_by_key(|e| (e.t, e.player, e.seq));
    Ok(())
}

pub(crate) fn reads(names: &[String]) -> bool {
    names.iter().any(|name| name == READING)
}

pub(crate) fn recorded(entries: &[Entry]) -> bool {
    last(entries).is_some()
}

pub(crate) fn record(world: &mut World, to: i64) -> Result<(), Value> {
    let lives = world.piece.items.iter().zip(&world.lives);
    let readers = lives.filter(|(i, _)| reads(&i.reads));
    let Some(ran) = readers.map(|(i, l)| (l.next - 1) * i.step).max() else {
        return Ok(());
    };
    let slowest = world.piece.clock_steps().map_or(0, |(_, slowest)| slowest);
    let through = to.saturating_mul(slowest);
    if ran < world.clock_through || through <= ran {
        return Ok(());
    }
    world.clock_through = through;
    let (value, as_of) = wall().ok_or_else(|| refused("this host gives no wall clock"))?;
    let reading = entry(0, value, as_of);
    let entries = world.entries();
    if last(&entries).is_some_and(|e| e.t > ran || e.value == reading.value) {
        return Ok(());
    }
    world.append(reading).map(|_| ())
}

#[cfg(unix)]
fn wall() -> Option<([f64; 2], i64)> {
    let now = std::time::SystemTime::now();
    let now = now.duration_since(std::time::UNIX_EPOCH).ok()?;
    let seconds = libc::time_t::try_from(now.as_secs()).ok()?;
    let mut tm: libc::tm = unsafe { std::mem::zeroed() };
    let local = !unsafe { libc::localtime_r(&seconds, &mut tm) }.is_null();
    let as_of = i64::try_from(now.as_micros()).ok()?;
    local.then_some(([now.as_secs() as f64, (tm.tm_gmtoff / 60) as f64], as_of))
}

#[cfg(not(unix))]
fn wall() -> Option<([f64; 2], i64)> {
    None
}

#[cfg(test)]
pub(crate) mod tests;
