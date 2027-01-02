//! `deep-show canvas` (#806): the hub's canvas side, long-lived. Its world (a scenario's fields but
//! `calls`, `clock` and `at`) is the hub's: the sessions it bound, the documents it minted, the
//! record's objects, the claims, the window and card. Each call is played once, on the clock the
//! side keeps, by the hub that played the call before it (#3262), and answered with its reply, so
//! the replies are the stand-in's for the kept calls in the same order: when the world changes
//! what a kept call did, that hub is let go and the next call's plays the kept calls again first.
//! A fault holds a call each time it is played.

use super::*;
use std::collections::BTreeSet;
use std::sync::{mpsc, Arc, Condvar, Mutex};

/// The virtual display clock `canvas` plays its calls on (#806): 120 Hz, the latch 2 ms before vsync,
/// half a millisecond a check, and each call ten frames after the one before, so a patch is current
/// at a latch before the next call arrives, as on the stand-in's clock (#384, #96).
const CANVAS_CLOCK: (i64, i64, i64) = (120, 1_411_200, 352_800);
const CANVAS_SPACING: i64 = 10 * (shared::FLICKS / 120);

const LIVE_QUOTA: shared::Quota = shared::Quota {
    patches_per_s: None,
    items: Some(100_000),
    msg_bytes: Some(4 << 20),
    docs: Some(256),
};

/// #2694: calls that change no document, session, window or terminal state. Each is answered at
/// its time and not kept: playing it again would change no later reply. deep_query is one (#2896):
/// its cursor is a row index on the revision it names, and a walk paged to fit its client would
/// otherwise evaluate every earlier page again on each new one. A render-back is one (#3262): it
/// mints no revision and writes nothing but its snapshot, by hash.
const READS: [&str; 11] = [
    "deep_kinds",
    "scope",
    "cells",
    "cell",
    "updates",
    "select",
    "find",
    "revisions",
    "deep_query",
    "render_back",
    "live_run",
];

const QUIET: std::time::Duration = std::time::Duration::from_secs(2);

struct CanvasSide {
    /// The world but its record's objects, which `record` holds.
    world: Map<String, Value>,
    /// The world's record objects (#1868): read once when the hub sends its world, then shared by
    /// every call's scenario, so a call that draws nothing from the record pays nothing for it.
    record: std::sync::Arc<BTreeMap<String, RecordObject>>,
    /// The world's documents the hub's record holds (#1721), read from the evidence store when they
    /// change and then shared by every call's scenario.
    recorded: std::sync::Arc<BTreeMap<String, Vec<shared::Recorded>>>,
    /// #2694: the calls kept to play again, each at the time it was first played; #1416: the
    /// newest whole and each older one as a reverse delta, rebuilt only by a hub that plays them.
    calls: crate::hub::delta::Stack,
    /// #2694: the calls played, reads included: the clock moves one spacing with each.
    clock: i64,
    lag: BTreeMap<String, i64>,
    framed: Option<String>,
    sessions_held: Map<String, Value>,
    bound: BTreeMap<String, BTreeSet<Option<String>>>,
    shown_at: BTreeMap<String, Shown>,
    answered_layers: hub::presented::AnsweredLayers,
    again: BTreeSet<String>,
    reread: bool,
    beside_world: Option<Arc<World>>,
    listings: BTreeMap<String, String>,
}

struct Shown {
    t: i64,
    audit: bool,
    drawn: bool,
    evals: Vec<Map<String, Value>>,
}

struct Line {
    seq: u64,
    id: Option<Value>,
    line: Option<Map<String, Value>>,
}

struct World {
    input: Map<String, Value>,
    record: Arc<BTreeMap<String, RecordObject>>,
    recorded: Arc<BTreeMap<String, Vec<shared::Recorded>>>,
}

enum Work {
    Back(crate::ask::Back),
    Call(Call),
}

struct Beside {
    world: Arc<World>,
    work: Work,
    look: deep_canvas_marks::look::Look,
    look_def: Option<Value>,
    packs: deep_canvas::document::Packs,
    light_cost: Arc<Mutex<crate::scene3d::LightCost>>,
    now: i64,
    held: usize,
    played: Vec<Value>,
}

struct Job {
    seq: u64,
    id: Option<Value>,
    ran: u64,
    beside: Beside,
}

enum Turn {
    Answer(Value),
    Unwritten(Value),
    Beside(Box<Beside>),
}

struct Answers {
    started: Instant,
    lines: Mutex<Unanswered>,
    idle: Condvar,
}

#[derive(Default)]
struct Unanswered {
    seqs: BTreeSet<u64>,
    syncs: Vec<(u64, Option<Value>)>,
    beside: usize,
}

