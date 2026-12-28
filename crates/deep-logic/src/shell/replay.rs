use deep_canvas::document::{frame_rate_of, undeclared};
use deep_canvas::expr::{Expr, Nothing};
use deep_canvas::grammar::{Time, TimeContext, FLICKS_PER_SECOND};
use serde_json::{json, Map, Value};

use super::run::STEP;
use super::{level_words, refused, Shell};

const FLICKS: f64 = FLICKS_PER_SECOND as f64;
const REPLAYS: usize = 8;
const WHERE_OPS: usize = 4096;
const DECIMALS: f64 = 1e6;

#[derive(Clone, Debug)]
pub struct Replay {
    item: String,
    kind: String,
    filter: Option<Expr>,
    pub before: i64,
    after: i64,
    rate: [i64; 2],
    pub camera: String,
    pub moves: Value,
    pub keep: Vec<String>,
    pub screen: usize,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Span {
    pub replay: usize,
    pub at: i64,
    pub hold: i64,
    pub from: i64,
    pub end: i64,
}

fn emits(doc: &Value, item: &str) -> Option<Map<String, Value>> {
    let logic = doc.pointer(&format!("/items/{item}"))?;
    let emits = logic.pointer("/params/emits").and_then(Value::as_object);
    (logic["kind"] == "logic@1").then(|| emits.cloned().unwrap_or_default())
}

fn seconds(v: &Value, default: f64) -> Option<i64> {
    let at_step_rate = TimeContext {
        frame_rate: (60, 1),
        ..TimeContext::default()
    };
    let flicks = match v {
        Value::Null => (default * FLICKS) as i64,
        Value::Number(n) => (n.as_f64()? * FLICKS).round() as i64,
        v => (Time::parse(v.as_str()?).ok()?)
            .resolve(&at_step_rate)
            .ok()?,
    };
    (flicks >= 0).then_some(flicks)
}

fn rate_of(v: &Value) -> Option<[i64; 2]> {
    let rate = match v {
        Value::Null => [1, 2],
        Value::Number(n) => [(n.as_f64()? * DECIMALS).round() as i64, DECIMALS as i64],
        v => frame_rate_of(&json!({"frame_rate": v})).map(|(p, q)| [p.into(), q.into()])?,
    };
    (0 < rate[0] && rate[0] <= rate[1]).then_some(rate)
}

fn moves_of(v: &Value) -> Option<Value> {
    let named = v.as_str().filter(|m| ["hold", "pan", "orbit"].contains(m));
    let point = |p: &Value| {
        p.as_array()
            .is_some_and(|p| p.len() == 3 && p.iter().all(Value::is_number))
    };
    let path = v["follow"].as_array();
    let rides = path.is_some_and(|p| p.iter().all(point) && p.iter().any(|q| *q != p[0]));
    match v {
        Value::Null => Some(json!("hold")),
        v => (named.is_some() || rides).then(|| v.clone()),
    }
}

impl Replay {
    fn of(shell: &Shell, i: usize, r: &Value) -> Result<Replay, Value> {
        let on = r.pointer("/on/kind").and_then(Value::as_str);
        let on = on.unwrap_or_default();
        let words = format!("the shell's replay {i}, on {on}");
        let bad = |code: &str, field: &str, what: String| {
            refused(
                code,
                format!("{words}: {what}"),
                json!({"replay": i, "field": format!("replays/{i}/{field}")}),
            )
        };
        let (item, kind) = on.split_once('.').unwrap_or((on, ""));
        let test = r.pointer("/on/where").and_then(Value::as_str);
        let filter = test
            .map(|t| Expr::compile(t, &Nothing, WHERE_OPS))
            .transpose()
            .map_err(|e| bad("bad_doc", "on/where", format!("its where: {}", e.why)))?;
        let fields: Vec<&str> = filter
            .iter()
            .flat_map(|e| &e.vars)
            .map(String::as_str)
            .collect();
        let lists: Vec<(usize, Map<String, Value>)> = (shell.levels.iter().enumerate())
            .filter_map(|(l, level)| Some((l, emits(&level.doc, item)?)))
            .collect();
        let missing = |list: &Map<String, Value>| undeclared(list, Some(&[kind.into()]), &fields);
        let heard: Vec<usize> = (lists.iter())
            .filter(|(_, list)| missing(list).is_none())
            .map(|(l, _)| *l)
            .collect();
        if heard.is_empty() {
            let (name, close) = lists
                .iter()
                .find_map(|(_, list)| missing(list))
                .unwrap_or_else(|| (on.into(), Vec::new()));
            let mut r = bad(
                "occurrence.undeclared",
                "on",
                format!("no level's logic declares {name}"),
            );
            r["name"] = json!(name);
            r["close"] = json!(close);
            return Err(r);
        }
        let time = |field: &str, default: f64| {
            seconds(&r[field], default).ok_or_else(|| {
                bad(
                    "out_of_range",
                    field,
                    format!("its {field} is a time in seconds, 0 or more"),
                )
            })
        };
        let (before, after) = (time("before", 3.0)?, time("after", 1.0)?);
        if before + after == 0 {
            return Err(bad("out_of_range", "before", "it shows no time".into()));
        }
        let rate = rate_of(&r["rate"]).ok_or_else(|| {
            let what = format!("its rate {} isn't above 0 and at most 1", r["rate"]);
            bad("out_of_range", "rate", what)
        })?;
        let moves = moves_of(&r["move"]).ok_or_else(|| {
            let what = format!(
                "its move {} isn't hold, pan, orbit or a follow of points [x, y, z]",
                r["move"]
            );
            bad("bad_doc", "move", what)
        })?;
        let camera = r["camera"].as_str().unwrap_or_default().to_string();
        let keep: Vec<String> = (r["keep"].as_array().into_iter().flatten())
            .filter_map(|k| k.as_str().map(str::to_string))
            .collect();
        for l in heard {
            let doc = &shell.levels[l].doc;
            let kind = |id: &str| doc.pointer(&format!("/items/{id}/kind"));
            let words = level_words(&shell.levels, l);
            if kind(&camera).and_then(Value::as_str) != Some("camera@1") {
                let what = format!("{words}'s document has no camera {camera:?}");
                return Err(bad("ref_unresolved", "camera", what));
            }
            if let Some(k) = keep.iter().find(|k| kind(k).is_none()) {
                let what = format!("it keeps {k}, an item {words}'s document lacks");
                return Err(bad("ref_unresolved", "keep", what));
            }
        }
        let shown = r["screen"].as_str().unwrap_or_default();
        let screen = shell
            .screen_index(shown)
            .filter(|s| shell.screens[*s].modal)
            .ok_or_else(|| {
                let what = format!("{shown:?} isn't a modal screen of the shell");
                bad("shell.screen", "screen", what)
            })?;
        Ok(Replay {
            item: item.into(),
            kind: kind.into(),
            filter,
            before,
            after,
            rate,
            camera,
            moves,
            keep,
            screen,
        })
    }

