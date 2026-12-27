use std::collections::{BTreeMap, BTreeSet};
use std::iter::successors;
use std::sync::{Arc, Mutex};

use deep_canvas::grammar::FLICKS_PER_SECOND;
use deep_canvas_marks::fields::{echoed, original, ridden, Parallax};
use deep_canvas_marks::scene::is_under;
use serde_json::{json, Map, Value};

use crate::doc::{Ctx, Refused};
use crate::eval::{across_passes, evaluated, Counts, Validity};
use crate::follow::Follow;
use crate::held::{self, Echo, Turns};
use crate::kept::Evaluation;
use crate::program::{Program, State};
use crate::shots::{keep_poses, Camera, Plan};
use crate::trail::{self, Placed};
use crate::wire;

pub(crate) const FURTHEST: i64 = i64::MAX / 8;

const KEPT_SLOTS: usize = 1 << 18;

#[derive(Clone, Debug, Default, PartialEq)]
pub(crate) struct OtherTimes {
    pub(crate) document: Map<String, Value>,
    flips: BTreeMap<String, Turns>,
    echoes: BTreeMap<String, Echo>,
    bands: BTreeMap<String, Parallax>,
    drifting: Vec<(String, bool)>,
    growing: Vec<String>,
    behind: i64,
    ahead: i64,
}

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

const WORDS: [&str; 8] = [
    "column", "font", "kind", "layout", "mark", "name", "role", "text",
];