/// Answers `deep-show canvas`'s lines: `next` gives each line (`None` for one that isn't UTF-8)
/// until the input ends. A call is played on the hub that played the calls before it (#3262), a
/// read at its time as any other (#2694), a render-back drawn beside them on a hub of its own; a
/// fresh hub plays the kept calls first when there is none, or when the world changed what one did.
pub(super) fn serve(startup: &'static Startup, mut next: impl FnMut() -> Option<Option<String>>) {
    let answers = Answers {
        started: Instant::now(),
        lines: Mutex::default(),
        idle: Condvar::new(),
    };
    let (lines, read) = mpsc::channel();
    std::thread::scope(|scope| {
        let answers = &answers;
        scope.spawn(move || play_lines(startup, read, answers, scope));
        let mut seq = 0;
        while let Some(line) = next() {
            seq += 1;
            let mut line = object(line);
            let id = line.as_mut().and_then(|input| input.remove("id"));
            if line.as_ref().is_some_and(is_sync) {
                answers.sync(seq, id);
                continue;
            }
            answers.read(seq);
            if lines.send(Line { seq, id, line }).is_err() {
                break;
            }
        }
        drop(lines);
    });
}

fn play_lines<'scope>(
    startup: &'static Startup,
    read: mpsc::Receiver<Line>,
    answers: &'scope Answers,
    scope: &'scope std::thread::Scope<'scope, '_>,
) {
    let _ends = EndsOnPanic;
    let mut side = CanvasSide::new();
    // #3262: a world of nothing, which outlives every world the hub sends: the kept hub reads it
    // between two calls' scenarios, while the side takes a line that isn't a call.
    let nowhere = side
        .scenario(false, false)
        .expect("the side's first world is a scenario");
    let (jobs, queue) = mpsc::channel::<Job>();
    let queue = Arc::new(Mutex::new(queue));
    let most = deep_threads::cap().unwrap_or_else(crate::workers::performance_cores);
    let mut threads = 0;
    let mut aside = |job: Job| {
        if answers.beside() > threads && threads < most {
            let queue = queue.clone();
            scope.spawn(move || play_beside(startup, &queue, answers));
            threads += 1;
        }
        let _ = jobs.send(job);
    };
    let mut kept: Option<hub::Hub> = None;
    let mut carried = None;
    while let Some(Line { seq, id, line }) =
        (carried.take()).or_else(|| next_line(&read, kept.as_mut()))
    {
        let call = match line.map(|input| side.line(input, &mut kept)) {
            None => {
                answers.answer(seq, id, bad_input(), None);
                continue;
            }
            Some(Err(answered)) => {
                answers.answer(seq, id, answered, None);
                continue;
            }
            Some(Ok(call)) => call,
        };
        let Some(scenario) = side.scenario(true, false) else {
            answers.answer(seq, id, bad_input(), None);
            continue;
        };
        let mut replayed = Vec::new();
        let carried_on = kept.take().map(|hub| hub.onto(&scenario, startup));
        let mut hub = match carried_on.and_then(|hub| side.reevaluated(hub, &mut replayed)) {
            Some(hub) => hub,
            None => {
                let Some(played) = side.scenario(true, true) else {
                    answers.answer(seq, id, bad_input(), None);
                    continue;
                };
                let mut hub = hub::Hub::new(&played, startup);
                hub.run_calls();
                replayed = side.docs_kept();
                hub.closures.named = side.listings.clone();
                hub.onto(&scenario, startup)
            }
        };
        let (mut seq, mut id, mut call) = (seq, id, call);
        let saved = loop {
            let begin = |alone: bool| {
                if alone {
                    answers.idle();
                }
                answers.now()
            };
            match side.play(
                &mut hub,
                startup,
                call,
                std::mem::take(&mut replayed),
                begin,
            ) {
                (ran, Turn::Answer(reply)) => answers.answer(seq, id, reply, Some(ran)),
                (ran, Turn::Unwritten(reply)) => {
                    answers.answer(seq, id, reply, Some(ran));
                    break false;
                }
                (ran, Turn::Beside(beside)) => aside(Job {
                    seq,
                    id,
                    ran,
                    beside: *beside,
                }),
            }
            let Some(next) = next_line(&read, Some(&mut hub)) else {
                return;
            };
            match next.line.map(call_of) {
                Some(Ok(next_call)) => (seq, id, call) = (next.seq, next.id, next_call),
                line => {
                    let line = line.map(|input| input.unwrap_or_else(|input| input));
                    carried = Some(Line { line, ..next });
                    break true;
                }
            }
        };
        kept = saved.then(|| hub.onto(&nowhere, startup));
    }
}

fn next_line(read: &mpsc::Receiver<Line>, hub: Option<&mut hub::Hub>) -> Option<Line> {
    let gpu = hub.and_then(|hub| hub.gpu3.as_mut()?.as_mut());
    let Some((used, gpu)) = gpu.and_then(|gpu| Some((gpu.used?, gpu))) else {
        return read.recv().ok();
    };
    match read.recv_timeout(QUIET.saturating_sub(used.elapsed())) {
        Err(mpsc::RecvTimeoutError::Timeout) => {
            gpu.free_targets();
            read.recv().ok()
        }
        line => line.ok(),
    }
}

