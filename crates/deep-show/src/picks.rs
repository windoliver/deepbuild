//! #539 (canvas primitives: Control: picks on rows and grid focus; Control: point, its hover): a
//! pick control on rows in a panel. A click or a tap on a drawn row of a set it names, or Enter or
//! Space on its focused row, appends one entry `{set, key}` at the gesture, found by the core's
//! hit test over the rows that draw, and selects nothing. With `focus`, the rows are the
//! control's one Tab stop: arrows, Home and End move a roving focus over the drawn rows
//! (`deep_canvas_input::rows`), each landing announced by the row's label and none an entry. The
//! cell under the pointer is the control's hover, viewer state that only the panel's live view
//! and the window draw. The `logic` call steps a document's logic items on its input track as the
//! hub holds it, and keeps the first run on each track as the record a replay must match.

use std::collections::BTreeMap;
use std::rc::Rc;
use std::sync::Arc;

use deep_canvas::document::Issue;
use deep_canvas::scope::{Event, Hit};
use deep_canvas_input::rows::{self, Move, Row};
use deep_logic::piece::Piece;
use deep_logic::shell::run::{inputs_of, Inputs};
use deep_logic::world::step_blocks::{host_as, Host};
use deep_logic::world::{track_of, Entry, Record, World};
use serde_json::{json, Map, Value};

use crate::hub::Hub;
use crate::spatial::RowBox;

/// #3236: a reading focus on a set no pick control names, beside the pick control's focus.
mod reading;

/// A pick control on rows: `verb: pick` with `rows`, the sets it names in order, and its `focus`.
pub(crate) struct Picker {
    pub id: String,
    pub sets: Vec<String>,
    pub focus: Option<Value>,
}

/// The document's pick controls on rows, in its order.
pub(crate) fn pickers(doc: &Value) -> Vec<Picker> {
    let controls = doc.get("controls").and_then(Value::as_object);
    controls
        .into_iter()
        .flatten()
        .filter(|(_, c)| c.get("verb").and_then(Value::as_str) == Some("pick"))
        .filter_map(|(id, c)| {
            let sets = c
                .get("rows")?
                .as_array()?
                .iter()
                .map(|s| s.as_str().map(str::to_string))
                .collect::<Option<_>>()?;
            Some(Picker {
                id: id.clone(),
                sets,
                focus: c.get("focus").cloned(),
            })
        })
        .collect()
}

/// A drawn row of a pick control's sets: `<set>#<key>`, its row, its box and its hexagon.
#[derive(Clone, Debug)]
pub(crate) struct Drawn {
    pub id: String,
    pub row: Row,
    b: [f64; 4],
    hull: Option<Value>,
}

impl Drawn {
    /// The entry's value a pick of this row writes.
    fn value(&self) -> Value {
        json!({"set": self.row.set, "key": self.row.key})
    }
}

/// A row's key: a grid's `cx,cy`, a fed instancer's `slot.gen`, or an integer key and 0.
fn key_of(key: &str) -> Option<([i64; 2], bool)> {
    if let Some((a, b)) = key.split_once(',') {
        return Some(([a.parse().ok()?, b.parse().ok()?], true));
    }
    if let Some((a, b)) = key.split_once('.') {
        return Some(([a.parse().ok()?, b.parse().ok()?], false));
    }
    Some(([key.parse().ok()?, 0], false))
}

/// `p`'s rows among `all`, the rows a frame draws; a row keyed by a string isn't one a pick takes.
fn rows_holding(
    all: &[(String, [f64; 4], Option<Value>)],
    at: [f64; 2],
) -> Vec<(String, [f64; 4], Option<Value>)> {
    let holds = |b: [f64; 4]| {
        at[0] >= b[0] && at[1] >= b[1] && at[0] <= b[0] + b[2] && at[1] <= b[1] + b[3]
    };
    let outline = |hull: &Value| {
        let side = |k: usize| hull["box"][k].as_f64();
        Some([side(0)?, side(1)?, side(2)?, side(3)?])
    };
    let may_hold = |(_, b, hull): &&(String, [f64; 4], Option<Value>)| {
        holds(*b)
            || hull
                .as_ref()
                .is_some_and(|hull| outline(hull).is_none_or(holds))
    };
    all.iter().filter(may_hold).cloned().collect()
}

fn of(p: &Picker, all: &[(String, [f64; 4], Option<Value>)]) -> Vec<Drawn> {
    all.iter()
        .filter_map(|(id, b, hull)| {
            let (set, key) = id.split_once('#')?;
            let set = p.sets.iter().position(|s| s == set)?;
            let (key, grid) = key_of(key)?;
            let centre = [b[0] + b[2] / 2.0, b[1] + b[3] / 2.0];
            Some(Drawn {
                id: id.clone(),
                row: Row {
                    set: set as u8,
                    key,
                    centre,
                    grid,
                },
                b: *b,
                hull: hull.clone(),
            })
        })
        .collect()
}

/// A row's label, the key: a grid's or an instancer's pair, else the integer.
fn label(r: &Row) -> String {
    if r.grid || r.key[1] != 0 {
        format!("({}, {})", r.key[0], r.key[1])
    } else {
        r.key[0].to_string()
    }
}

/// What a panel holds of its pick controls, all viewer state but the record.
#[derive(Default)]
pub(crate) struct Viewer {
    /// The roving focus: its control and its row.
    focus: Option<(String, Drawn)>,
    /// Each focus announcement, `{t, id, text}`, in the order made.
    pub(crate) said: Vec<Value>,
    /// #3236: the reading focus on a set no pick control names: the set and the stop it holds.
    pub(crate) reading: Option<reading::Held>,
    /// Each pick control's hovered cell.
    hover: BTreeMap<String, [i64; 2]>,
    /// #298: the pointer's place over each item a driver's `hover_at` names, 0 to 1 on each axis
    /// of its bounds, while the pointer is over it.
    hover_at: BTreeMap<String, [f64; 2]>,
    /// The press: the control and value its row picks, its time, and where you had steered to.
    pressed: Option<(String, Value, i64, Option<Value>)>,
    down: bool,
    /// The planted `pick_resolves_on_replay`: each pick's panel point, by control and stamp.
    points: Vec<(String, i64, [f64; 2])>,
    /// The record of the play: each track's first `logic` run, its step hashes.
    runs: Vec<(String, Vec<Value>)>,
}