    pub fn all(shell: &Shell, given: Option<&Value>) -> Result<Vec<Replay>, Value> {
        let list = given.and_then(Value::as_array).map_or(&[][..], |a| a);
        if list.len() > REPLAYS {
            let what = format!("the shell lists {} replays, past {REPLAYS}", list.len());
            return Err(refused("out_of_range", what, json!({"field": "replays"})));
        }
        (list.iter().enumerate())
            .map(|(i, r)| Replay::of(shell, i, r))
            .collect()
    }

    pub fn matches(&self, emitted: &Map<String, Value>) -> bool {
        let rows = emitted.get(&self.item).and_then(Value::as_array);
        let mut rows = rows.into_iter().flatten();
        rows.any(|row| row["kind"] == self.kind.as_str() && self.keeps(row))
    }

    fn keeps(&self, row: &Value) -> bool {
        self.filter.as_ref().is_none_or(|e| {
            let field = |name: &String| {
                let v = row["fields"].get(name).or_else(|| row.get(name));
                let truth = v.and_then(Value::as_bool).map(|b| f64::from(u8::from(b)));
                v.and_then(Value::as_f64).or(truth).unwrap_or(f64::NAN)
            };
            let x = e.eval_num(&e.vars.iter().map(field).collect::<Vec<_>>());
            x.is_finite() && x != 0.0
        })
    }

    pub fn span(&self, replay: usize, k: i64, step: i64) -> Span {
        let hold = k + (self.after + step / 2) / step;
        let end = (k * step + self.after).min(hold * step);
        Span {
            replay,
            at: k,
            hold,
            from: (k * step - self.before).max(0),
            end,
        }
    }

    pub fn shown_at(&self, span: &Span, i: i64) -> i64 {
        let [p, q] = self.rate.map(i128::from);
        span.from + (i128::from(i) * i128::from(STEP) * p / q) as i64
    }

    pub fn level(&self, doc: &Value, span: &Span, arrays: Map<String, Value>) -> Value {
        let mut doc = doc.clone();
        let mut held = doc["arrays"].as_object().cloned().unwrap_or_default();
        held.extend(arrays);
        doc["arrays"] = held.into();
        let items = doc["items"].as_object_mut().expect("a level's items");
        let left_out = |kind: &str| kind == "logic@1" || kind.starts_with("overlay.");
        items.retain(|_, i| !i["kind"].as_str().is_some_and(left_out));
        let fields = doc.as_object_mut().expect("a level's document");
        fields.remove("card");
        fields.remove("transitions");
        doc["camera"] = json!(self.camera);
        doc["shots"] = json!({"replay": {"camera": self.camera, "start": span.from, "end": span.end,
            "move": self.moves, "frame": {"keep": self.keep}}});
        doc
    }
}
