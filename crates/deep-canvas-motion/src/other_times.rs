use std::collections::BTreeMap;
use std::iter::successors;

use deep_canvas::grammar::FLICKS_PER_SECOND;
use deep_canvas_marks::fields::{echoed, original, ridden, Parallax};
use deep_canvas_marks::scene::is_under;
use serde_json::{json, Map, Value};

use crate::doc::{Ctx, Refused};
use crate::eval::{evaluated, Counts, Validity};
use crate::held::{self, Echo, Turns};
use crate::program::{Program, State};
use crate::{trail, wire};

#[derive(Clone, Debug, PartialEq)]
pub(crate) struct OtherTimes {
    pub(crate) document: Map<String, Value>,
    flips: BTreeMap<String, Turns>,
    echoes: BTreeMap<String, Echo>,
    behind: i64,
    ahead: i64,
    flows: bool,
}

type At<'a> = (&'a Map<String, Value>, &'a Program, &'a State);

type Edited = (Vec<String>, Value);

pub(crate) fn reads_other_times(item: &Value) -> bool {
    let holds = |name: &str| item["params"].get(name).is_some_and(|v| !v.is_null());
    match item["kind"].as_str() {
        Some("group@1") => holds("echo") || holds("parallax") || held::turns_by_time(item),
        Some("path@1") => holds("trail"),
        Some("marks@1") => holds("rows"),
        _ => false,
    }
}

impl OtherTimes {
    pub(crate) fn of(
        doc: &Map<String, Value>,
        frame_rate: (u32, u32),
    ) -> Result<Option<OtherTimes>, Refused> {
        let items = doc.get("items").and_then(Value::as_object);
        let Some(items) = items.filter(|items| items.values().any(reads_other_times)) else {
            return Ok(None);
        };
        let ctx = Ctx::timeline(doc, frame_rate)?;
        let parent = |id: &str| items.get(id)?.get("parent")?.as_str();
        let above = |id: &str| successors(parent(id), |at| parent(at)).take(items.len());
        let turns = |(id, item): (&String, _)| Some((id.clone(), held::turns(doc, item, &ctx)?));
        let echo = |(id, item): (&String, _)| {
            let around = above(id).filter(|at| items.get(*at).is_some_and(held::echoes));
            Some((id.clone(), Echo::of(item, around.count(), &ctx)?))
        };
        let echoes: BTreeMap<String, Echo> = items.iter().filter_map(echo).collect();
        let reach = |id: &str| match echoes.get(id) {
            Some(echo) => echo.reach(),
            None => items.get(id).and_then(trail::reach_of).unwrap_or(0),
        };
        let furthest = |sign: i64| {
            let of = |id: &str| (sign * reach(id)).max(0);
            let along = |id: &String| of(id) + above(id).map(of).sum::<i64>();
            items.keys().map(along).max().unwrap_or(0)
        };
        let drifts = |item: &Value| {
            let drift = item.pointer("/params/parallax/drift");
            let mut axes = drift.and_then(Value::as_array).into_iter().flatten();
            axes.any(|u| u.as_f64().is_some_and(|u| u != 0.0))
        };
        Ok(Some(OtherTimes {
            document: doc.clone(),
            flips: items.iter().filter_map(turns).collect(),
            behind: furthest(1),
            ahead: furthest(-1),
            flows: items.values().any(|i| drifts(i) || trail::grows(i)),
            echoes,
        }))
    }

    fn turns_away(&self, (id, item): (&str, &Value), doc_t: i64) -> bool {
        let group = item.get("parent").and_then(Value::as_str);
        let turns = group.and_then(|group| self.flips.get(group));
        turns.is_some_and(|turns| held::shown(turns, doc_t) != Some(id))
    }
}

pub(crate) fn turned_away((doc, program, state): At<'_>, child: (&str, &Value)) -> bool {
    let by_time = program.other_times.as_ref();
    by_time.is_some_and(|read| read.turns_away(child, state.doc_t))
        || held::turned_by_array(doc, child, state.doc_t)
}

pub(crate) fn hide() -> Edited {
    (vec!["visible".to_string()], Value::Bool(false))
}

pub(crate) fn param(name: &str, value: Value) -> Edited {
    (vec!["params".to_string(), name.to_string()], value)
}

pub(crate) fn edits_of(
    program: &Program,
    state: &State,
    (id, item): (&str, &Value),
    reduced: bool,
) -> Vec<Edited> {
    let Some(read) = &program.other_times else {
        return Vec::new();
    };
    if read.turns_away((id, item), state.doc_t) {
        return vec![hide()];
    }
    if !reads_other_times(item) {
        return Vec::new();
    }
    let own = Map::from_iter([(id.to_string(), item.clone())]);
    let own = evaluated(own, program, state);
    edits((&read.document, program, state), (id, &own[id]), reduced)
}