fn play_beside(startup: &'static Startup, queue: &Mutex<mpsc::Receiver<Job>>, answers: &Answers) {
    let _ends = EndsOnPanic;
    let nowhere = CanvasSide::new()
        .scenario(false, false)
        .expect("the side's first world is a scenario");
    let take = |hub: Option<&mut hub::Hub>| {
        let ready = queue.try_lock().ok().and_then(|jobs| jobs.try_recv().ok());
        ready.or_else(|| {
            if let Some(gpu) = hub.and_then(|hub| hub.gpu3.as_mut()?.as_mut()) {
                gpu.free_targets();
            }
            queue.lock().ok()?.recv().ok()
        })
    };
    let mut kept: Option<hub::Hub> = None;
    let mut carried = None;
    while let Some(job) = carried.take().or_else(|| take(kept.as_mut())) {
        let world = job.beside.world.clone();
        let Some(scenario) = world.scenario() else {
            answers.played_beside(job.seq, job.id, job.ran, bad_input());
            continue;
        };
        let mut hub = match kept.take() {
            Some(hub) => hub.onto(&scenario, startup),
            None => hub::Hub::new(&scenario, startup),
        };
        let mut job = job;
        loop {
            let (seq, id, ran) = (job.seq, job.id, job.ran);
            answers.played_beside(seq, id, ran, job.beside.played_on(&mut hub));
            match take(Some(&mut hub)) {
                Some(next) if Arc::ptr_eq(&next.beside.world, &world) => job = next,
                Some(next) => {
                    carried = Some(next);
                    break;
                }
                None => return,
            }
        }
        kept = Some(hub.onto(&nowhere, startup));
    }
}

struct EndsOnPanic;

impl Drop for EndsOnPanic {
    fn drop(&mut self) {
        if std::thread::panicking() {
            std::process::exit(101);
        }
    }
}

fn is_sync(line: &Map<String, Value>) -> bool {
    line.contains_key("sync") && !line.contains_key("call") && !line.contains_key("world")
}

impl Beside {
    fn played_on(self, hub: &mut hub::Hub) -> Value {
        hub.look = self.look;
        hub.look_def = self.look_def;
        hub.packs = self.packs;
        hub.light_cost = self.light_cost;
        hub.now = self.now;
        let reply = match self.work {
            Work::Back(_) if hub.scenario.planted == Some(Planted::BesidePanics) => {
                panic!("planted: a render-back panics beside the line")
            }
            Work::Back(back) => hub.drawn_back(&back),
            Work::Call(call) => hub.call(&call),
        };
        json!({"ok": true, "reply": reply, "presented": null, "held": self.held, "played": self.played})
    }
}

impl World {
    fn scenario(&self) -> Option<Scenario> {
        let mut scenario = scenario(&self.input)?;
        scenario.record = self.record.clone();
        scenario.recorded = self.recorded.clone();
        for session in scenario.sessions.keys() {
            scenario.quotas.entry(session.clone()).or_insert(LIVE_QUOTA);
        }
        Some(scenario)
    }
}

impl Answers {
    fn write(&self, answer: Value) {
        drop(writeln!(std::io::stdout(), "{answer}"));
    }

    fn now(&self) -> u64 {
        self.started.elapsed().as_micros() as u64
    }

    fn held(&self) -> std::sync::MutexGuard<'_, Unanswered> {
        self.lines
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    fn read(&self, seq: u64) {
        self.held().seqs.insert(seq);
    }

    fn answer(&self, seq: u64, id: Option<Value>, mut reply: Value, ran: Option<u64>) {
        let mut lines = self.held();
        if let Some(reply) = reply.as_object_mut() {
            reply.entry("played").or_insert(json!([]));
            if let Some(start) = ran {
                reply.insert("ran".into(), json!([start, self.now()]));
            }
        }
        if let Some(id) = id {
            reply["id"] = id;
        }
        self.write(reply);
        lines.seqs.remove(&seq);
        let first = lines.seqs.first().copied().unwrap_or(u64::MAX);
        let syncs = std::mem::take(&mut lines.syncs);
        let (due, held): (Vec<_>, Vec<_>) = syncs.into_iter().partition(|(s, _)| *s < first);
        lines.syncs = held;
        for (_, id) in due {
            self.write(synced(id));
        }
    }

    fn sync(&self, seq: u64, id: Option<Value>) {
        let mut lines = self.held();
        match lines.seqs.first().is_some_and(|first| *first < seq) {
            true => lines.syncs.push((seq, id)),
            false => self.write(synced(id)),
        }
    }

    fn beside(&self) -> usize {
        let mut lines = self.held();
        lines.beside += 1;
        lines.beside
    }

    fn played_beside(&self, seq: u64, id: Option<Value>, ran: u64, answer: Value) {
        self.answer(seq, id, answer, Some(ran));
        let mut lines = self.held();
        lines.beside -= 1;
        if lines.beside == 0 {
            self.idle.notify_all();
        }
    }

    fn idle(&self) {
        let mut lines = self.held();
        while lines.beside > 0 {
            lines = (self.idle.wait(lines)).unwrap_or_else(std::sync::PoisonError::into_inner);
        }
    }
}

fn synced(id: Option<Value>) -> Value {
    let mut answer = json!({"ok": true, "sync": true});
    if let Some(id) = id {
        answer["id"] = id;
    }
    answer
}

impl CanvasSide {
    fn new() -> CanvasSide {
        CanvasSide {
            world: Map::from_iter([("evidence".to_string(), json!(""))]),
            record: Default::default(),
            recorded: Default::default(),
            calls: Default::default(),
            clock: 0,
            lag: BTreeMap::new(),
            framed: None,
            sessions_held: Map::new(),
            bound: BTreeMap::new(),
            shown_at: BTreeMap::new(),
            answered_layers: Default::default(),
            again: BTreeSet::new(),
            reread: false,
            beside_world: None,
            listings: BTreeMap::new(),
        }
    }