fn each_name<'a>(value: &'a Value, named: &mut dyn FnMut(&'a str)) {
    match value {
        Value::String(name) => named(name.split('#').next().unwrap_or(name)),
        Value::Array(list) => list.iter().for_each(|value| each_name(value, named)),
        Value::Object(fields) => {
            let word = |(field, value): &(&String, &Value)| {
                value.is_string() && WORDS.contains(&field.as_str())
            };
            let read = fields.iter().filter(|entry| !word(entry));
            let read = read.filter(|(field, _)| *field != "flip");
            read.for_each(|(_, value)| each_name(value, named));
        }
        _ => {}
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
        let document = doc.clone();
        let mut read = OtherTimes {
            document,
            ..Default::default()
        };
        let turns = |(id, item): (&String, _)| Some((id.clone(), held::turns(doc, item, &ctx)?));
        let echo = |(id, item): (&String, _)| {
            let above = read.around(id).skip(1);
            let echoing = above.filter(|at| read.item(at).is_some_and(held::echoes));
            Some((id.clone(), Echo::of(item, echoing.count(), &ctx)?))
        };
        let band = |(id, item): (&String, _)| Some((id.clone(), Parallax::of(id, item).ok()??));
        let flips = items.iter().filter_map(turns).collect();
        let echoes = items.iter().filter_map(echo).collect();
        let bands = items.iter().filter_map(band).collect();
        (read.flips, read.echoes, read.bands) = (flips, echoes, bands);
        let drifts = |(id, band): &(&String, &Parallax)| {
            band.drift != [0.0; 2] && items.values().any(|item| item["parent"] == **id)
        };
        let drifting = read.bands.iter().filter(drifts).map(|(id, _)| id);
        let drifting: Vec<&String> = drifting.collect();
        let mut named = BTreeSet::new();
        for (reader, item) in items.iter().filter(|_| !drifting.is_empty()) {
            let from_outside = |band: &&str| {
                read.bands.contains_key(*band) && read.around(reader).all(|at| at != *band)
            };
            each_name(item, &mut |name| {
                named.extend(read.around(name).filter(from_outside))
            });
        }
        let drifting = drifting.into_iter();
        let drifting = drifting.map(|id| (id.clone(), named.contains(id.as_str())));
        let drifting = drifting.collect();
        let growing = items.iter().filter(|(_, item)| trail::grows(item));
        let growing = growing.map(|(id, _)| id.clone()).collect();
        let reach = |id: &str| match read.echoes.get(id) {
            Some(echo) => echo.reach(),
            None => read.item(id).and_then(trail::reach_of).unwrap_or(0),
        };
        let furthest = |sign: i64| {
            let along = |id: &String| read.around(id).map(|at| (sign * reach(at)).max(0)).sum();
            items.keys().map(along).max().unwrap_or(0)
        };
        let (behind, ahead) = (furthest(1), furthest(-1));
        Ok(Some(OtherTimes {
            drifting,
            growing,
            behind,
            ahead,
            ..read
        }))
    }

    fn item(&self, id: &str) -> Option<&Value> {
        self.document.get("items")?.get(id)
    }

    pub(crate) fn parent(&self, id: &str) -> Option<&str> {
        self.item(id)?.get("parent")?.as_str()
    }

    fn around<'a>(&'a self, id: &'a str) -> impl Iterator<Item = &'a str> {
        let items = self.document.get("items").and_then(Value::as_object);
        successors(Some(id), |at| self.parent(at)).take(items.map_or(1, Map::len))
    }

    fn turns_away(&self, (id, item): (&str, &Value), doc_t: i64) -> bool {
        let group = item.get("parent").and_then(Value::as_str);
        let turns = group.and_then(|group| self.flips.get(group));
        turns.is_some_and(|turns| held::shown(turns, doc_t) != Some(id))
    }

    fn flows(&self, program: &Program, t: i64, doc_t: i64) -> bool {
        let hides = |at: &str| {
            let item = self.item(at).unwrap_or(&Value::Null);
            let away = self.echoes.is_empty() && self.turns_away((at, item), doc_t);
            let off = item["visible"] == false && !program.shows(at);
            item["kind"] != "mask@1" && (away || off)
        };
        let seen = |id: &str| !self.around(id).any(hides);
        let moved_since = |start: i64| {
            let (doc_start, _) = program.position(start);
            let next = program.next_written(start, doc_start, Validity::Full, Default::default());
            next.is_some_and(|at| at <= t + self.ahead)
        };
        let open = |(start, end): (i64, Option<i64>)| {
            let ended = end.is_some_and(|end| end <= t - self.behind);
            start <= t + self.ahead && !ended && moved_since(start)
        };
        let mut drifting = self.drifting.iter();
        let mut growing = self.growing.iter().filter(|id| seen(id));
        drifting.any(|(id, named)| *named || seen(id))
            || growing.any(|id| self.openings(program, id).into_iter().any(open))
    }

    fn openings(&self, program: &Program, trail: &str) -> Vec<trail::Opening> {
        let item = self.item(trail);
        item.map_or_else(Vec::new, |item| {
            trail::openings_of((&self.document, program), (trail, item))
        })
    }
}

#[derive(Debug, Default)]
pub(crate) struct Moments(Mutex<BTreeMap<i64, Arc<State>>>);

impl Moments {
    fn at(&self, program: &Program, t: i64) -> Arc<State> {
        let kept = || self.0.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(state) = kept().get(&t).cloned() {
            return state;
        }
        let state = Arc::new(program.at(t));
        let mut kept = kept();
        if (kept.len() + 1) * state.slots.len() > KEPT_SLOTS {
            kept.clear();
        }
        kept.insert(t, state.clone());
        state
    }
}

#[derive(Clone, Copy)]
pub(crate) struct At<'a> {
    pub(crate) doc: &'a Map<String, Value>,
    pub(crate) read: &'a OtherTimes,
    pub(crate) program: &'a Program,
    pub(crate) state: &'a State,
    moments: &'a Moments,
    pub(crate) reduced: bool,
}

pub(crate) fn turned_away(
    doc: &Map<String, Value>,
    (program, doc_t): (&Program, i64),
    child: (&str, &Value),
) -> bool {
    let by_time = program.other_times.as_ref();
    by_time.is_some_and(|read| read.turns_away(child, doc_t))
        || held::turned_by_array(doc, child, doc_t)
}

pub(crate) fn hide() -> Edited {
    (vec!["visible".to_string()], Value::Bool(false))
}

