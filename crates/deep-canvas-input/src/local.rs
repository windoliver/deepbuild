use std::collections::BTreeMap;

use deep_canvas::document::Issue;
use deep_canvas::grammar::FLICKS_PER_SECOND;
use serde_json::{json, Value};

use crate::actions::{controls, step_at_or_after, Live, Spec, Wrote};
use crate::pads::Reading;
use crate::track::SEAT;

pub const FIELD: &str = "local";
pub const SEATS: &str = "local.seats";
pub const MOST: u8 = 4;
pub const KEPT: i64 = 10 * FLICKS_PER_SECOND;
pub const VIEWS: [&str; 2] = ["split", "shared"];
pub const PLANTED: [&str; 1] = ["local_pads_merged"];

#[derive(Clone, Debug, PartialEq)]
pub struct Local {
    pub min: u8,
    pub max: u8,
    pub join: String,
    pub shared: bool,
}

impl Local {
    pub fn of(doc: &Value) -> Option<Local> {
        let local = doc.get(FIELD).filter(|local| local.is_object())?;
        let players = |end: &str| {
            let count = local.pointer(&format!("/players/{end}"))?.as_u64()?;
            u8::try_from(count).ok().filter(|n| (1..=MOST).contains(n))
        };
        Some(Local {
            min: players("min")?,
            max: players("max")?,
            join: local.get("join")?.as_str()?.to_string(),
            shared: local.get("views").and_then(Value::as_str) == Some(VIEWS[1]),
        })
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Hand {
    Keys,
    Pad(u32),
}

impl Hand {
    fn slot(self) -> u32 {
        match self {
            Hand::Keys => 0,
            Hand::Pad(slot) => slot,
        }
    }
}

#[derive(Clone, Debug)]
struct Held {
    live: Live,
    seat: Option<u8>,
    absent: Option<i64>,
    tilts: Vec<Reading>,
}

#[derive(Clone, Debug)]
pub struct Players {
    pub specs: Vec<Spec>,
    local: Option<Local>,
    join: Option<(String, usize)>,
    step: i64,
    fresh: Live,
    alone: Live,
    hands: BTreeMap<Hand, Held>,
    merged: bool,
}

pub fn seat(player: u8, state: &str, t: i64, serial: u32) -> Wrote {
    Wrote {
        t,
        control: SEAT.to_string(),
        value: json!({"player": player, "state": state}),
        serial,
        player: Some(player),
    }
}

fn same_axis(a: &Reading, b: &Reading) -> bool {
    match (a, b) {
        (Reading::Stick { stick: a, .. }, Reading::Stick { stick: b, .. }) => a == b,
        (Reading::Trigger { trigger: a, .. }, Reading::Trigger { trigger: b, .. }) => a == b,
        _ => false,
    }
}

fn holder(specs: &[Spec], join: &str) -> Option<(String, usize)> {
    specs.iter().find_map(|spec| {
        let index = spec.actions.iter().position(|a| a.name == join)?;
        Some((spec.id.clone(), index))
    })
}

impl Players {
    pub fn of(doc: &Value, planted: Option<&str>) -> Players {
        let live = Live::of(doc).planted(planted);
        let local = Local::of(doc);
        let join = (local.as_ref()).and_then(|local| holder(&live.specs, &local.join));
        Players {
            specs: live.specs.clone(),
            step: (live.specs.iter().find_map(|spec| spec.step)).unwrap_or(FLICKS_PER_SECOND / 60),
            local,
            join,
            fresh: live.clone(),
            alone: live,
            hands: BTreeMap::new(),
            merged: planted == Some(PLANTED[0]),
        }
    }

    pub fn plays(&self, specs: &[Spec], doc: &Value) -> bool {
        self.specs == specs && self.local == Local::of(doc)
    }

    pub fn taking_over(mut self, before: Option<Players>) -> Players {
        let most = self.local.as_ref().map_or(0, |local| local.max);
        let hands = before.into_iter().flat_map(|players| players.hands);
        for (hand, held) in hands.filter(|(_, held)| held.seat.is_some_and(|n| n <= most)) {
            let anew = Held {
                live: self.fresh.clone(),
                tilts: Vec::new(),
                ..held
            };
            self.hands.insert(hand, anew);
        }
        self
    }

    pub fn framed(self, frame: i64) -> Players {
        Players {
            fresh: self.fresh.framed(frame),
            alone: self.alone.framed(frame),
            ..self
        }
    }

    pub fn keys(&mut self) -> &mut Live {
        match self.local {
            Some(_) => &mut self.hand(Hand::Keys).live,
            None => &mut self.alone,
        }
    }

    pub fn pointer_at(&self, t: i64) -> Option<(i64, Option<u8>)> {
        if self.local.is_none() {
            return Some((t, None));
        }
        let held = self.hands.get(&Hand::Keys)?;
        Some((step_at_or_after(t, self.step), Some(held.seat?)))
    }

    pub fn due(&mut self, t: i64) -> Vec<Wrote> {
        if self.local.is_none() {
            return self.alone.due(t);
        }
        let mut out = Vec::new();
        for held in self.hands.values_mut() {
            let Some(player) = held.seat else {
                continue;
            };
            out.extend(stamped(held.live.due(t), player));
            let left = held.absent.map(|since| since + KEPT);
            if let Some(left) = left.filter(|left| *left <= t) {
                let at = step_at_or_after(left, self.step);
                out.push(seat(player, "left", at, 0));
                (held.seat, held.absent) = (None, None);
                held.live = self.fresh.clone();
            }
        }
        out.sort_by_key(|w| (w.t, w.player));
        out
    }

    pub fn by_keys(
        &mut self,
        doc: &Value,
        t: i64,
        serial: u32,
        act: impl FnOnce(&mut Live, i64) -> Vec<Wrote>,
    ) -> Vec<Wrote> {
        self.by(Hand::Keys, doc, t, serial, act)
    }

    pub fn by_pad(
        &mut self,
        doc: &Value,
        slot: u32,
        reading: &Reading,
        t: i64,
        serial: u32,
    ) -> Vec<Wrote> {
        let from = self.pad(slot);
        if self.local.is_some() && !matches!(reading, Reading::Button { .. }) {
            let held = self.hand(from);
            if held.seat.is_none() {
                held.tilts.retain(|was| !same_axis(was, reading));
                held.tilts.push(reading.clone());
                return self.due(step_at_or_after(t, self.step));
            }
        }
        self.by(from, doc, t, serial, |live, at| {
            live.pad_of(slot, doc, reading, at, serial)
        })
    }

    pub fn gone(&mut self, slot: u32, t: i64, serial: u32) -> Vec<Wrote> {
        if self.local.is_none() {
            return self.alone.dropped(Some(slot), t, serial);
        }
        let at = step_at_or_after(t, self.step);
        let mut out = self.due(at);
        let from = self.pad(slot);
        let Some(held) = self.hands.get_mut(&from) else {
            return out;
        };
        held.tilts.clear();
        if let Some(player) = held.seat.filter(|_| held.absent.is_none()) {
            out.extend(stamped(held.live.dropped(Some(slot), at, serial), player));
            out.push(seat(player, "absent", at, serial));
            held.absent = Some(at);
        }
        out
    }

    pub fn let_go(&mut self, t: i64) -> Vec<Wrote> {
        let stepped = self.local.is_some() || self.specs.iter().any(|spec| spec.step.is_some());
        let at = match stepped {
            true => step_at_or_after(t, self.step) + self.step,
            false => t,
        };
        if self.local.is_none() {
            return self.alone.dropped(None, at, 0);
        }
        let mut out = self.due(at);
        for held in self.hands.values_mut() {
            held.tilts.clear();
            if let Some(player) = held.seat {
                out.extend(stamped(held.live.dropped(None, at, 0), player));
            }
        }
        out
    }

    pub fn left(&mut self, cause: &str, t: i64) -> Vec<Wrote> {
        if self.local.is_none() {
            return self.alone.left(cause, t);
        }
        let at = step_at_or_after(t, self.step);
        let mut out = self.due(at);
        for held in self.hands.values_mut() {
            if let Some(player) = held.seat {
                out.extend(stamped(held.live.left(cause, at), player));
            }
        }
        out
    }

    pub fn back(&mut self, doc: &Value, slot: u32, t: i64, serial: u32) -> Vec<Wrote> {
        match self.local {
            Some(_) => self.by(self.pad(slot), doc, t, serial, |_, _| Vec::new()),
            None => Vec::new(),
        }
    }

    fn by(
        &mut self,
        from: Hand,
        doc: &Value,
        t: i64,
        serial: u32,
        act: impl FnOnce(&mut Live, i64) -> Vec<Wrote>,
    ) -> Vec<Wrote> {
        if self.local.is_none() {
            return act(&mut self.alone, t);
        }
        let at = step_at_or_after(t, self.step);
        let mut out = self.due(at);
        let (free, join) = (self.free(), self.join.clone());
        let held = self.hand(from);
        let mut wrote = act(&mut held.live, at);
        let player = match held.seat {
            Some(player) => {
                let back = held.absent.take();
                out.extend(back.map(|_| seat(player, "back", at, serial)));
                player
            }
            None => {
                let joins = |w: &Wrote| {
                    join.as_ref().is_some_and(|(control, action)| {
                        w.control == *control && w.value == json!({"action": action, "repeat": 0})
                    })
                };
                let Some(player) = free.filter(|_| wrote.iter().any(joins)) else {
                    held.live.forget();
                    return out;
                };
                held.seat = Some(player);
                out.push(seat(player, "joined", at, serial));
                for tilt in std::mem::take(&mut held.tilts) {
                    wrote.extend(held.live.pad_of(from.slot(), doc, &tilt, at, serial));
                }
                player
            }
        };
        out.extend(stamped(wrote, player));
        out
    }

    fn pad(&self, slot: u32) -> Hand {
        Hand::Pad(if self.merged { 0 } else { slot })
    }

    fn hand(&mut self, from: Hand) -> &mut Held {
        self.hands.entry(from).or_insert_with(|| Held {
            live: self.fresh.clone(),
            seat: None,
            absent: None,
            tilts: Vec::new(),
        })
    }

    fn free(&self) -> Option<u8> {
        let most = self.local.as_ref()?.max;
        (1..=most).find(|n| self.hands.values().all(|held| held.seat != Some(*n)))
    }
}

fn stamped(wrote: Vec<Wrote>, player: u8) -> Vec<Wrote> {
    let by = |w: Wrote| Wrote {
        player: Some(player),
        ..w
    };
    wrote.into_iter().map(by).collect()
}

fn seats_read(doc: &Value) -> Option<(&String, usize)> {
    let items = doc.get("items").and_then(Value::as_object)?;
    items.iter().find_map(|(id, item)| {
        let reads = item.pointer("/params/reads")?.as_array()?;
        let at = reads.iter().position(|read| read == SEATS)?;
        Some((id, at))
    })
}

pub fn check(doc: &Value) -> Vec<Issue> {
    let Some(given) = doc.get(FIELD) else {
        let lost = seats_read(doc).map(|(id, at)| {
            let what = format!(
                "{id} reads {SEATS}, the seats of local players, and the document seats none; declare them in {FIELD}"
            );
            let path = format!("items/{id}/params/reads/{at}");
            Issue::error("ref_unresolved", id, path, json!(SEATS), &what)
        });
        return lost.into_iter().collect();
    };
    let mut out = Vec::new();
    let mut refuse = |code: &'static str, field: &str, actual: &Value, what: &str| {
        let path = format!("{FIELD}{field}");
        out.push(Issue::error(code, FIELD, path, actual.clone(), what));
    };
    let ends = ["min", "max"].map(|end| {
        let count = given.pointer(&format!("/players/{end}"));
        count
            .and_then(Value::as_u64)
            .filter(|n| (1..=u64::from(MOST)).contains(n))
    });
    if !matches!(ends, [Some(min), Some(max)] if min <= max) {
        let what = "local seats its players from min to max, each a whole number from 1 to 4 and min no more than max";
        refuse("out_of_range", "/players", &given["players"], what);
    }
    let join = given["join"].as_str().unwrap_or_default();
    if holder(&controls(doc), join).is_none() {
        let what = format!(
            "local.join names {join}, an action no actions control of the document holds; a device takes its seat by pressing it"
        );
        refuse("ref_unresolved", "/join", &given["join"], &what);
    }
    let views = given.get("views");
    if views.is_some_and(|v| !VIEWS.iter().any(|named| v == named)) {
        let what = "local.views is split, a view for each player, or shared, one camera for all";
        refuse("out_of_range", "/views", &given["views"], what);
    }
    let items = doc.get("items").and_then(Value::as_object);
    let net = items
        .into_iter()
        .flatten()
        .find(|(_, i)| i["kind"] == "net@1");
    if let Some((id, _)) = net {
        let what = format!(
            "the document seats local players and holds {id}, a match over the net; local players play on one machine alone"
        );
        refuse("bad_input", "", given, &what);
    }
    out
}

#[cfg(test)]
mod tests;