    /// The world as a scenario on the side's clock: with its fault or without, and after the kept
    /// calls or none.
    fn scenario(&self, fault: bool, calls: bool) -> Option<Scenario> {
        self.world_of(fault, calls).scenario()
    }

    fn world_beside(&mut self) -> Arc<World> {
        if self.beside_world.is_none() {
            self.beside_world = Some(Arc::new(self.world_of(true, false)));
        }
        self.beside_world.clone().expect("set above")
    }

    fn world_of(&self, fault: bool, calls: bool) -> World {
        let mut input = self.world.clone();
        if !fault {
            input.remove("fault");
        }
        let (refresh_hz, lead, check) = CANVAS_CLOCK;
        input.insert(
            "clock".into(),
            json!({"refresh_hz": refresh_hz, "lead": lead, "check": check}),
        );
        let calls: Vec<Value> = match calls {
            true => {
                let mut calls: Vec<Value> = self.calls.newest_first().collect();
                calls.reverse();
                calls
            }
            false => Vec::new(),
        };
        if !calls.is_empty() {
            input.insert("sessions".into(), self.sessions_played(&input));
        }
        input.insert("calls".into(), Value::Array(calls));
        World {
            input,
            record: self.record.clone(),
            recorded: self.recorded.clone(),
        }
    }

    fn sessions_played(&self, world: &Map<String, Value>) -> Value {
        let none = Map::new();
        let now = part(world, "sessions", &none);
        let mut sessions = self.sessions_held.clone();
        sessions.extend(now.clone());
        Value::Object(sessions)
    }

    fn docs_kept(&self) -> Vec<Value> {
        let mut docs: Vec<Value> = (self.calls.newest_first())
            .map(|call| call.get("doc").cloned().unwrap_or(Value::Null))
            .collect();
        docs.reverse();
        docs
    }