fn edits(at: At<'_>, (id, own): (&str, &Value), reduced: bool) -> Vec<Edited> {
    let mut out = Vec::new();
    if trail::is_flat(own) {
        let drawn = trail::drawn(at, id, &own["params"]);
        out.extend(drawn.into_iter().map(|(name, value)| param(name, value)));
    }
    let repeats = !reduced && held::echoes(own) && own.get("visible") != Some(&json!(false));
    let read = at.1.other_times.as_ref().filter(|_| repeats);
    let copies = read.and_then(|read| Some(copies(at, id, read.echoes.get(id)?)));
    let copies = copies.filter(|copies| !copies.is_empty());
    out.extend(copies.map(|copies| param("echoes", Value::Object(copies))));
    out
}

pub(crate) fn shown(at: At<'_>, mut items: Map<String, Value>) -> Map<String, Value> {
    let edited = items.iter().filter_map(|(id, item)| {
        let edits = match turned_away(at, (id, item)) {
            true => vec![hide()],
            false => edits(at, (id, item), false),
        };
        (!edits.is_empty()).then(|| (id.clone(), edits))
    });
    let edited: Vec<(String, Vec<Edited>)> = edited.collect();
    for (id, edits) in edited {
        for (path, value) in edits {
            let _ = wire::write(&mut items[&id], &path, value);
        }
    }
    echoed(&mut items);
    items
}

fn copies((doc, program, state): At<'_>, group: &str, echo: &Echo) -> Map<String, Value> {
    let empty = Map::new();
    let all = doc.get("items").and_then(Value::as_object);
    let all = all.unwrap_or(&empty);
    let holds = |id: &str| is_under(all, group, id);
    let around = all.iter().filter_map(|(id, item)| {
        let mut item = (holds(id) || is_under(all, id, group)).then(|| item.clone())?;
        let params = item.get_mut("params").and_then(Value::as_object_mut);
        if let Some(params) = params.filter(|_| holds(id)) {
            params.remove("echo");
        }
        Some((id.clone(), item))
    });
    let around: Map<String, Value> = around.collect();
    let at = |t: i64, whole: bool| {
        let then = program.at(t);
        let mut items = evaluated(around.clone(), program, &then);
        if whole {
            items = shown((doc, program, &then), items);
        }
        ridden(&mut items, |band| program.drift(band, &then, false)).map(|()| items)
    };
    let mut out = Map::new();
    let Ok(now) = at(state.t, false) else {
        return out;
    };
    for k in 1..=echo.copies {
        let earlier = at(state.t - k * echo.lag, true).unwrap_or_default();
        for (id, mut copy) in earlier {
            let of = original(&id);
            if !is_under(all, of, group) || held::draws_once(doc, of, &copy) {
                continue;
            }
            copy["from"] = now[of]["at"]["pos"].clone();
            if id == group {
                echo.fade(&mut copy, k);
            } else if let Some(parent) = copy["parent"].as_str() {
                copy["parent"] = json!(echo.named(parent, k));
            }
            out.insert(echo.named(&id, k), copy);
        }
    }
    out
}

impl Program {
    pub(crate) fn at(&self, t: i64) -> State {
        let mut state = self.state();
        self.evaluate(t, Validity::Full, &mut state);
        state
    }

    pub fn drift(&self, band: &Parallax, state: &State, reduced: bool) -> [f64; 2] {
        let plan = self.shots.as_deref();
        let eye = plan.and_then(|plan| plan.eye(self, state, reduced));
        let held = self.motion.transport.start;
        let t = if reduced { held } else { state.t };
        band.offset(eye.unwrap_or([0.0; 2]), t as f64 / FLICKS_PER_SECOND as f64)
    }

    pub(crate) fn valid_until_at(&self, t: i64) -> Option<i64> {
        let (doc_t, _) = self.position(t);
        self.next_change(t, doc_t, Validity::Full, Default::default())
    }

    pub(crate) fn next_change(
        &self,
        t: i64,
        doc_t: i64,
        validity: Validity,
        counts: Counts<'_>,
    ) -> Option<i64> {
        match &self.other_times {
            Some(read) if read.flows => Some(t + 1),
            _ => self.next_started(t, doc_t, validity, counts),
        }
    }

    pub fn rests(&self, state: &State) -> bool {
        let (t, doc_t) = (state.t, state.doc_t);
        let next = self.next_started(t, doc_t, Validity::Full, Default::default());
        next.is_none()
    }

    fn next_started(
        &self,
        t: i64,
        doc_t: i64,
        validity: Validity,
        counts: Counts<'_>,
    ) -> Option<i64> {
        let Some(read) = &self.other_times else {
            return self.next_written(t, doc_t, validity, counts);
        };
        let then = t - read.behind;
        let (doc_then, _) = self.position(then);
        let written = self.next_written(then, doc_then, validity, counts);
        let tr = &self.motion.transport;
        let wraps = tr.span.filter(|_| tr.wrap).map(|span| tr.start + span);
        let turns = read.flips.values().flatten().map(|(at, _)| *at);
        let turned = turns.chain(wraps).filter(|at| *at > doc_then).min();
        let turned = match read.flips.is_empty() {
            true => None,
            false if tr.ping_pong => Some(then + 1),
            false => turned.map(|at| at + then - doc_then),
        };
        let landed = self.rows.iter().filter_map(|rows| rows.next(then)).min();
        let next = [written, turned, landed].into_iter().flatten().min();
        next.map(|at| (at - read.ahead).max(t + 1))
    }
}