impl Viewer {
    /// The focused row's ID, which `state.focus` reports for the control's stop.
    pub(crate) fn focused(&self) -> Option<&str> {
        let reading = self.reading.as_ref().map(|h| h.id.as_str());
        self.focus.as_ref().map(|(_, d)| d.id.as_str()).or(reading)
    }
}

/// `logic`: the document's logic items stepped from 0 to `steps` − 1 on its input track; #213:
/// with `seeks` (`[{to}]`), each a restore of the nearest checkpoint run through step `to`; with
/// `regions`, each step's services regions as the step read them; `at_times` (s), the steps
/// logic.determinism samples.
#[derive(Debug)]
pub struct LogicCall {
    pub doc: String,
    pub steps: i64,
    /// The check the call runs: logic.determinism, or #194's logic.tuning.
    pub check: Option<&'static str>,
    pub seeks: Vec<i64>,
    pub regions: bool,
    pub at_times: Option<Vec<f64>>,
    /// #548: the input track the replay reads in place of the hub's.
    pub track: Option<Vec<Value>>,
    /// #189: the folder the app keeps the piece's saves in, and with `open_save` the slot the
    /// viewer opens (physics/saves.rs).
    pub saves_dir: Option<std::path::PathBuf>,
    pub open: Option<i64>,
    pub bodies: std::collections::BTreeSet<String>,
    /// #277: logic.determinism's `compare: "web"`, with the web player's run's golden (`web`).
    pub web: Option<Option<Value>>,
    pub inputs: Inputs,
    pub size: Option<[f64; 2]>,
    pub prompts: Map<String, Value>,
    pub timings: bool,
    pub corpus: Option<(Option<String>, Value)>,
    pub host: Option<Value>,
    pub clock: Option<Value>,
}

fn corpus_call(c: &Map<String, Value>) -> Option<LogicCall> {
    let tree = crate::optional(c.get("tree"), |tree| Some(tree.as_str()?.to_string()))?;
    Some(LogicCall {
        doc: String::new(),
        steps: 1,
        check: None,
        seeks: Vec::new(),
        regions: false,
        at_times: None,
        track: None,
        saves_dir: None,
        open: None,
        bodies: Default::default(),
        web: None,
        inputs: Inputs::new(),
        size: None,
        prompts: Map::new(),
        timings: false,
        corpus: Some((tree, c.get("web").cloned().unwrap_or(Value::Null))),
        host: None,
        clock: None,
    })
}

pub fn call(c: &Map<String, Value>) -> Option<crate::hub::Call> {
    parse(c).map(|l| crate::hub::Call::Logic(Box::new(l)))
}

fn fill_ns(rec: &Record, step: &Value) -> u64 {
    let items = step["step"].as_i64().and_then(|k| rec.rows().get(&k));
    let reads = items.into_iter().flat_map(|row| row.0.values());
    reads.filter_map(|item| item.get("read_ns")?.as_u64()).sum()
}

pub fn parse(c: &Map<String, Value>) -> Option<LogicCall> {
    if c.get("call").and_then(Value::as_str) == Some("corpus_run") {
        return corpus_call(c);
    }
    let check = crate::optional(c.get("check"), |v| {
        [
            "logic.determinism",
            "logic.budget",
            "logic.tuning",
            "prompt.agree",
            "input.replay",
        ]
        .into_iter()
        .find(|k| v.as_str() == Some(*k))
    })?;
    let steps = c
        .get("steps")?
        .as_i64()
        .filter(|n| (1..=100_000).contains(n))?;
    let seeks = crate::listed(c.get("seeks"), |s| {
        s.get("to")?.as_i64().filter(|k| (0..steps).contains(k))
    })?;
    let at_times = crate::optional(c.get("at_times"), |v| {
        v.as_array()?.iter().map(Value::as_f64).collect()
    })?;
    let track = crate::optional(c.get("track"), |t| Some(t.as_array()?.clone()))?;
    let web = match c.get("compare") {
        None => None,
        Some(v) if v.as_str() == Some("web") => Some(c.get("web").cloned()),
        Some(_) => return None,
    };
    let hosted: Map<String, Value> = ["threads", "item_order"]
        .into_iter()
        .filter_map(|k| Some((k.to_string(), c.get(k)?.clone())))
        .collect();
    Some(LogicCall {
        doc: c.get("doc")?.as_str()?.to_string(),
        steps,
        check,
        seeks,
        regions: c.get("regions").and_then(Value::as_bool).unwrap_or(false),
        at_times,
        track,
        saves_dir: c.get("saves_dir").and_then(Value::as_str).map(Into::into),
        open: match c.get("call").and_then(Value::as_str) {
            Some("open_save") => Some(c.get("slot")?.as_i64()?),
            _ => None,
        },
        bodies: match c.get("bodies") {
            None => Default::default(),
            Some(b) if c.get("call")? == "open_save" => {
                crate::query::names(b)?.into_iter().collect()
            }
            Some(_) => return None,
        },
        web,
        inputs: crate::optional(c.get("inputs"), inputs_of)?.unwrap_or_default(),
        size: crate::optional(c.get("size"), |s| {
            Some([s.get(0)?.as_f64()?, s.get(1)?.as_f64()?])
        })?,
        prompts: crate::optional(c.get("prompts"), |p| p.as_object().cloned())?.unwrap_or_default(),
        timings: crate::optional(c.get("timings"), Value::as_bool)?.unwrap_or(false),
        corpus: None,
        host: (!hosted.is_empty()).then_some(Value::Object(hosted)),
        clock: c.get("clock").cloned(),
    })
}