    fn reevaluated<'b>(
        &mut self,
        mut hub: hub::Hub<'b>,
        played: &mut Vec<Value>,
    ) -> Option<hub::Hub<'b>> {
        if std::mem::take(&mut self.reread) {
            hub.reread();
        }
        for doc in std::mem::take(&mut self.again) {
            let shown = self.shown_at.get(&doc)?;
            if !hub.reevaluate(&doc, shown) {
                return None;
            }
            played.push(json!(doc));
            let now = hub.now;
            for eval in &shown.evals {
                hub.now = eval.get("at").and_then(Value::as_i64).unwrap_or(now);
                hub.call(&crate::call(eval)?);
                played.push(json!(doc));
            }
            hub.now = now;
        }
        Some(hub)
    }

    fn keep(&mut self, call: Map<String, Value>) {
        let draws = (call.get("call")).is_none_or(|name| name != "input" && name != "scope");
        let doc = call.get("doc").and_then(Value::as_str).filter(|_| draws);
        let doc = doc.map(str::to_string);
        let call = Value::Object(call);
        let text = call.to_string();
        for (handle, docs) in self.bound.iter_mut() {
            if text.contains(quoted(handle).as_str()) {
                docs.insert(doc.clone());
            }
        }
        if let Some(doc) = doc {
            match (self.shown_at.get_mut(&doc), call.as_object()) {
                (Some(shown), Some(eval)) if call["call"] == "eval" => {
                    shown.evals.push(eval.clone())
                }
                _ => drop(self.shown_at.remove(&doc)),
            }
        }
        self.calls.push(call);
    }

    fn rebind(&mut self, record: &BTreeMap<String, RecordObject>, kept: &mut Option<hub::Hub>) {
        let moved = |a: &RecordObject, b: &RecordObject| {
            (a.state.as_ref(), a.value, a.as_of) != (b.state.as_ref(), b.value, b.as_of)
        };
        self.reread |= !self.record.keys().eq(record.keys());
        for (handle, was) in self.record.iter() {
            let Some(_) = record.get(handle).filter(|now| moved(was, now)) else {
                continue;
            };
            self.reread = true;
            for doc in self.bound.get(handle).into_iter().flatten() {
                match doc {
                    Some(doc) => drop(self.again.insert(doc.clone())),
                    None => *kept = None,
                }
            }
        }
        self.bound.retain(|handle, _| record.contains_key(handle));
        for handle in record.keys().filter(|h| !self.record.contains_key(*h)) {
            let docs = match kept {
                Some(_) => BTreeSet::new(),
                None => (self.naming(handle))
                    .map(|call| call.get("doc").and_then(Value::as_str).map(str::to_string))
                    .collect(),
            };
            self.bound.insert(handle.clone(), docs);
        }
        if kept.is_none() {
            self.again.clear();
            self.reread = false;
        }
    }

    /// Stamps a call with its time, one spacing after the call before it, and gives what its own time gained.
    fn timed(&mut self, call: &mut Map<String, Value>) -> i64 {
        let name = call.get("call").and_then(Value::as_str);
        let name = name.unwrap_or_default().to_owned();
        // deep_query's `at` is the times it reads, geometry's and fn's what they read at (#1718).
        let key = match ["deep_query", "geometry", "fn", "deep_kinds"].contains(&name.as_str()) {
            true => "arrives",
            false => "at",
        };
        let framed = ["input", "scope", "pointer_lock"].contains(&name.as_str());
        let own = call.get("at").and_then(Value::as_i64).filter(|_| framed);
        let late = own.map(|own| {
            let doc = call.get("doc").and_then(Value::as_str).unwrap_or_default();
            let last = self.framed.replace(doc.to_owned());
            let lag = self.lag.entry(doc.to_owned()).or_default();
            let least = self.clock + 1 - own;
            *lag = match last.is_some_and(|last| last != doc) {
                true => least,
                false => least.max(*lag),
            };
            *lag
        });
        self.clock = (own.zip(late)).map_or(self.clock + CANVAS_SPACING, |(own, late)| own + late);
        call.insert(key.into(), json!(self.clock));
        if let (Some(late), "input") = (late, name.as_str()) {
            call.insert("late".into(), json!(late));
        }
        late.unwrap_or(0)
    }

    /// A line answered here (the world, a line that can't be read), or the call it holds. A world
    /// that changes what a kept call did lets `kept` go (#3262).
    fn line(
        &mut self,
        input: Map<String, Value>,
        kept: &mut Option<hub::Hub>,
    ) -> Result<Map<String, Value>, Value> {
        let mut input = match call_of(input) {
            Ok(call) => return Ok(call),
            Err(input) => input,
        };
        let Some(Value::Object(mut world)) = input.remove("world") else {
            return Err(bad_input());
        };
        // The record's objects are read here, once; a replay's run entries (a list) stay in the world.
        let record = match world.get("record") {
            Some(Value::Object(_)) => {
                let record = record_objects(&world).ok_or_else(bad_input)?;
                world.remove("record");
                record
            }
            _ => BTreeMap::new(),
        };
        let recorded = match world.get("docs") == self.world.get("docs") {
            true => self.recorded.clone(),
            false => std::sync::Arc::new(shared::recorded(&world).ok_or_else(bad_input)?),
        };
        let before = std::mem::replace(&mut self.world, world);
        if self.scenario(false, false).is_none() {
            self.world = before;
            return Err(bad_input());
        }
        *kept = (kept.take()).filter(|_| self.played_the_same(&before, &record));
        if self.calls.count() > 0 {
            let none = Map::new();
            let played_in = part(&before, "sessions", &none).clone();
            self.sessions_held.extend(played_in);
        }
        self.rebind(&record, kept);
        self.record = std::sync::Arc::new(record);
        self.recorded = recorded;
        self.beside_world = None;
        Err(json!({"ok": true}))
    }

    /// #3262: whether a fresh hub would play the kept calls in the world as it is now, with the
    /// record's objects `record`, as they were played in `before` with the side's own. So it is
    /// when nothing differs but a session new, ended or back as held (#4214), a document newly on
    /// a panel, slot fills and record values (read live or re-checked), and no kept call names a
    /// new session, object or owner, or colors an item by a state that moved.
    fn played_the_same(
        &self,
        before: &Map<String, Value>,
        record: &BTreeMap<String, RecordObject>,
    ) -> bool {
        let none = Map::new();
        let held = |world: &Map<String, Value>, other: &Map<String, Value>| {
            let read = |k: &str| ["sessions", "docs", "installed"].contains(&k);
            (world.iter()).all(|(k, v)| read(k) || other.get(k) == Some(v))
        };
        if !held(before, &self.world) || !held(&self.world, before) {
            return false;
        }
        let (was, is) = (
            part(before, "sessions", &none),
            part(&self.world, "sessions", &none),
        );
        if was
            .iter()
            .any(|(id, s)| is.get(id).is_some_and(|now| now != s))
        {
            return false;
        }
        for (id, s) in is.iter().filter(|(id, _)| !was.contains_key(*id)) {
            // A writer is found by its thread, and a call that draws for no session in particular
            // takes the first there is.
            let thread =
                (is.iter()).any(|(other, o)| other != id && o.get("thread") == s.get("thread"));
            let back = self.sessions_held.get(id) == Some(s);
            if was.is_empty() || thread || (!back && self.names(id)) {
                return false;
            }
        }
        let (was, is) = (
            part(before, "docs", &none),
            part(&self.world, "docs", &none),
        );
        if was.iter().any(|(id, d)| is.get(id) != Some(d)) {
            return false;
        }
        for (id, d) in is.iter().filter(|(id, _)| !was.contains_key(*id)) {
            // One stored at revision 0, minted for a claim or linked is opened with the hub.
            let on_panel = (d.as_object()).is_some_and(|d| d.len() == 1 && d.contains_key("panel"));
            // A document holds a doc ID in lower case.
            let lower = id.to_ascii_lowercase();
            if !on_panel || self.names(id) || (lower != *id && self.names(&lower)) {
                return false;
            }
        }
        let mut changed = (self.record.iter())
            .filter(|&(h, o)| {
                record
                    .get(h)
                    .is_none_or(|n| n.session != o.session || n.state != o.state && self.colors(h))
            })
            .map(|(handle, _)| handle)
            .chain(record.keys().filter(|&h| !self.record.contains_key(h)));
        !changed.any(|handle| self.names(handle))
    }

    /// Whether a kept call names `id`: what a kept call read of the world, it read by a name it holds.
    fn names(&self, id: &str) -> bool {
        id.is_empty() || self.naming(id).next().is_some()
    }

    fn colors(&self, id: &str) -> bool {
        self.naming(id)
            .any(|call| call.to_string().contains("status_bindings"))
    }

    fn naming<'s>(&'s self, id: &str) -> impl Iterator<Item = Value> + 's {
        let text = quoted(id);
        (self.calls.newest_first()).filter(move |call| call.to_string().contains(text.as_str()))
    }

    /// Plays one call on `hub`, which has played every kept call before it, at its time, as
    /// `run_calls` plays a call that arrives alone on the side's clock: its answer, or that of a
    /// call that can't be read.
    fn play(
        &mut self,
        hub: &mut hub::Hub,
        startup: &Startup,
        mut call: Map<String, Value>,
        replayed: Vec<Value>,
        begin: impl FnOnce(bool) -> u64,
    ) -> (u64, Turn) {
        let out = call.remove("out");
        let room = room(&mut call);
        let scale = display_scale(&mut call);
        if call.get("call").and_then(Value::as_str) == Some("presented") {
            let doc = call.get("doc").and_then(Value::as_str);
            doc.into_iter().for_each(|doc| hub.wake_panel(doc));
            let presented = doc.and_then(|doc| hub.presented_revision(doc, scale));
            let presented = presented.map(|p| self.answered_layers.only_changed(p));
            let held = self.calls.count();
            let answer = json!({"ok": true, "reply": {}, "presented": presented, "held": held, "played": replayed});
            return (begin(false), Turn::Answer(answer));
        }
        let moved_on = self.timed(&mut call);
        let Some(parsed) = crate::call(&call) else {
            let bad = json!({"ok": false, "code": "bad_input", "played": replayed});
            return (begin(false), Turn::Answer(bad));
        };
        let planted = |p: Planted| hub.scenario.planted == Some(p);
        let elsewhere = match &parsed {
            Call::Patch(_) => planted(Planted::TwoCallsOnOneDocument),
            Call::Show(show) => show.check && planted(Planted::CheckBesidePatch),
            _ => false,
        } && out.is_none();
        let beside = elsewhere
            || matches!(
                parsed,
                Call::Patch(_) | Call::RenderBack { .. } | Call::Revisions(_)
            );
        let ran = begin(!beside || out.is_some());
        let at = self.clock;
        let doc = call.get("doc").and_then(Value::as_str).map(str::to_string);
        let session = call
            .get("session")
            .and_then(Value::as_str)
            .map(str::to_string);
        let name = call.get("call").and_then(Value::as_str).unwrap_or_default();
        let turns = matches!(&parsed, Call::Scope(panel, Some(doc)) if hub.turns_to(panel, doc));
        let read = (READS.contains(&name) && !turns)
            || (name == "live_tick" && call["answers"].as_array().is_some_and(Vec::is_empty));
        let out = (out.as_ref().and_then(Value::as_str)).filter(|_| hub.scenario.window.is_some());
        if !read || out.is_some() {
            self.keep(call);
        }
        let mut played = replayed;
        played.extend(out.map(|_| self.docs_kept()).unwrap_or_default());
        played.push(doc.as_ref().map_or(Value::Null, |d| json!(d)));
        // The window as the calls leave it, drawn and written to `out` by a hub of its own, which
        // plays them all: drawing the window changes the hub that draws it.
        let drawn = out.map(|out| match self.scenario(true, true) {
            Some(all) => screen(&all, startup, out, 0, 1.0),
            None => bad_input(),
        });
        if read && drawn.is_some() {
            self.calls.pop();
        }
        hub.arrive(at);
        hub.closures.unwritten.set(false);
        let undoes = matches!(&parsed, Call::Patch(p) if matches!(p.body, hub::Body::Undo { .. }));
        hub.closures.held_to_files.set(!undoes);
        if elsewhere {
            return (
                ran,
                Turn::Beside(Box::new(self.beside(hub, Work::Call(parsed), played))),
            );
        }
        query::set_room(room);
        let stood = doc.as_deref().map(|doc| hub.current_rev(doc));
        let reply = match &parsed {
            // A patch that has a writer, and any patch in the planted one queue, waits for the
            // checker, one check: the checker is free, since no call arrives within a check of it.
            Call::Patch(patch) => {
                let fifo = hub.scenario.planted == Some(Planted::OneFifoCheckQueue);
                let checked = match fifo || hub.writer(&patch.via).is_some() {
                    true => at + CANVAS_CLOCK.2,
                    false => at,
                };
                hub.now = checked;
                let mut reply = hub.patch_with_closure(patch, Some(at), checked);
                hub.stamp(&mut reply);
                hub::Played::Answered(reply)
            }
            call if drawn.is_some() => hub::Played::Answered(hub.call(call)),
            call => hub.reply_or_back(call),
        };
        let mut reply = reply;
        if let (Call::Input { panel, t, .. }, hub::Played::Answered(answered)) =
            (&parsed, &mut reply)
        {
            let named = |doc: &String| hub.panel_doc(panel).as_ref() == Some(doc);
            if doc.as_ref().is_none_or(named) {
                hub.present_entries((panel, t.is_some()), answered, session.as_deref(), scale);
            }
        }
        query::set_room(None);
        let mut reply = match reply {
            hub::Played::Answered(reply) => reply,
            hub::Played::Drawing(back) => {
                return (
                    ran,
                    Turn::Beside(Box::new(self.beside(hub, Work::Back(back), played))),
                );
            }
        };
        if matches!(parsed, Call::Show(_) | Call::Patch(_) | Call::Mode(..))
            && reply["outcome"] == "refused"
            && stood == doc.as_deref().map(|doc| hub.current_rev(doc))
        {
            self.keep_refused(&reply);
        }
        if let Some(Value::Number(moves)) = reply.pointer_mut("/state/camera/moves_at") {
            *moves = (moves.as_i64().unwrap_or_default() - moved_on).into();
        }
        if let (Call::Show(show), Some(doc)) = (&parsed, &doc) {
            if show.claim.is_none() && reply["outcome"] == "presented" {
                let has = |i: fn(&hub::Include) -> bool| show.include.iter().any(i);
                let shown = Shown {
                    t: show.t,
                    audit: has(|i| matches!(i, hub::Include::Audit)),
                    drawn: has(|i| matches!(i, hub::Include::Pixels)) && hub.doc_visible(doc),
                    evals: Vec::new(),
                };
                self.shown_at.insert(doc.clone(), shown);
            }
        }
        let Some(mut drawn) = drawn else {
            let revised = doc.as_deref().filter(|_| !read);
            return (ran, self.answer(hub, reply, revised, scale, played));
        };
        // The reply is the `screen` call's own, with the picture's size and each item's box beside it.
        let Some(Value::Array(mut replies)) = drawn.get_mut("replies").map(Value::take) else {
            drawn["played"] = json!(played);
            return (ran, Turn::Answer(drawn));
        };
        let mut reply = replies.pop().unwrap_or(Value::Null);
        for k in ["width", "height", "items"] {
            reply[k] = drawn[k].take();
        }
        let held = self.calls.count();
        let answer = json!({"ok": true, "reply": reply, "held": held, "played": played});
        (ran, Turn::Answer(answer))
    }

    fn beside(&mut self, hub: &hub::Hub, work: Work, played: Vec<Value>) -> Beside {
        Beside {
            world: self.world_beside(),
            work,
            look: hub.look.clone(),
            look_def: hub.look_def.clone(),
            packs: hub.packs.clone(),
            light_cost: hub.light_cost.clone(),
            now: hub.now,
            held: self.calls.count(),
            played,
        }
    }

    /// The answer to a call `hub` played: its reply, the revision it presented and how many calls
    /// the side holds after it.
    fn answer(
        &mut self,
        hub: &mut hub::Hub,
        reply: Value,
        doc: Option<&str>,
        scale: f64,
        played: Vec<Value>,
    ) -> Turn {
        let presented = match doc {
            // #1415: a patch that changed nothing made no revision to present, nor did one that
            // wasn't applied, nor a dry run (#1721).
            Some(doc) if crate::verdict::closure::made_a_revision(&reply) => {
                let replied = reply["closure"].as_str().map(str::to_string);
                let listed = replied.or_else(|| hub.closure_listed(doc));
                let mut presented = hub.presented_revision(doc, scale);
                if hub.closures.unwritten.take() {
                    return self.taken_back(hub, doc, played);
                }
                if let (Some(presented), Some(listed)) = (&mut presented, listed) {
                    presented["closure"] = json!(listed);
                    self.listings.insert(doc.to_string(), listed);
                }
                presented
            }
            _ => None,
        };
        let presented = presented.map(|p| self.answered_layers.only_changed(p));
        let held = self.calls.count();
        Turn::Answer(
            json!({"ok": true, "reply": reply, "presented": presented, "held": held, "played": played}),
        )
    }

    fn taken_back(&mut self, hub: &hub::Hub, doc: &str, played: Vec<Value>) -> Turn {
        self.calls.pop();
        self.shown_at.remove(doc);
        let code = "evidence_unwritable";
        let what = "the evidence store took no more bytes, so the revision before this one stays";
        let issue =
            deep_canvas::document::Issue::envelope(code, "evidence".into(), Value::Null, what);
        let mut reply = json!({"outcome": "refused", "code": code,
                               "issues": [issue.to_json()], "snapshots": []});
        hub.stamp(&mut reply);
        let held = self.calls.count();
        Turn::Unwritten(
            json!({"ok": true, "reply": reply, "presented": null, "held": held, "played": played}),
        )
    }

    fn keep_refused(&mut self, reply: &Value) {
        let refused = self.calls.newest_first().next();
        self.calls.pop();
        let numbered = reply.get("rev").is_some() && reply.get("dry_run").is_none();
        if let Some(mut call) = refused.filter(|_| numbered) {
            call["refused"] = json!(true);
            self.calls.push(call);
        }
    }
}