pub(crate) fn param(name: &str, value: Value) -> Edited {
    (vec!["params".to_string(), name.to_string()], value)
}

pub(crate) fn edits_of(
    Evaluation(program, state, moments): &Evaluation,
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
    let at = At {
        doc: &read.document,
        read,
        program,
        state,
        moments,
        reduced,
    };
    at.edits((id, &own[id]))
}

pub(crate) fn shown(
    doc: &Map<String, Value>,
    (program, state): (&Program, &State),
    mut items: Map<String, Value>,
) -> Map<String, Value> {
    keep_poses(doc, &mut items);
    shown_with(doc, (program, state, &Moments::default()), items)
}

fn shown_with(
    doc: &Map<String, Value>,
    (program, state, moments): (&Program, &State, &Moments),
    mut items: Map<String, Value>,
) -> Map<String, Value> {
    let at = program.other_times.as_ref().map(|read| At {
        doc,
        read,
        program,
        state,
        moments,
        reduced: false,
    });
    let edited = items.iter().filter_map(|(id, item)| {
        let edits = match turned_away(doc, (program, state.doc_t), (id, item)) {
            true => vec![hide()],
            false => at?.edits((id, item)),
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

impl At<'_> {
    pub(crate) fn then(&self, t: i64) -> Arc<State> {
        self.moments.at(self.program, t)
    }

    fn carry(
        &self,
        (then, id): (&State, &str),
        place: &mut [f64],
        offset: impl Fn(&Parallax) -> [f64; 2],
    ) {
        for at in self.read.around(id) {
            let Some(band) = self.read.bands.get(at) else {
                continue;
            };
            let parent = self.read.parent(at);
            let within = parent.map(|parent| trail::placed(self.program, then, parent));
            let by = within.map_or(offset(band), |within| trail::turned(&within, offset(band)));
            place[0] += by[0];
            place[1] += by[1];
        }
    }

    pub(crate) fn place(&self, then: &State, id: &str) -> Placed {
        let mut place = trail::placed(self.program, then, id);
        self.carry((then, id), &mut place, |band| {
            self.program.travel(band, then, self.reduced)
        });
        place
    }

    pub(crate) fn laps(&self, now: &State, id: &str) -> [f64; 2] {
        let mut laps = [0.0; 2];
        self.carry((now, id), &mut laps, |band| {
            let travel = self.program.travel(band, now, self.reduced);
            let offset = band.wrapped(travel);
            [travel[0] - offset[0], travel[1] - offset[1]]
        });
        laps
    }

    fn edits(self, (id, own): (&str, &Value)) -> Vec<Edited> {
        let mut out = Vec::new();
        if trail::is_flat(own) {
            let drawn = trail::drawn(self, id, &own["params"]);
            out.extend(drawn.into_iter().map(|(name, value)| param(name, value)));
        }
        let seen = !self.reduced && own.get("visible") != Some(&json!(false));
        let echo = self.read.echoes.get(id);
        let echo = echo.filter(|_| seen && held::echoes(own));
        let copies = echo.map(|echo| self.copies(id, echo));
        let copies = copies.filter(|copies| !copies.is_empty());
        out.extend(copies.map(|copies| param("echoes", Value::Object(copies))));
        out
    }

    fn copies(self, group: &str, echo: &Echo) -> Map<String, Value> {
        let At { doc, program, .. } = self;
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
            let then = self.then(t);
            let mut items = evaluated(around.clone(), program, &then);
            if whole {
                items = shown_with(doc, (program, &then, self.moments), items);
            }
            ridden(&mut items, |band| program.drift(band, &then, false)).map(|()| items)
        };
        let mut out = Map::new();
        let Ok(now) = at(self.state.t, false) else {
            return out;
        };
        for k in 1..=echo.copies {
            let earlier = at(self.state.t - k * echo.lag, true).unwrap_or_default();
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
}

impl Program {
    pub(crate) fn at(&self, t: i64) -> State {
        let mut state = self.state();
        self.evaluate(t, Validity::Unasked, &mut state);
        state
    }

    pub fn drift(&self, band: &Parallax, state: &State, reduced: bool) -> [f64; 2] {
        band.wrapped(self.travel(band, state, reduced))
    }

    fn travel(&self, band: &Parallax, state: &State, reduced: bool) -> [f64; 2] {
        let plan = self.shots.as_deref();
        let eye = plan.and_then(|plan| plan.eye(self, state, reduced));
        let held = self.motion.transport.start;
        let t = if reduced { held } else { state.t };
        band.unwrapped(eye.unwrap_or([0.0; 2]), t as f64 / FLICKS_PER_SECOND as f64)
    }

    pub fn shows(&self, id: &str) -> bool {
        let of = |i: usize| self.items.get(i).is_some_and(|item| item == id);
        let mut written = self.fields.iter().filter(|field| field.written);
        written.any(|field| field.path == ["visible"] && field.item.is_some_and(of))
    }

    pub(crate) fn valid_until_at(&self, t: i64) -> Option<i64> {
        let (doc_t, _) = self.position(t);
        self.next_change(t, doc_t, Validity::Full, Default::default())
    }

    pub fn next_seen(&self, t: i64) -> Option<i64> {
        let (doc_t, _) = self.position(t);
        let written = self.next_change(t, doc_t, Validity::Landed, Default::default());
        [written, self.next_filmed(t)].into_iter().flatten().min()
    }

    fn next_filmed(&self, t: i64) -> Option<i64> {
        let flat = |plan: &&Plan| plan.cameras.iter().any(Camera::orthographic);
        let plan = self.shots.as_deref().filter(flat)?;
        if plan.stage.iter().any(Option::is_some) {
            return plan.flat_view_moves(t);
        }
        if plan.shots.is_empty() {
            return None;
        }
        let (p, doc_t) = (self.path.at(t), self.position(t).0);
        let next = plan.flat_view_moves(doc_t);
        let next = across_passes(&self.motion.transport, (p, doc_t), next);
        self.path.until(t, next)
    }

    pub fn rests_at(&self) -> i64 {
        let tr = self.motion.transport;
        let passes = if tr.ping_pong { 2 } else { i64::from(tr.wrap) };
        let keyed = self.motion.channels.iter();
        let keyed = keyed.filter_map(|c| c.curve.keys.last()).map(|k| k.t);
        let keyed = keyed.chain(self.shots.iter().flat_map(|plan| plan.ends()));
        let end = match tr.span {
            None => keyed.max(),
            Some(span) => (passes == 0).then(|| tr.start + span),
        };
        let end = end.map(|end| self.path.clock_end(end).unwrap_or_else(|| self.path.last()));
        let follows = self.channel_follows.iter().flatten();
        let staggered = self.staggered.iter().map(|s| &s.follow);
        let landed = follows.chain(staggered).filter_map(Follow::lands);
        let ramped = self.ramps.iter().map(|r| r.end);
        let entered = self.options.input.iter().map(|entry| entry.t);
        let ends = (landed.chain(ramped).chain(entered)).chain(end);
        let rests = ends.chain(self.inputs.lands()).fold(tr.start, i64::max);
        let pass = tr.span.map(|span| span * passes).filter(|pass| *pass > 0);
        rests + pass.map_or(0, |pass| (tr.start - rests).rem_euclid(pass))
    }

    pub(crate) fn next_change(
        &self,
        t: i64,
        doc_t: i64,
        validity: Validity,
        counts: Counts<'_>,
    ) -> Option<i64> {
        if validity == Validity::Unasked {
            return None;
        }
        match &self.other_times {
            Some(read) if read.flows(self, t, doc_t) => Some(t + 1),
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
        let openings = read.growing.iter().flat_map(|id| read.openings(self, id));
        let begun = openings.flat_map(|(at, _)| [at, at + 1]);
        let begun = begun.filter(|at| *at > then).min();
        let next = [written, turned, landed, begun].into_iter().flatten().min();
        next.map(|at| (at - read.ahead).max(t + 1))
    }
}