/// #277: logic.determinism's `compare: "web"`: the web player's run's step hashes (its golden,
/// `{step_hashes: {<item>: [hash | null]}}`) against the app's bake, step by step: PASS only when
/// every step of the bake has the web run's same hash; a failure names each item's first step that
/// differs or that the web run lacks. With no web run it stays BLOCKED.
pub(crate) fn against_web(steps: &[Value], web: Option<&Value>, items: &[&str]) -> Value {
    let Some(golden) = web.and_then(|w| w.get("step_hashes")) else {
        let why = json!({"kind": "logic.determinism", "compare": "web",
                         "what": "no web run: the web player's golden of the piece's steps is needed"});
        return json!({"kind": "logic.determinism", "verdict": "BLOCKED", "failures": [why]});
    };
    let failures: Vec<Value> = items
        .iter()
        .copied()
        .filter_map(|id| {
            let theirs = golden.get(id).and_then(Value::as_array);
            let k = steps.iter().position(|s| {
                let mine = &s["hash"][id];
                let k = s["step"].as_u64().unwrap_or(0) as usize;
                theirs.and_then(|t| t.get(k)).filter(|h| !h.is_null()) != Some(mine)
            })?;
            let step = steps[k]["step"].clone();
            let theirs = theirs
                .and_then(|t| t.get(k))
                .cloned()
                .unwrap_or(Value::Null);
            let what = match theirs.is_null() {
                true => format!("the web run lacks step {step} of {id}"),
                false => {
                    format!("the web run's step hash at step {step} of {id} differs from the app's")
                }
            };
            Some(
                json!({"kind": "logic.determinism", "compare": "web", "item": id, "step": step,
                        "app": steps[k]["hash"][id], "web": theirs, "what": what}),
            )
        })
        .collect();
    let verdict = if failures.is_empty() { "PASS" } else { "FAIL" };
    json!({"kind": "logic.determinism", "verdict": verdict, "failures": failures})
}

/// #213: a seek to step `to` of `world`'s run: the nearest checkpoint at or before it restored
/// and run through `to`, with the services regions step `to` read, each item's step hashes from
/// `to` on, and the first checkpoint after it.
fn seek_to(world: &World, to: i64, steps: i64, regions: bool) -> Result<Value, Value> {
    let from = world.nearest(to).ok_or_else(
        || json!({"code": "bad_input", "what": format!("no checkpoint at or before step {to}")}),
    )?;
    let mut w = world.restore(from, None)?;
    let mut r = Record::default();
    r.regions = regions.then(Default::default);
    let ids: Vec<String> = w.piece.items.iter().map(|i| i.id.clone()).collect();
    let after = |r: &Record| {
        ids.iter()
            .filter_map(|id| r.deep(id).into_iter().find(|(k, _)| *k > to))
            .next()
    };
    // #1164: each step from `to` through the first checkpoint after it, as `logic`'s rows.
    let piece = w.piece.clone();
    let mut ran = Vec::new();
    let mut until = from;
    while until <= to || (after(&r).is_none() && until < steps) {
        until += 1;
        w.run(until, &mut r, &mut |_, _| {});
        let k = until - 1;
        if k >= to {
            let hash: Map<String, Value> = r
                .rows()
                .get(&k)
                .map(|(items, _)| {
                    ids.iter()
                        .filter_map(|id| Some((id.clone(), items.get(id)?.get("hash")?.clone())))
                        .collect()
                })
                .unwrap_or_default();
            ran.push(json!({"step": k, "hash": hash, "arrays": arrays_of(&w, &piece)}));
        }
    }
    let mut hashes = Map::new();
    for id in &ids {
        let list: Vec<Value> = r
            .rows()
            .range(to..)
            .filter_map(|(_, (items, _))| items.get(id)?.get("hash").cloned())
            .collect();
        hashes.insert(id.clone(), json!(list));
    }
    let checkpoint = after(&r).map(|(k, _)| {
        let deep: Map<String, Value> = ids
            .iter()
            .filter_map(|id| {
                Some((
                    id.clone(),
                    json!(r.deep(id).into_iter().find(|(s, _)| *s == k)?.1),
                ))
            })
            .collect();
        json!({"step": k, "deep_hash": deep})
    });
    let read = r.regions.as_ref().and_then(|m| m.get(&to).cloned());
    Ok(
        json!({"to": to, "from": from, "regions": read, "hashes": hashes, "checkpoint": checkpoint, "steps": ran}),
    )
}

/// Each step 0 … `count` − 1 of `world`: its hash and arrays per item and, with `full` (#213's
/// `logic` call), its fuel, its services' and mirrors' times and, where `rec` keeps them, the
/// services regions each step read.
fn step_rows(
    world: &mut World,
    rec: &mut Record,
    piece: &Piece,
    count: i64,
    full: bool,
) -> (Vec<Value>, Option<Value>) {
    let mut steps = Vec::new();
    for k in 0..count {
        world.run(k + 1, rec, &mut |_, _| {});
        let row = rec.rows().get(&k).map(|r| &r.0);
        let field = |f: &str| -> Map<String, Value> {
            piece
                .items
                .iter()
                .filter_map(|i| Some((i.id.clone(), row?.get(&i.id)?.get(f)?.clone())))
                .collect()
        };
        let mut step = step_row(world, rec, piece, k);
        if full {
            for f in ["fuel", "service_ns", "mirror_ns", "query_ns"] {
                step[f] = json!(field(f));
            }
            let read: Map<String, Value> = (field("world_hashes").into_values())
                .filter_map(|h| h.as_object().cloned())
                .flatten()
                .collect();
            if !read.is_empty() {
                step["world_hashes"] = json!(read);
            }
            if let Some(r) = rec.regions.as_ref() {
                step["regions"] = json!(r.get(&k).cloned().unwrap_or_default());
            }
        }
        steps.push(step);
        // #548: when an item traps, the replay stops there.
        if let Some(trap) = rec.traps.first() {
            return (steps, Some(trap.clone()));
        }
    }
    (steps, None)
}

/// Step `k`'s row once it ran, as the `logic` call lists it: each item's step hash and arrays.
pub(crate) fn step_row(world: &World, rec: &Record, piece: &Piece, k: i64) -> Value {
    let len = piece.items.first().map_or(1, |i| i.step);
    let row = rec.rows().get(&k).map(|r| &r.0);
    let hash: Map<String, Value> = (piece.items.iter())
        .filter_map(|i| Some((i.id.clone(), row?.get(&i.id)?.get("hash")?.clone())))
        .collect();
    json!({"step": k, "t": k * len, "hash": hash, "arrays": arrays_of(world, piece)})
}

/// Each item's arrays as its write region holds them now, by `<item>.<name>`.
pub(crate) fn arrays_of(world: &World, piece: &Piece) -> Map<String, Value> {
    let mut arrays = Map::new();
    for (n, item) in piece.items.iter().enumerate() {
        let region = world.write_region(n);
        for w in &item.writes {
            let Some(e) = item.write(&w.name) else {
                continue;
            };
            let bytes = &region[e.offset as usize..(e.offset + e.size) as usize];
            let values = bytes
                .chunks_exact(w.ty.size() as usize)
                .map(|b| w.ty.value(b))
                .collect();
            arrays.insert(format!("{}.{}", item.id, w.name), Value::Array(values));
        }
    }
    arrays
}