impl hub::Hub<'_> {
    fn reread(&mut self) {
        let readings = self.readings();
        for session in self.sessions.values_mut() {
            session.set_readings(readings.clone());
        }
    }

    fn reevaluate(&mut self, doc: &str, shown: &Shown) -> bool {
        let t = shown.t;
        if self.shared.contains_key(doc) || self.asleep.contains(doc) {
            return false;
        }
        let rows = self.revisions.get(doc).map_or(&[][..], Vec::as_slice);
        let sole =
            |r: &&hub::Row| r.state == "current" && rows.iter().all(|o| o.writer == r.writer);
        let Some(stamped) = rows.last().filter(sole).map(|r| r.doc.clone()) else {
            return false;
        };
        let sealed = &self.startup.sealed;
        let checked = deep_canvas::document::check_packed(&stamped, sealed, &self.packs);
        let kept = crate::probe::notices_less_drawn(&stamped, &checked.notices);
        let skipped = crate::verdict::unknown_items(&kept);
        let mut issues = checked.issues;
        let expansions = checked.expansions;
        let form = self.checked_form(doc, &stamped, &expansions, &skipped, t, None, &mut issues);
        if issues.iter().any(|i| i.severity == "error" && !i.carried) {
            return false;
        }
        self.expansions.insert(doc.to_string(), expansions);
        match (self.forms.get(doc)).is_some_and(|stored| **stored == form) {
            true => self.load_frame(doc, t),
            false => self.make_current(doc, form, t),
        }
        if shown.audit {
            self.audit_of(doc, t);
        }
        if shown.drawn {
            self.live_drawn(doc, t);
        }
        true
    }

    /// #3262: this hub as it stands, reading another world: every field moves, and its scheduler
    /// goes on with them on `startup`'s sealed set, the one it was built on.
    fn onto<'b>(self, scenario: &'b Scenario, startup: &'b Startup) -> hub::Hub<'b> {
        hub::Hub {
            scenario,
            startup,
            sched: self.sched.on(&startup.sealed),
            revisions: self.revisions,
            shared: self.shared,
            minted: self.minted,
            asleep: self.asleep,
            unread: self.unread,
            now: self.now,
            applied_at: self.applied_at,
            written: self.written,
            look: self.look,
            look_def: self.look_def,
            display_only: self.display_only,
            mode_ids: self.mode_ids,
            renderer: self.renderer,
            inset_pictures: self.inset_pictures,
            tour_anchors: self.tour_anchors,
            shown_before: self.shown_before,
            background: self.background,
            session_state: self.session_state,
            tracks: self.tracks,
            forms: self.forms,
            loads: BTreeMap::new(),
            compares: self.compares,
            pictures: self.pictures.on(&startup.sealed),
            programs: self.programs,
            sessions: self.sessions,
            clips: self.clips,
            closures: self.closures,
            panels_shown: self.panels_shown,
            gpu3: self.gpu3,
            looks3: self.looks3,
            reduced_motion: self.reduced_motion,
            pending3d: self.pending3d,
            pending_light: self.pending_light,
            scopes: self.scopes,
            serial: self.serial,
            ring: self.ring,
            shown_at: self.shown_at,
            closed: self.closed,
            refused: self.refused,
            asks: self.asks,
            verdicts_made: self.verdicts_made,
            audit_asks: self.audit_asks,
            review: self.review,
            light_cost: self.light_cost,
            packs: self.packs,
            pack_rows: self.pack_rows,
            pack_authors: self.pack_authors,
            expansions: self.expansions,
            expansion_cache: self.expansion_cache,
            first_frames: self.first_frames,
            carried_rows: self.carried_rows,
            first_orders: self.first_orders,
            placement: self.placement,
            terms: self.terms,
            capturing: self.capturing,
            media: self.media,
            gate: self.gate,
            ports: self.ports,
            card_rearms: self.card_rearms,
            card_down: self.card_down,
            vias: self.vias,
            shapings: self.shapings,
            card_answer: self.card_answer,
            present: self.present,
            sandbox: self.sandbox,
        }
    }
}

