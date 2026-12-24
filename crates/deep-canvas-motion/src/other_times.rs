use deep_canvas::document::entries_in;
use deep_canvas::grammar::FLICKS_PER_SECOND;
use deep_canvas::schedule::core_ops::Datum;
use deep_canvas::schedule::Val;
use deep_canvas_marks::fields::Parallax;
use serde_json::{Map, Value};

use crate::eval::{evaluated, Counts, Validity};
use crate::program::{Program, State};
use crate::{held, trail};

#[derive(Clone, Debug, PartialEq)]
pub(crate) struct OtherTimes {
    pub(crate) document: Map<String, Value>,
    turns: Vec<i64>,
    behind: i64,
    ahead: i64,
    flows: bool,
}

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
    pub(crate) fn of(doc: &Map<String, Value>) -> Option<OtherTimes> {
        let items = || entries_in(doc.get("items")).map(|(_, item)| item);
        let drifts = |item: &Value| {
            let drift = item.pointer("/params/parallax/drift");
            let mut axes = drift.and_then(Value::as_array).into_iter().flatten();
            axes.any(|u| u.as_f64().is_some_and(|u| u != 0.0))
        };
        let reaches = || items().flat_map(|i| [held::reach_of(doc, i), trail::reach_of(i)]);
        items().any(reads_other_times).then(|| OtherTimes {
            document: doc.clone(),
            turns: items().flat_map(|i| held::turn_times(doc, i)).collect(),
            behind: reaches().flatten().fold(0, i64::max),
            ahead: reaches().flatten().map(|r| -r).fold(0, i64::max),
            flows: items().any(|i| drifts(i) || trail::grows(i)),
        })
    }
}

type Edited = (Vec<String>, Datum);

fn param(name: &str, value: Value) -> Edited {
    let path = vec!["params".to_string(), name.to_string()];
    (path, Datum::Typed(Val::json(value)))
}

pub(crate) fn edits(
    program: &Program,
    state: &State,
    (id, item): (&str, &Value),
    reduced: bool,
    rows_at: i64,
) -> Vec<Edited> {
    let mut out = Vec::new();
    let Some(read) = &program.other_times else {
        return out;
    };
    let doc = &read.document;
    if held::hidden(doc, id, item, state.doc_t) {
        out.push((vec!["visible".into()], Datum::Bool(false)));
    }
    if !reads_other_times(item) {
        return out;
    }
    let rows = program.rows.iter().filter(|r| r.item == id);
    out.extend(
        rows.flat_map(|r| r.shown(rows_at))
            .map(|(n, v)| param(n, v)),
    );
    let own = Map::from_iter([(id.to_string(), item.clone())]);
    let own = &evaluated(own, program, state)[id];
    if trail::is_flat(own) {
        let drawn = trail::drawn((doc, program, state.t), id, &own["params"]);
        out.extend(drawn.into_iter().map(|(n, v)| param(n, v)));
    }
    if !reduced {
        let from = trail::place(program, id, state.t);
        let mut copies = held::echoed(doc, program, state, id, own);
        for at in copies.values_mut().map(|copy| &mut copy["at"]["pos"]) {
            for axis in 0..2 {
                at[axis] = Value::from(at[axis].as_f64().unwrap_or(0.0) - from[axis]);
            }
        }
        if !copies.is_empty() {
            out.push(param("echoes", Value::Object(copies)));
        }
    }
    out
}

impl Program {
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
        let Some(read) = &self.other_times else {
            return self.next_written(t, doc_t, validity, counts);
        };
        let then = t - read.behind;
        let (doc_then, _) = self.position(then);
        let written = self.next_written(then, doc_then, validity, counts);
        let written = written.map(|at| (at - read.ahead).max(t + 1));
        let tr = &self.motion.transport;
        let wraps = tr.span.filter(|_| tr.wrap).map(|span| tr.start + span);
        let turns = read.turns.iter().copied().chain(wraps);
        let turned = turns.filter(|at| *at > doc_t).min();
        let turned = match read.turns.is_empty() {
            true => None,
            false if tr.ping_pong => Some(t + 1),
            false => turned.map(|at| at + t - doc_t),
        };
        let landed = self.rows.iter().filter_map(|rows| rows.next(t)).min();
        let flowed = read.flows.then_some(t + 1);
        [written, turned, landed, flowed]
            .into_iter()
            .flatten()
            .min()
    }
}