/// Whether a logic item of `form` reads control `c`.
pub(crate) fn read_by_logic(form: &Value, c: &str) -> bool {
    let items = form.get("items").and_then(Value::as_object);
    items.into_iter().flatten().any(|(_, i)| {
        i.pointer("/params/reads")
            .and_then(Value::as_array)
            .is_some_and(|r| r.iter().any(|r| r == c))
    })
}

/// A pick control's rows at check: at most 8, each an item of the document; and, when a logic
/// item reads the control, no named set keyed by a string column, naming the set.
pub(crate) fn check(form: &Value) -> Vec<Issue> {
    let mut out = Vec::new();
    let items = form.get("items").and_then(Value::as_object);
    for p in pickers(form) {
        let path = format!("controls/{}/rows", p.id);
        if p.sets.len() > 8 {
            out.push(Issue::error(
                "out_of_range",
                &p.id,
                path.clone(),
                json!(p.sets.len()),
                "a pick control names at most 8 sets of rows",
            ));
        }
        for (i, set) in p.sets.iter().enumerate() {
            let Some(item) = items.and_then(|m| m.get(set)) else {
                out.push(Issue::error(
                    "ref_unresolved",
                    &p.id,
                    format!("{path}/{i}"),
                    json!(set),
                    "a pick control's rows name a mark set or an instancer of the document",
                ));
                continue;
            };
            let key = item.pointer("/params/key").and_then(Value::as_str);
            let column = key.and_then(|k| item.pointer(&format!("/params/columns/{k}/as")));
            if read_by_logic(form, &p.id) && column.and_then(Value::as_str) == Some("str") {
                out.push(Issue::error("logic_refused", set, format!("{path}/{i}"), json!({"set": set, "key": key}), "a logic item reads this pick control, and the set is keyed by a string column: logic never gets a string key"));
            }
        }
    }
    out
}