/// A line as the JSON object it holds; `None` for one that holds none.
fn object(line: Option<String>) -> Option<Map<String, Value>> {
    match serde_json::from_str(&line?) {
        Ok(Value::Object(input)) => Some(input),
        _ => None,
    }
}

/// The call a line holds, or the line back when it holds a world or no call.
fn call_of(mut input: Map<String, Value>) -> Result<Map<String, Value>, Map<String, Value>> {
    if matches!(input.get("world"), Some(Value::Object(_))) {
        return Err(input);
    }
    match input.remove("call") {
        Some(Value::Object(call)) => Ok(call),
        _ => Err(input),
    }
}

/// A world's `key` as a map: `none` where it gives none.
fn part<'a>(
    world: &'a Map<String, Value>,
    key: &str,
    none: &'a Map<String, Value>,
) -> &'a Map<String, Value> {
    world.get(key).and_then(Value::as_object).unwrap_or(none)
}

/// #2896: the bytes a call's reply may take, a fifth under what its client keeps. It is the hub's,
/// never one of the call's fields, so it is taken off the call before the call is read or kept.
fn room(call: &mut Map<String, Value>) -> Option<usize> {
    call.remove("room")
        .and_then(|r| r.as_u64())
        .map(|r| r as usize)
}

fn display_scale(call: &mut Map<String, Value>) -> f64 {
    call.remove("scale")
        .and_then(|s| s.as_f64())
        .filter(|s| *s > 0.0)
        .unwrap_or(1.0)
}

fn quoted(id: &str) -> String {
    let text = Value::from(id).to_string();
    text[1..text.len() - 1].to_string()
}