impl Hub<'_> {
    fn planted_is(&self, name: &str) -> bool {
        self.scenario.module_planted.as_deref() == Some(name)
    }

    /// Every mark set row the panel's document draws on `frame`, else now, as its session holds
    /// it; with `dead`, from it with each set's `alive` left out.
    fn rows_now(&mut self, panel: &str, dead: bool, frame: Option<i64>) -> Vec<RowBox> {
        let Some(mut doc) = self
            .panel_doc(panel)
            .and_then(|d| self.sessions.get(&d)?.document().cloned())
        else {
            return Vec::new();
        };
        let t = self
            .scopes
            .get(panel)
            .and_then(|s| s.scope.time())
            .or(frame)
            .unwrap_or(self.now);
        if dead {
            crate::spatial::drop_alive(&mut doc);
        }
        self.row_boxes(&doc, t)
    }

    /// The topmost of `rows` under panel point `pos`, by the core's hit test: each row a target
    /// with its box and hexagon, stacked over its set. The planted `hit_by_quad_bounds` meets a
    /// row by its quad.
    fn hit(&self, panel: &str, doc: &Value, rows: &[Drawn], pos: [f64; 2]) -> Option<Drawn> {
        let scope = &self.scopes.get(panel)?.scope;
        let quads = self.planted_is("hit_by_quad_bounds");
        let placed = !self.planted_is(crate::spatial::ROWS_WITHOUT_DRAW_PLACE);
        let targets: Map<String, Value> = rows
            .iter()
            .enumerate()
            .map(|(place, r)| {
                let order = &doc["items"][r.id.split('#').next().unwrap_or_default()]["order"];
                let hull = r.hull.as_ref().filter(|_| !quads);
                let place = placed.then_some(place);
                (
                    r.id.clone(),
                    crate::spatial::target(&r.id, order, place, r.b, hull),
                )
            })
            .collect();
        let mut shown: Map<String, Value> = (doc.as_object().into_iter().flatten())
            .filter(|(key, _)| key.as_str() != "items")
            .map(|(key, value)| (key.clone(), value.clone()))
            .collect();
        shown.insert("items".into(), Value::Object(targets));
        match scope.hit(&Value::Object(shown), pos) {
            Hit::Item(id) => rows.iter().find(|r| r.id == id).cloned(),
            _ => None,
        }
    }

    /// A pointer event on a panel with pick controls, before its scope takes it: a press notes
    /// the row it lands on; a release on that row with your view where you had steered it appends
    /// the pick, stamped at the press; a move with no press sets each control's hovered cell. One
    /// gesture picks for one control: of those whose rows hold the topmost row, the last in the
    /// document's order. The entries appended.
    pub(crate) fn pick_pointer(
        &mut self,
        panel: &str,
        doc: &Value,
        event: &Event,
        frame: Option<i64>,
        serial: u64,
    ) -> Result<Vec<Value>, Value> {
        if let Event::Down { pos, .. } | Event::Move(pos) | Event::Up(pos) = event {
            self.hover_at(panel, doc, *pos);
        }
        let pickers = pickers(doc);
        let pos = match event {
            Event::Down { pos, .. } | Event::Move(pos) | Event::Up(pos) if !pickers.is_empty() => {
                *pos
            }
            _ => return Ok(Vec::new()),
        };
        let all = self.rows_now(panel, self.planted_is("hit_ignores_alive"), frame);
        let started = std::time::Instant::now();
        let at = self.scopes.get(panel).and_then(|s| s.scope.page_point(pos));
        let under = at.map(|at| rows_holding(&all, at));
        let rows = under.as_deref().unwrap_or(&all);
        let hits: Vec<Option<Drawn>> = pickers
            .iter()
            .map(|p| self.hit(panel, doc, &of(p, rows), pos))
            .collect();
        self.timed(panel, "pick_ns", started);
        let hit = pickers
            .iter()
            .zip(&hits)
            .rev()
            .find_map(|(p, h)| Some((p.id.clone(), h.as_ref()?.value())));
        let steered = self.scopes.get(panel).and_then(|s| s.scope.seen());
        let (now, planted) = (self.now, self.planted_is("pick_resolves_on_replay"));
        let Some(v) = self.scopes.get_mut(panel).map(|s| &mut s.picks) else {
            return Ok(Vec::new());
        };
        match event {
            Event::Down { .. } => {
                v.down = true;
                v.pressed = hit.map(|(c, value)| (c, value, now, steered));
            }
            Event::Up(_) => {
                v.down = false;
                if let (Some((c, value, t, from)), Some(h)) = (v.pressed.take(), hit) {
                    if h == (c.clone(), value.clone()) && from == steered {
                        if planted {
                            v.points.push((c.clone(), t, pos));
                        }
                        let doc = self.panel_doc(panel).unwrap_or_default();
                        return self.pick(&doc, &c, value, self.page_time(&doc, t), serial);
                    }
                }
            }
            _ if !v.down => {
                for (p, h) in pickers.iter().zip(hits) {
                    match h.filter(|d| d.row.grid) {
                        Some(d) => v.hover.insert(p.id.clone(), d.row.key),
                        None => v.hover.remove(&p.id),
                    };
                }
            }
            _ => {}
        }
        Ok(Vec::new())
    }

    /// A pick: one entry on `doc`'s track at `t`. When a logic item reads the control, the
    /// document's logic is baked again on the track, as an export bakes it, so the live session
    /// draws what its rules make of the pick. The entry appended.
    pub(crate) fn pick(
        &mut self,
        doc: &str,
        control: &str,
        value: Value,
        t: i64,
        serial: u64,
    ) -> Result<Vec<Value>, Value> {
        let appended: Vec<Value> = self
            .enter(doc, control, value.clone(), t, serial)?
            .into_iter()
            .collect();
        if !appended.is_empty() {
            self.pick_jumps(doc, control, &value);
        }
        if self
            .forms
            .get(doc)
            .is_some_and(|f| read_by_logic(f, control))
        {
            self.rebake(doc, t);
        }
        Ok(appended)
    }

    /// The document's logic baked again on its track, as an export bakes it, so the live
    /// session draws what its rules make of the track; then shown at `t`.
    pub(crate) fn rebake(&mut self, doc: &str, t: i64) -> bool {
        let Some(stored) = self.forms.get(doc) else {
            return false;
        };
        let mut form = (**stored).clone();
        let track = self.track_json(doc);
        let baked = self.inline_occurrences(&mut form, &track).is_ok();
        if baked {
            let _ = self.column_view(&mut form, 0);
            self.put_form(doc, Arc::new(form));
            self.replay(doc, t);
        }
        baked
    }

    /// The roving focus on the stop the scope holds: a pick control with `focus` enters at its
    /// start row (`focus.start`, else the first drawn row), and a focused row that stopped
    /// drawing gives way to the nearest drawn row, each announced; any other stop holds no row.
    /// The planted `focus_stops_on_hidden_rows` takes rows that don't draw as drawn ones.
    pub(crate) fn settle_focus(&mut self, panel: &str) {
        self.settle_reading(panel);
        let Some((doc, _)) = self.panel_document(panel) else {
            return;
        };
        let stop = self.scopes.get(panel).and_then(|s| match &s.scope.focus {
            Some((c, None)) => Some(c.clone()),
            _ => None,
        });
        let Some(p) = stop.and_then(|c| {
            pickers(&doc)
                .into_iter()
                .find(|p| p.id == c && p.focus.is_some())
        }) else {
            if let Some(s) = self.scopes.get_mut(panel) {
                s.picks.focus = None;
            }
            return;
        };
        let rows = of(
            &p,
            &self.rows_now(panel, self.planted_is("focus_stops_on_hidden_rows"), None),
        );
        let list: Vec<Row> = rows.iter().map(|d| d.row.clone()).collect();
        let held = self
            .scopes
            .get(panel)
            .and_then(|s| s.picks.focus.clone())
            .filter(|(c, _)| *c == p.id);
        let next = match held {
            Some((_, d)) if rows.iter().any(|r| r.id == d.id) => return,
            Some((_, d)) => rows::nearest(&list, &d.row),
            None => {
                let start = p
                    .focus
                    .as_ref()
                    .and_then(|f| f.get("start"))
                    .and_then(Value::as_array);
                let start = start.and_then(|k| Some([k.first()?.as_i64()?, k.get(1)?.as_i64()?]));
                rows::start(&list, start)
            }
        };
        self.focus_on(panel, &p.id, next.map(|i| rows[i].clone()));
    }

    fn focus_on(&mut self, panel: &str, control: &str, row: Option<Drawn>) {
        let now = self.now;
        if let Some(s) = self.scopes.get_mut(panel) {
            if let Some(d) = &row {
                s.picks
                    .said
                    .push(json!({"t": now, "id": d.id, "text": label(&d.row)}));
            }
            s.picks.focus = row.map(|d| (control.to_string(), d));
        }
    }

    /// A key after the scope took it: the focus settled on the scope's stop, then, on a pick
    /// control's rows, moved by an arrow, Home or End, or picked by Enter or Space. The entries
    /// appended.
    pub(crate) fn pick_key(
        &mut self,
        panel: &str,
        key: &str,
        serial: u64,
    ) -> Result<Vec<Value>, Value> {
        if key == "Tab" {
            self.skip_empty(panel);
        }
        self.settle_focus(panel);
        if let Some(appended) = self.reading_key(panel, key) {
            return Ok(appended);
        }
        let Some((control, here)) = self.scopes.get(panel).and_then(|s| s.picks.focus.clone())
        else {
            return Ok(Vec::new());
        };
        if matches!(key, "Enter" | "Return" | " " | "Space") {
            let doc = self.panel_doc(panel).unwrap_or_default();
            let at = self.page_time(&doc, self.now);
            return self.pick(&doc, &control, here.value(), at, serial);
        }
        let (Some(m), Some((doc, _))) = (Move::of(key), self.panel_document(panel)) else {
            return Ok(Vec::new());
        };
        let Some(p) = pickers(&doc).into_iter().find(|p| p.id == control) else {
            return Ok(Vec::new());
        };
        let rows = of(
            &p,
            &self.rows_now(panel, self.planted_is("focus_stops_on_hidden_rows"), None),
        );
        let list: Vec<Row> = rows.iter().map(|d| d.row.clone()).collect();
        if let Some(at) = rows.iter().position(|r| r.id == here.id) {
            let started = std::time::Instant::now();
            let to = rows::moved(&list, at, m);
            self.timed(panel, "focus_ns", started);
            if to != at {
                self.focus_on(panel, &control, Some(rows[to].clone()));
            }
        }
        Ok(Vec::new())
    }

    /// Writes the panel's viewer state for its pick controls into `form`, a live view's: each
    /// control's hovered cell as its `hover`, and the focused row's outline, never a fill.
    pub(crate) fn viewer_into(&self, panel: &str, form: &mut Value) {
        // #542: its text fields.
        self.fields_into(panel, form);
        self.devices_into(panel, form);
        // #298: the pointer's place over each item a driver's `hover_at` names.
        self.hover_at_into(panel, form);
        let Some(v) = self.scopes.get(panel).map(|s| &s.picks) else {
            return;
        };
        let points = self.scopes.get(panel).map(|s| &s.points.hover);
        let hovers = v.hover.iter().map(|(c, cell)| (c, json!(cell)));
        for (c, h) in hovers.chain(points.into_iter().flatten().map(|(c, h)| (c, h.clone()))) {
            if let Some(control) = form
                .get_mut("controls")
                .and_then(|cs| cs.get_mut(c.as_str()))
            {
                control["hover"] = h;
            }
        }
        if let (Some((c, d)), Some(items)) = (
            &v.focus,
            form.get_mut("items").and_then(Value::as_object_mut),
        ) {
            // On its set's layer, above every item.
            let layer = items
                .get(d.id.split('#').next().unwrap_or_default())
                .and_then(|s| s.get("layer"))
                .cloned();
            let id = format!("{c}-focus");
            let paint = json!({"stroke": {"role": "accent", "width": 1}});
            let mut outline = json!({"id": id, "kind": "rect@1", "name": "Focus", "role": "decoration", "order": "zz", "params": {"box": d.b, "paint": paint}});
            if let Some(layer) = layer {
                outline["layer"] = layer;
            }
            items.insert(id, outline);
        }
    }

    /// The planted `export_keeps_live_hover`: document `doc`'s panel's live hover in `form`.
    pub(crate) fn hover_into(&self, doc: &str, form: &mut Value) {
        let Some(panel) = self.scenario.docs.get(doc) else {
            return;
        };
        let hover = self
            .scopes
            .get(panel)
            .map(|s| s.picks.hover.clone())
            .unwrap_or_default();
        for (c, cell) in hover {
            if let Some(control) = form
                .get_mut("controls")
                .and_then(|cs| cs.get_mut(c.as_str()))
            {
                control["hover"] = json!(cell);
            }
        }
    }

    /// #298: where the pointer at panel point `pos` lies over each item a driver's `hover_at`
    /// names in a flat view: 0 to 1 on each axis of the item's bounds, its box at its place on the
    /// page as the scope's hit test reads it, kept only while the pointer is over it.
    fn hover_at(&mut self, panel: &str, doc: &Value, pos: [f64; 2]) {
        let flat = self.scopes.get(panel).is_some_and(|s| s.scope.pose().flat);
        let Some([x, y]) = self.page_point(panel, pos).filter(|_| flat) else {
            return;
        };
        let over = |id: &String| {
            let n = |path: &str| doc["items"][id].pointer(path).and_then(Value::as_f64);
            let at = |k: usize| n(&format!("/at/pos/{k}")).unwrap_or(0.0);
            let side = |k: usize| n(&format!("/params/box/{k}"));
            let (u, v) = (
                (x - at(0) - side(0)?) / side(2)?,
                (y - at(1) - side(1)?) / side(3)?,
            );
            ((0.0..=1.0).contains(&u) && (0.0..=1.0).contains(&v)).then_some([u, v])
        };
        let places = deep_canvas_motion::view::hovered(doc)
            .into_iter()
            .filter_map(|id| over(&id).map(|place| (id, place)))
            .collect();
        if let Some(s) = self.scopes.get_mut(panel) {
            s.picks.hover_at = places;
        }
    }

    /// #298: the panel's `hover_at` places written on their items in `form`, a live view's.
    fn hover_at_into(&self, panel: &str, form: &mut Value) {
        let places = self.scopes.get(panel).map(|s| &s.picks.hover_at);
        for (id, place) in places.into_iter().flatten() {
            let item = form.get_mut("items").and_then(|items| items.get_mut(id));
            if let Some(item) = item.and_then(Value::as_object_mut) {
                item.insert("hover_at".into(), json!(place));
            }
        }
    }

    /// The planted `export_keeps_live_hover_at` (#298): document `doc`'s panel's live `hover_at`
    /// places in `form`.
    pub(crate) fn hover_at_kept(&self, doc: &str, form: &mut Value) {
        if let Some(panel) = self.scenario.docs.get(doc) {
            self.hover_at_into(panel, form);
        }
    }

    #[cfg(target_os = "macos")]
    pub(crate) fn window_form(&mut self, doc: &str, panel: &str, t: i64) -> Option<(Value, bool)> {
        self.settle_camera(panel, t, Some(t));
        let mut form = self.played_form(doc)?;
        let before = form.clone();
        self.viewer_into(panel, &mut form);
        self.lens_into(panel, &mut form, t);
        // #548: the live frame's logic previews, of the state at `t`.
        self.preview_into(doc, panel, t, &mut form);
        let viewed = form != before;
        Some((form, viewed))
    }

    /// A 2D frame of `doc` for the window at `t`: its session's, with the panel's viewer state.
    #[cfg(target_os = "macos")]
    pub(crate) fn window_drawn(
        &mut self,
        doc: &str,
        panel: &str,
        t: i64,
    ) -> Option<crate::snapshot::Drawn> {
        let (form, viewed) = self.window_form(doc, panel, t)?;
        let held = self.sessions.get(doc)?.document().cloned();
        let held = held.filter(|_| viewed);
        if let (Some(_), Some(s)) = (&held, self.sessions.get_mut(doc)) {
            s.load(&mut self.sched, &form);
        }
        let drawn = self.live_drawn(doc, t);
        if let (Some(held), Some(s)) = (held, self.sessions.get_mut(doc)) {
            s.load(&mut self.sched, &held);
        }
        let mut drawn = drawn?;
        let own = (self.scopes.get(panel)).filter(|_| self.placed(panel).is_none());
        let rect = own.map(|s| s.scope.rect()).or_else(|| self.slot(panel))?;
        let seen = self.seen_in_panel(doc, (&form, t), [rect[2], rect[3]], &mut drawn);
        seen.ok().map(|()| drawn)
    }

    /// The hub's track of `doc` as a read takes it. The planted `pick_resolves_on_replay`
    /// resolves each pick's row again from its panel point through the camera as it is now.
    pub(crate) fn track_read(&mut self, doc: &str) -> Vec<Value> {
        let mut track = self.track_json(doc);
        // #540: the planted point twins that compute an entry again at a replay.
        let _ = self.points_read(doc, &mut track);
        let panel = self.scenario.docs.get(doc).cloned().unwrap_or_default();
        let points = self
            .scopes
            .get(&panel)
            .map(|s| s.picks.points.clone())
            .unwrap_or_default();
        let Some((shown, _)) = self.panel_document(&panel).filter(|_| !points.is_empty()) else {
            return track;
        };
        let all = self.rows_now(&panel, false, None);
        for e in &mut track {
            let at = points
                .iter()
                .find(|(c, t, _)| e["control"] == c.as_str() && e["t"].as_i64() == Some(*t));
            let p = at.and_then(|(c, _, _)| pickers(&shown).into_iter().find(|p| p.id == *c));
            if let (Some((_, _, pos)), Some(p)) = (at, p) {
                if let Some(d) = self.hit(&panel, &shown, &of(&p, &all), *pos) {
                    e["value"] = d.value();
                }
            }
        }
        track
    }

    /// `logic`: the document's logic items, as its last `deep_show` checked them, stepped from 0
    /// to `steps` − 1 on its input track as the hub holds it: each step's hash and arrays per
    /// item, and the track read. The first run on a track is the record of the play; with
    /// `check`, logic.determinism runs, and a run whose step hash differs from the record's
    /// fails, naming the step and the entry it read.
    pub fn logic_call(&mut self, l: &LogicCall) -> Value {
        if let Some((tree, web)) = &l.corpus {
            return self.corpus_run(tree.as_deref(), web);
        }
        if let Some(slot) = l.open {
            return crate::physics::saves::open(self, l, slot);
        }
        let Some(form) = self.forms.get(&l.doc).cloned() else {
            return json!({"code": "no_revision"});
        };
        if let (Some("logic.determinism"), Some(web)) = (l.check, &l.web) {
            if let Some(answer) = self.shell_against_web(&form, l, web.as_ref()) {
                return answer;
            }
        }
        let held = l.track.clone().unwrap_or_else(|| self.track_json(&l.doc));
        let read = l.track.clone().unwrap_or_else(|| self.track_read(&l.doc));
        let derives = l.track.is_some()
            && (crate::physics::derives_inputs(&form) || deep_play::slowed::any(&form));
        let form = match derives.then(|| self.baked_on(&form, &read)).flatten() {
            Some(baked) => Arc::new(baked),
            None => form,
        };
        let piece = match self.logic_piece(&form, &read) {
            Ok(Some(p)) => Rc::new(p),
            Ok(None) => return json!({"code": "no_logic"}),
            Err(i) => return json!({"code": i.code, "issues": [i.to_json()]}),
        };
        let mut entries: Vec<Entry> = read.iter().filter_map(Entry::parse).collect();
        // #189: each world's bake beside its readings, which saves and checkpoints keep.
        let (readings, baked) = match self.world_bakes(&form, &read, &piece) {
            Ok(x) => x,
            Err(i) => return json!({"code": i.code, "issues": [i.to_json()]}),
        };
        let given = deep_logic::track::entries_read_by_logic(&form);
        let given = given.iter().filter_map(deep_logic::track::entries);
        entries.extend(given.flatten());
        if let Some(why) = l.check.and_then(|_| piece.holds_clock(&entries, 0).err()) {
            return why;
        }
        let planted = deep_logic::Planted {
            services_after_checkpoint: self.planted(crate::hub::Planted::Physics(
                crate::physics::Planted::ResultsAfterCheckpoint,
            )),
            // #1164's restore and check twins, named by the scenario.
            ..self.scenario.logic_planted.unwrap_or_default()
        };
        if let Some(line) = &l.host {
            match Host::of(line, piece.class) {
                Ok(h) => host_as(Some(h)),
                Err(what) => return json!({"code": "bad_input", "what": what}),
            }
        }
        let mut rec = Record::default();
        rec.regions = l.regions.then(Default::default);
        let mut world = match World::new(
            piece.clone(),
            track_of(&entries),
            !l.seeks.is_empty(),
            planted,
            &mut rec,
            None,
        ) {
            Ok(w) => w,
            Err(e) => {
                host_as(None);
                return e;
            }
        };
        if l.saves_dir.is_some() {
            world.held = Some(Vec::new());
        }
        let (mut steps, trap) = step_rows(&mut world, &mut rec, &piece, l.steps, true);
        host_as(None);
        for step in steps.iter_mut().filter(|_| l.timings) {
            step["fill_ns"] = json!(fill_ns(&rec, step));
        }
        // Planted (#1500): each step a carried-on run ran, taken from that run.
        let capture = crate::hub::Planted::Join(crate::joins::Planted::ChecksReadCarriedRun);
        let ran = self
            .carried_rows
            .get(&l.doc)
            .filter(|_| self.planted(capture));
        for s in &mut steps {
            if let Some(r) = s["step"].as_i64().and_then(|k| ran?.get(&k)) {
                *s = r.clone();
            }
        }
        let len = piece.items.first().map_or(1, |i| i.step);
        let hashes: Vec<Value> = steps.iter().map(|s| s["hash"].clone()).collect();
        let replay = self.against_record(&l.doc, &held, &hashes, &piece, len);
        let mut checkpoints = rec.checkpoints.clone();
        checkpoints.extend(crate::physics::saves::world_checkpoints(&baked, l.steps));
        let mut handles = deep_physics_rapier::cast::handles(&self.sourced(&form));
        if let (Some(h), Value::Object(more)) = (
            handles.as_object_mut(),
            deep_canvas_scene3d::shade::Handles::of(&form).to_json(),
        ) {
            h.extend(more);
        }
        let mut out = json!({"steps": steps, "track": held, "trap": trap, "traps": rec.traps, "checkpoints": checkpoints,
                             "handles": handles});
        if let Some(dir) = &l.saves_dir {
            let kept = world.held.take().unwrap_or_default();
            out["saves"] = self.write_saves(dir, &l.doc, &piece, kept, &baked, &readings, &read);
            out["profiles"] = crate::input::actions::profiles(dir, &mut world);
        }
        if l.check == Some("prompt.agree") {
            out["check"] = self.prompts_agree(&l.doc, &form, &held, &l.prompts, (l.steps, len));
        }
        if !l.seeks.is_empty() {
            let mut seeks = Vec::new();
            for &to in &l.seeks {
                match seek_to(&world, to, l.steps, l.regions) {
                    Ok(s) => seeks.push(s),
                    Err(e) => return e,
                }
            }
            out["seeks"] = json!(seeks);
        }
        // #552: the full-state hashes a copy of the document's match takes, so a replay of a
        // record compares with the match.
        if let Some(cfg) = deep_net::Config::of(&form) {
            let doc = self.presented_doc(&l.doc).unwrap_or_default();
            let doc = self.sourced(&doc);
            let h = crate::matched::replay_hashes(piece.clone(), (&doc, &read), &cfg, l.steps);
            out["hashes"] = h.map_or_else(|e| e, |h| json!(h));
        }
        if l.check == Some("input.replay") {
            out["check"] = input_replay(&piece, &read, &hashes, l.steps, planted);
        }
        if l.check == Some("logic.tuning") {
            out["check"] = self.tuning_check(&form, &read, &piece, &entries, l.steps);
        }
        if l.check == Some("logic.budget") {
            out["check"] = self.budget_check(&l.doc, &piece, &rec, planted);
        }
        if let (Some("logic.determinism"), Some(web)) = (l.check, &l.web) {
            let items: Vec<&str> = piece.items.iter().map(|i| i.id.as_str()).collect();
            out["check"] = against_web(&steps, web.as_ref(), &items);
            return out;
        }
        if l.check == Some("logic.determinism") {
            let at: Vec<i64> = match &l.at_times {
                Some(ts) => ts
                    .iter()
                    .map(|t| {
                        ((t * deep_canvas::grammar::FLICKS_PER_SECOND as f64).round() as i64)
                            .div_euclid(len)
                    })
                    .collect(),
                None => vec![l.steps / 2],
            };
            let ran = if at.is_empty() {
                Err(json!({"ok": false, "code": "bad_input", "what": "at_times"}))
            } else {
                deep_logic::checks::determinism(&piece, &entries, l.steps, &at, planted)
            };
            let (verdict, mut failures) = match ran {
                Ok(v) => (
                    "PASS",
                    v["failures"].as_array().cloned().unwrap_or_default(),
                ),
                Err(e) => ("BLOCKED", vec![e]),
            };
            failures.extend(replay);
            let verdict = if verdict == "PASS" && !failures.is_empty() {
                "FAIL"
            } else {
                verdict
            };
            out["check"] =
                json!({"kind": "logic.determinism", "verdict": verdict, "failures": failures});
        }
        out
    }

    fn budget_check(
        &self,
        doc: &str,
        piece: &Piece,
        rec: &Record,
        planted: deep_logic::Planted,
    ) -> Value {
        let mut check = deep_logic::budget::budget(piece, rec, 0.5, &["app".into()], planted);
        if self.scenario.module_planted.as_deref() == Some(crate::packs::PLANTED[5]) {
            let revision = self.query_revision(doc, None);
            let expansions = revision.as_ref().map_or(&[][..], |r| &r.expansions[..]);
            let derived = |f: &Value| {
                let item = f["item"].as_str().unwrap_or_default();
                expansions.iter().any(|e| e.derived.contains_key(item))
            };
            if let Some(failures) = check["failures"].as_array_mut() {
                failures.retain(|f| !derived(f));
                if failures.is_empty() {
                    check["verdict"] = json!("PASS");
                }
            }
        }
        check
    }

    /// A run's step hashes against the record of the first run on the same track, kept when there
    /// is none: each item's first step whose hash differs, with the entries it read.
    fn against_record(
        &mut self,
        doc: &str,
        held: &[Value],
        hashes: &[Value],
        piece: &deep_logic::piece::Piece,
        len: i64,
    ) -> Vec<Value> {
        let key = Value::Array(held.to_vec()).to_string();
        let Some(v) = self.scope_of_mut(doc).map(|s| &mut s.picks) else {
            return Vec::new();
        };
        let Some((_, first)) = v.runs.iter().find(|(k, _)| *k == key) else {
            v.runs.push((key, hashes.to_vec()));
            return Vec::new();
        };
        let mut failures = Vec::new();
        for item in &piece.items {
            let Some(k) = (0..hashes.len().min(first.len()))
                .find(|&k| hashes[k][&item.id] != first[k][&item.id])
            else {
                continue;
            };
            let t = k as i64 * len;
            let read: Vec<&Value> = held
                .iter()
                .filter(|e| e["t"].as_i64().is_some_and(|et| et <= t && et > t - len))
                .collect();
            let entry = read.first().copied().or_else(|| {
                held.iter()
                    .rfind(|e| e["t"].as_i64().is_some_and(|et| et <= t))
            });
            failures.push(json!({"item": item.id, "run": "replay", "step": k, "t": t, "field": "step_hash",
                "recorded": first[k][&item.id], "replayed": hashes[k][&item.id], "entry": entry, "inputs": read}));
        }
        failures
    }
}
fn input_replay(
    piece: &Rc<deep_logic::piece::Piece>,
    read: &[Value],
    recorded: &[Value],
    steps: i64,
    planted: deep_logic::Planted,
) -> Value {
    let reading = crate::input::device::planted("replay_reads_device");
    let entries: Vec<Entry> = crate::input::device::replayed(read, reading)
        .iter()
        .filter_map(Entry::parse)
        .collect();
    let mut rec = Record::default();
    let ran = World::new(
        piece.clone(),
        track_of(&entries),
        false,
        planted,
        &mut rec,
        None,
    );
    let Ok(mut world) = ran else {
        return json!({"kind": "input.replay", "verdict": "FAIL", "failures": [{"why": "the recorded track doesn't replay"}]});
    };
    let (replayed, _) = step_rows(&mut world, &mut rec, piece, steps, true);
    let differs = (replayed.iter().zip(recorded))
        .find(|(r, h)| r["hash"] != **h)
        .map(|(r, h)| json!({"step": r["step"], "recorded": h, "replayed": r["hash"],
            "why": format!("step {} replays from the input track to another state than the record holds", r["step"])}));
    match differs {
        Some(f) => json!({"kind": "input.replay", "verdict": "FAIL", "failures": [f]}),
        None => json!({"kind": "input.replay", "verdict": "PASS", "failures": []}),
    }
}
