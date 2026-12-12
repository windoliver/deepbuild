use std::collections::BTreeSet;

use deep_canvas::columns::{element_at, source};
use deep_canvas::document::Issue;
use deep_canvas::registry::lists::SealedEntry;
use serde_json::{json, Map, Value};

use crate::keys::{bound_by, chord_label, pad_glyph, Bound, Layout};
use crate::look::{Lock, Motion, Sums, RELEASE_KEY};
use crate::pads::{pulled, Reading, Stick, PRECISIONS, SHAPES, STICKS, TRIGGERS};

pub const KIND: &str = "actions";
pub const SHARED_CHORD: &str = "actions.chord";
pub const BAD_CONTEXT: &str = "actions.context";
pub const BAD_BINDING: &str = "actions.binding";
pub const SLOTS: usize = 4;
pub const MOST_ACTIONS: usize = 256;
pub const MOST_CONTEXTS: usize = 32;
const MOST_REPEATS: u32 = u16::MAX as u32;
pub const PLANTED: [&str; 8] = [
    "actions_writes_no_release",
    "actions_releases_in_current_context",
    "actions_repeat_for_holds",
    "actions_toggle_releases_on_let_go",
    "pad_backend_scales_coarse",
    "stick_radial_zeroes_each_axis",
    "stick_fine_writes_each_frame",
    "look_backend_marks_accelerated_raw",
];
const COARSE_TO_FINE: i32 = 512;
const FLICKS: f64 = deep_canvas::grammar::FLICKS_PER_SECOND as f64;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Repeat {
    pub delay: f64,
    pub rate: f64,
}

impl Repeat {
    fn time(&self, pressed: i64, k: u32) -> i64 {
        pressed + (FLICKS * (self.delay + f64::from(k - 1) / self.rate)).round() as i64
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Action {
    pub name: String,
    pub chords: Vec<Bound>,
    pub repeat: Option<Repeat>,
    pub release: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Spec {
    pub id: String,
    pub actions: Vec<Action>,
    pub contexts: Vec<(String, Vec<usize>)>,
    pub context: Option<String>,
    pub bindings: Option<String>,
    pub toggle: Option<String>,
    pub sticks: [Option<Stick>; 2],
    pub triggers: [Option<f64>; 2],
    pub look: Option<Vec<String>>,
    pub lock_end: bool,
    pub step: Option<i64>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Refused {
    pub step: i64,
    pub actions: [usize; 2],
    pub code: i32,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Table {
    places: Vec<Vec<Option<Bound>>>,
    pub refused: Vec<Refused>,
    pub rebound: Vec<Option<(i64, Bound)>>,
}

impl Table {
    pub fn chords(&self, action: usize) -> impl Iterator<Item = &Bound> {
        self.places[action].iter().flatten()
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum Device {
    Keys,
    Pad(Option<String>),
}

fn chord(keys: &str) -> String {
    let mut held: Vec<&str> = keys.split('+').collect();
    held.sort_unstable();
    held.dedup();
    held.join("+")
}

fn holds(by: &Bound, key: &str) -> bool {
    matches!(by, Bound::Key(chord) if chord.split('+').any(|k| k == key))
}

fn names(v: Option<&Value>) -> Vec<&str> {
    let list = v.and_then(Value::as_array);
    list.into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect()
}

fn step_of(doc: &Value, control: &str) -> Option<i64> {
    let items = doc.get("items")?.as_object()?;
    let reader = items
        .values()
        .filter(|i| i["kind"] == "logic@1")
        .find(|i| names(i.pointer("/params/reads")).contains(&control))?;
    let hz = reader
        .pointer("/params/step_rate")
        .map_or(Some(60.0), Value::as_f64)?;
    deep_canvas::time::step_length(hz).ok()
}

pub fn step_at_or_after(time: i64, step: i64) -> i64 {
    (time + step - 1).div_euclid(step) * step
}

fn array<'a>(doc: &'a Value, path: Option<&String>) -> Option<&'a Value> {
    doc.get("arrays")?.get(path?)
}

impl Spec {
    pub fn of(doc: &Value, id: &str, control: &Value) -> Option<Spec> {
        if control.get("kind").and_then(Value::as_str) != Some(KIND) {
            return None;
        }
        let declared = control.get("actions").and_then(Value::as_object);
        let actions: Vec<Action> = declared
            .into_iter()
            .flatten()
            .map(|(name, a)| Action {
                name: name.clone(),
                chords: names(a.get("keys"))
                    .into_iter()
                    .map(|keys| Bound::Key(chord(keys)))
                    .chain(
                        names(a.get("pad"))
                            .into_iter()
                            .map(|button| Bound::Pad(button.to_string())),
                    )
                    .collect(),
                repeat: a
                    .get("key_repeat")
                    .filter(|r| r.is_object())
                    .map(|r| Repeat {
                        delay: r.get("delay").and_then(Value::as_f64).unwrap_or(0.4),
                        rate: r.get("rate").and_then(Value::as_f64).unwrap_or(10.0),
                    })
                    .filter(|r| r.delay >= 0.0 && r.rate > 0.0),
                release: a.get("release").and_then(Value::as_bool) == Some(true),
            })
            .collect();
        let index = |name: &str| actions.iter().position(|a| a.name == name);
        let contexts = match control.get("contexts").and_then(Value::as_object) {
            Some(named) => named
                .iter()
                .map(|(name, held)| {
                    let held = names(Some(held)).into_iter().filter_map(index).collect();
                    (name.clone(), held)
                })
                .collect(),
            None => vec![(String::new(), (0..actions.len()).collect())],
        };
        let field = |name: &str| {
            let path = control.get(name).and_then(Value::as_str);
            path.map(str::to_string)
        };
        let zone = |of: &str, name: &str, default: f64| {
            let fields = control.get(of)?.get(name)?;
            let dead_zone = fields.get("dead_zone").and_then(Value::as_f64);
            Some((fields, dead_zone.unwrap_or(default)))
        };
        let stick = |name: &str| {
            zone("sticks", name, 0.2).map(|(fields, dead_zone)| Stick {
                dead_zone,
                outer: fields.get("outer").and_then(Value::as_f64),
                curve: fields.get("curve").and_then(Value::as_f64),
                radial: fields.get("shape").and_then(Value::as_str) == Some(SHAPES[1]),
                fine: fields.get("precision").and_then(Value::as_str) == Some(PRECISIONS[1]),
            })
        };
        let trigger = |name: &str| zone("triggers", name, 0.05).map(|(_, dead_zone)| dead_zone);
        Some(Spec {
            id: id.to_string(),
            contexts,
            context: field("context"),
            bindings: field("bindings"),
            toggle: field("toggle").filter(|path| path != "none"),
            sticks: STICKS.map(stick),
            triggers: TRIGGERS.map(trigger),
            look: crate::look::buttons(control),
            lock_end: control.pointer("/look/lock_end").and_then(Value::as_bool) == Some(true),
            step: step_of(doc, id),
            actions,
        })
    }

    pub fn context_at(&self, doc: &Value, t: i64) -> Result<usize, (i64, i64)> {
        let picked = array(doc, self.context.as_ref()).and_then(|a| element_at(a, 0, t));
        let (value, step) = picked.map_or((0, 0), |(value, step)| (value as i64, step));
        let context = usize::try_from(value).ok();
        context
            .filter(|c| *c < self.contexts.len())
            .ok_or((value, step))
    }

    pub fn toggled(&self, doc: &Value, action: usize, t: i64) -> bool {
        let slot = array(doc, self.toggle.as_ref()).and_then(|a| element_at(a, action, t));
        self.actions[action].release && slot.is_some_and(|(value, _)| value as i64 == 1)
    }

    fn sharing(&self, action: usize) -> impl Iterator<Item = usize> + '_ {
        let held = self
            .contexts
            .iter()
            .filter(move |(_, c)| c.contains(&action));
        let others: BTreeSet<usize> = held.flat_map(|(_, c)| c.iter().copied()).collect();
        others.into_iter().filter(move |o| *o != action)
    }

    fn rebind(&self, table: &mut Table, slot: usize, code: i32, step: i64, at: i64) {
        let (action, place) = (slot / SLOTS, slot % SLOTS);
        let declared = self.actions[action].chords.get(place).cloned();
        let asked = bound_by(code);
        let taken = asked.as_ref().and_then(|by| {
            self.sharing(action)
                .find(|other| table.chords(*other).any(|held| held == by))
        });
        if table.places[action].len() <= place {
            table.places[action].resize(place + 1, None);
        }
        if let Some(other) = taken {
            table.places[action][place] = declared;
            table.refused.push(Refused {
                step,
                actions: [other.min(action), other.max(action)],
                code,
            });
            return;
        }
        let bound = asked.or(declared);
        table.rebound[action] = bound.clone().map(|by| (at, by));
        table.places[action][place] = bound;
    }

    pub fn table(&self, doc: &Value, t: i64) -> Table {
        let mut table = Table {
            places: self
                .actions
                .iter()
                .map(|a| a.chords.iter().cloned().map(Some).collect())
                .collect(),
            refused: Vec::new(),
            rebound: vec![None; self.actions.len()],
        };
        let Some(written) = array(doc, self.bindings.as_ref()) else {
            return table;
        };
        let every = written["every"].as_i64().unwrap_or(1).max(1);
        let upto = t.div_euclid(every);
        let mut held = vec![0; self.actions.len() * SLOTS];
        for change in written["steps"].as_array().into_iter().flatten() {
            let Some(step) = change["step"].as_i64().filter(|k| *k <= upto) else {
                continue;
            };
            for run in change["values"].as_array().into_iter().flatten() {
                let start = run[0].as_u64().unwrap_or(0) as usize;
                for (j, value) in run[1].as_array().into_iter().flatten().enumerate() {
                    let code = value.as_f64().map_or(0, |c| c as i32);
                    if held.get(start + j).is_some_and(|was| *was != code) {
                        held[start + j] = code;
                        self.rebind(&mut table, start + j, code, step, step * every);
                    }
                }
            }
        }
        table
    }

    fn held_at(&self, doc: &Value, t: i64) -> Vec<(usize, Bound)> {
        let Ok(context) = self.context_at(doc, t) else {
            return Vec::new();
        };
        let table = self.table(doc, t);
        let open = self.contexts[context].1.iter();
        open.flat_map(|a| {
            table
                .chords(*a)
                .map(|by| (*a, by.clone()))
                .collect::<Vec<_>>()
        })
        .collect()
    }

    pub fn prompt(
        &self,
        action: usize,
        doc: &Value,
        t: i64,
        layout: &Layout,
        devices: &[(i64, Device)],
    ) -> Option<String> {
        let table = self.table(doc, t);
        let last = devices.iter().rev().find(|(at, _)| *at <= t);
        let family = devices.iter().rev().find_map(|(at, device)| match device {
            Device::Pad(family) if *at <= t => Some(family.as_deref()),
            _ => None,
        });
        let pad = table.chords(action).find(|by| matches!(by, Bound::Pad(_)));
        let key = table.chords(action).find(|by| matches!(by, Bound::Key(_)));
        let moved = table.rebound[action]
            .as_ref()
            .filter(|(at, _)| last.is_none_or(|(written, _)| at >= written));
        let shown = match (moved, last) {
            (Some((_, by)), _) => Some(by),
            (None, Some((_, Device::Pad(_)))) => pad.or(key),
            (None, _) => key.or(pad),
        }?;
        Some(match shown {
            Bound::Key(chord) => chord_label(chord, layout),
            Bound::Pad(button) => pad_glyph(button, family.flatten())?.to_string(),
        })
    }
}

pub fn controls(doc: &Value) -> Vec<Spec> {
    let declared = doc.get("controls").and_then(Value::as_object);
    declared
        .into_iter()
        .flatten()
        .filter_map(|(id, control)| Spec::of(doc, id, control))
        .collect()
}

pub fn prompt_of(item: &Value) -> Option<&str> {
    let text = item
        .pointer("/params/text")
        .filter(|_| item["kind"] == "text@1")?;
    text.get("prompt")?.as_str()
}

fn holder<'a>(specs: &'a [Spec], action: &str) -> Option<(&'a Spec, usize)> {
    specs.iter().find_map(|spec| {
        let index = spec.actions.iter().position(|a| a.name == action)?;
        Some((spec, index))
    })
}

pub type Devices<'a> = &'a dyn Fn(&str) -> Vec<(i64, Device)>;

pub fn label(
    doc: &Value,
    action: &str,
    t: i64,
    layout: &Layout,
    devices: Devices,
) -> Option<String> {
    let specs = controls(doc);
    let (spec, index) = holder(&specs, action)?;
    spec.prompt(index, doc, t, layout, &devices(&spec.id))
}

pub fn prompted(doc: &Value, t: i64, layout: &Layout, devices: Devices) -> Option<Value> {
    let items = doc.get("items")?.as_object()?;
    let drawn: Vec<(&String, String)> = items
        .iter()
        .filter_map(|(id, item)| Some((id, label(doc, prompt_of(item)?, t, layout, devices)?)))
        .collect();
    if drawn.is_empty() {
        return None;
    }
    let mut out = doc.clone();
    for (id, text) in drawn {
        out["items"][id]["params"]["text"] = json!(text);
    }
    Some(out)
}

pub type Drawn<'a> = &'a mut dyn FnMut(i64) -> Map<String, Value>;

pub fn agree(
    doc: &Value,
    prompts: &Map<String, Value>,
    (steps, step): (i64, i64),
    layout: &Layout,
    devices: Devices,
    drawn: Drawn,
) -> Vec<Value> {
    let mut failures: Vec<Value> = Vec::new();
    for k in 0..steps {
        if failures.len() == prompts.len() {
            break;
        }
        let texts = drawn(k * step);
        for (id, action) in prompts {
            if failures.iter().any(|f| f["item"] == id.as_str()) {
                continue;
            }
            let action = action.as_str().unwrap_or_default();
            let want = label(doc, action, k * step, layout, devices);
            let shown = texts.get(id).and_then(Value::as_str);
            if want.is_some() && shown == want.as_deref() {
                continue;
            }
            let quoted = |text: Option<&str>, none: &str| {
                text.map_or(none.to_string(), |t| format!("\"{t}\""))
            };
            let what = format!(
                "prompt.agree: the text {id} draws {} at step {k}, where the binding of {action} current then reads {}",
                quoted(shown, "nothing"),
                quoted(want.as_deref(), "nothing: no actions control holds it"),
            );
            failures.push(json!({"code": "prompt.agree", "item": id, "action": action, "step": k, "drawn": shown, "want": want, "what": what}));
        }
    }
    failures
}

fn issue_field(name: &str) -> Option<&'static str> {
    [
        "check", "code", "severity", "ids", "path", "actual", "what", "fix",
    ]
    .into_iter()
    .find(|field| *field == name)
}

fn raised(code: &'static str, id: &str, path: String, actual: Value, what: String) -> Value {
    let issue = Issue {
        severity: "warning",
        ..Issue::error(code, id, path, actual.clone(), &what)
    };
    let mut out = issue.to_json();
    let held = actual.as_object().into_iter().flatten();
    for (field, value) in held.filter(|(field, _)| issue_field(field).is_none()) {
        out[field] = value.clone();
    }
    out
}

pub fn raised_at(doc: &Value, t: i64) -> Vec<Value> {
    let mut out = Vec::new();
    for spec in controls(doc) {
        if let Err((value, step)) = spec.context_at(doc, t) {
            let what = format!(
                "the context array holds {value} at step {step}, which names none of the control's {} contexts; a press resolves nothing while it lasts",
                spec.contexts.len()
            );
            let path = format!("controls/{}/context", spec.id);
            out.push(raised(
                BAD_CONTEXT,
                &spec.id,
                path,
                json!({"value": value, "step": step}),
                what,
            ));
        }
        for refusal in spec.table(doc, t).refused {
            let [first, second] = refusal.actions.map(|a| spec.actions[a].name.clone());
            let what = format!(
                "the bindings written at step {} would put one key or button on {first} and on {second}, which share a context; the slot keeps its declared chord",
                refusal.step
            );
            let actual =
                json!({"actions": [first, second], "step": refusal.step, "binding": refusal.code});
            let path = format!("controls/{}/bindings", spec.id);
            out.push(raised(BAD_BINDING, &spec.id, path, actual, what));
        }
    }
    out
}

fn between(v: Option<&Value>, low: f64, high: f64) -> bool {
    v.is_none_or(|v| v.as_f64().is_some_and(|n| n >= low && n <= high))
}

fn one_of(v: Option<&Value>, names: &[&str]) -> bool {
    v.is_none_or(|v| v.as_str().is_some_and(|n| names.contains(&n)))
}

fn written_as(doc: &Value, path: &str, count: usize) -> bool {
    let Some((item, name)) = path.split_once('.') else {
        return false;
    };
    let declared = &doc["items"][item]["params"]["writes"][name];
    declared["type"] == "i32" && declared["count"].as_u64() == Some(count as u64)
}

pub fn check(doc: &Value, sources: &[SealedEntry]) -> Vec<Issue> {
    let specs = controls(doc);
    let baked = (&doc["arrays"], doc.get("worlds").unwrap_or(&Value::Null));
    let mut out = crate::look::check(doc, &specs);
    for spec in &specs {
        let control = &doc["controls"][&spec.id];
        let at = |field: &str| format!("controls/{}/{field}", spec.id);
        for (context, held) in &spec.contexts {
            for (n, first) in held.iter().enumerate() {
                for second in &held[n + 1..] {
                    let (a, b) = (&spec.actions[*first], &spec.actions[*second]);
                    for shared in a.chords.iter().filter(|by| b.chords.contains(by)) {
                        let (Bound::Key(chord) | Bound::Pad(chord)) = shared;
                        let what = format!(
                            "the actions {} and {} both hold {chord} in the context {context}; one press can write one action",
                            a.name, b.name
                        );
                        let actual = json!({"context": context, "chord": chord, "actions": [a.name, b.name]});
                        out.push(Issue::error(
                            SHARED_CHORD,
                            &spec.id,
                            at("contexts"),
                            actual,
                            &what,
                        ));
                    }
                }
            }
        }
        let named = |field: &str| control.get(field).and_then(Value::as_object);
        let unheld = named("contexts")
            .into_iter()
            .flatten()
            .flat_map(|(context, held)| {
                let lost = names(Some(held)).into_iter();
                lost.filter(|a| !spec.actions.iter().any(|held| held.name == *a))
                    .map(move |a| (context, a))
            });
        for (context, action) in unheld {
            let what = format!(
                "the context {context} holds {action}, which is none of the control's actions"
            );
            out.push(Issue::error(
                "ref_unresolved",
                &spec.id,
                at("contexts"),
                json!(action),
                &what,
            ));
        }
        if spec.actions.len() > MOST_ACTIONS || spec.contexts.len() > MOST_CONTEXTS {
            let what = format!("an actions control takes at most {MOST_ACTIONS} actions and {MOST_CONTEXTS} contexts");
            let actual = json!({"actions": spec.actions.len(), "contexts": spec.contexts.len()});
            out.push(Issue::error(
                "out_of_range",
                &spec.id,
                at("actions"),
                actual,
                &what,
            ));
        }
        let shaped = named("sticks").into_iter().flatten().all(|(_, s)| {
            let dead_zone = s.get("dead_zone").and_then(Value::as_f64).unwrap_or(0.2);
            between(s.get("dead_zone"), 0.0, 1.0)
                && between(s.get("outer"), f64::EPSILON + dead_zone, 1.0)
                && between(s.get("curve"), 1.0, f64::MAX)
                && one_of(s.get("shape"), &SHAPES)
                && one_of(s.get("precision"), &PRECISIONS)
        });
        let mut triggers = named("triggers").into_iter().flatten();
        let pull_fits = triggers.all(|(_, t)| between(t.get("dead_zone"), 0.0, 1.0));
        let repeated = named("actions").into_iter().flatten().all(|(_, a)| {
            between(a.pointer("/key_repeat/delay"), 0.0, f64::MAX)
                && between(a.pointer("/key_repeat/rate"), f64::MIN_POSITIVE, f64::MAX)
        });
        if !shaped || !repeated || !pull_fits {
            let what = "a stick takes a dead_zone from 0 to 1, an outer past it up to 1, a curve of 1 or more, a shape of axis or radial and a precision of coarse or fine; a trigger a dead_zone from 0 to 1; key_repeat a delay of 0 or more and a rate over 0";
            out.push(Issue::error(
                "out_of_range",
                &spec.id,
                at("sticks"),
                control.clone(),
                what,
            ));
        }
        let read = [
            ("context", spec.context.as_ref(), 1),
            (
                "bindings",
                spec.bindings.as_ref(),
                spec.actions.len() * SLOTS,
            ),
            ("toggle", spec.toggle.as_ref(), spec.actions.len()),
        ];
        for (field, path, count) in read {
            let named = path.map(|path| source(baked, sources, &spec.id, &at(field), path));
            if let Some(Err(lacking)) =
                named.filter(|n| n.as_ref().is_err_and(|i| i.code == "module_missing"))
            {
                out.push(*lacking);
            } else if path.is_some_and(|path| !written_as(doc, path, count)) {
                let what = format!("{field} names an i32 array of count {count} that a logic item of the document writes, as <logic>.<name>");
                out.push(Issue::error(
                    "ref_unresolved",
                    &spec.id,
                    at(field),
                    json!(path),
                    &what,
                ));
            }
        }
    }
    for (id, item) in doc
        .get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        if let Some(action) = prompt_of(item).filter(|a| holder(&specs, a).is_none()) {
            let what = format!(
                "the prompt names {action}, an action no actions control of the document holds"
            );
            let path = format!("items/{id}/params/text");
            out.push(Issue::error(
                "ref_unresolved",
                id,
                path,
                json!(action),
                &what,
            ));
        }
    }
    out
}

#[derive(Clone, Debug, PartialEq)]
pub struct Wrote {
    pub t: i64,
    pub control: String,
    pub value: Value,
    pub serial: u32,
}

#[derive(Clone, Debug)]
struct Held {
    control: usize,
    action: usize,
    by: Bound,
    slot: u32,
    pressed: i64,
    next: u32,
    serial: u32,
    repeat: Repeat,
}

#[derive(Clone, Debug)]
struct Down {
    control: usize,
    action: usize,
    by: Bound,
    slot: u32,
}

#[derive(Clone, Copy, Debug, Default)]
struct Axis<T> {
    written: T,
    last: Option<i64>,
    open: Option<(i64, T, u32)>,
}

impl<T: Copy + PartialEq> Axis<T> {
    fn read(&mut self, value: T, t: i64, step: Option<i64>, serial: u32) -> Option<(i64, T, u32)> {
        let Some(len) = step else {
            let changed = value != self.written;
            self.written = value;
            return changed.then_some((t, value, serial));
        };
        let at = step_at_or_after(t, len);
        let at = match self.last == Some(at) {
            true => at + len,
            false => at,
        };
        self.open = Some((at, value, serial));
        self.closed(|at| at <= t)
    }

    fn due(&mut self, t: i64, step: Option<i64>) -> Option<(i64, T, u32)> {
        step?;
        self.closed(|at| at < t)
    }

    fn closed(&mut self, past: impl Fn(i64) -> bool) -> Option<(i64, T, u32)> {
        let (at, value, serial) = self.open.filter(|(at, ..)| past(*at))?;
        self.open = None;
        self.last = Some(at);
        let changed = value != self.written;
        self.written = value;
        changed.then_some((at, value, serial))
    }
}

fn tilted(stick: usize, [x, y]: [i32; 2]) -> Value {
    json!({"stick": STICKS[stick], "x": x, "y": y})
}

fn pull(trigger: usize, value: i32) -> Value {
    json!({"trigger": TRIGGERS[trigger], "value": value})
}

fn repeats(spec: &Spec, held: &mut Held, before: i64) -> Vec<Wrote> {
    let mut out = Vec::new();
    let repeat = held.repeat;
    while held.next <= MOST_REPEATS && repeat.time(held.pressed, held.next) < before {
        let time = repeat.time(held.pressed, held.next);
        let stamp = spec.step.map_or(time, |step| step_at_or_after(time, step));
        out.push(Wrote {
            t: stamp,
            control: spec.id.clone(),
            value: json!({"action": held.action, "repeat": held.next}),
            serial: held.serial,
        });
        held.next += 1;
    }
    out
}

#[derive(Clone, Debug)]
pub struct Live {
    pub specs: Vec<Spec>,
    down: BTreeSet<String>,
    held: Vec<Held>,
    downs: Vec<Down>,
    latched: Vec<(usize, usize)>,
    away: Vec<String>,
    pending: Vec<Wrote>,
    sticks: Vec<[Axis<[i32; 2]>; 2]>,
    triggers: Vec<[Axis<i32>; 2]>,
    lock: Lock,
    looks: Sums,
    planted: Option<&'static str>,
    frame: Option<i64>,
}

impl Live {
    pub fn planted(self, name: Option<&str>) -> Live {
        let planted = PLANTED.into_iter().find(|p| Some(*p) == name);
        Live { planted, ..self }
    }

    pub fn of(doc: &Value) -> Live {
        let specs = controls(doc);
        Live {
            sticks: vec![Default::default(); specs.len()],
            triggers: vec![Default::default(); specs.len()],
            specs,
            down: BTreeSet::new(),
            held: Vec::new(),
            downs: Vec::new(),
            latched: Vec::new(),
            away: Vec::new(),
            pending: Vec::new(),
            lock: Lock::default(),
            looks: Sums::default(),
            planted: None,
            frame: None,
        }
    }

    pub fn framed(self, frame: i64) -> Live {
        Live {
            frame: Some(frame),
            ..self
        }
    }

    fn stick_step(&self, spec: &Spec, stick: usize) -> Option<i64> {
        let fine = spec.sticks[stick].is_some_and(|shape| shape.fine);
        match fine && self.planted == Some(PLANTED[6]) {
            true => self.frame,
            false => spec.step,
        }
    }

    pub fn locked(&self) -> bool {
        self.lock.held()
    }

    pub fn looks_with(&self, button: &str) -> Option<&str> {
        let takes = |spec: &&Spec| {
            spec.look
                .as_ref()
                .is_some_and(|b| b.iter().any(|b| b == button))
        };
        self.specs.iter().find(takes).map(|spec| spec.id.as_str())
    }

    pub fn lock_on(&mut self, button: &str) -> bool {
        self.looks_with(button).is_some() && self.lock.take()
    }

    pub fn unlock(&mut self) -> bool {
        let closed = self.looks.all(&self.specs);
        self.pending.extend(closed);
        self.lock.end()
    }

    pub fn esc(&mut self, t: i64, serial: u32) -> Option<Vec<Wrote>> {
        if !self.unlock() {
            return None;
        }
        let mut out = self.due(t);
        let ends = self.specs.iter().filter(|s| s.look.is_some() && s.lock_end);
        out.extend(ends.map(|spec| Wrote {
            t,
            control: spec.id.clone(),
            value: json!({"lock_end": "esc"}),
            serial,
        }));
        Some(out)
    }

    fn releases(&mut self, gone: impl Fn(&Bound, u32) -> bool, t: i64, serial: u32) -> Vec<Wrote> {
        let (out, kept): (Vec<Down>, Vec<Down>) = std::mem::take(&mut self.downs)
            .into_iter()
            .partition(|d| gone(&d.by, d.slot));
        self.downs = kept;
        if self.planted == Some(PLANTED[0]) {
            return Vec::new();
        }
        let specs = &self.specs;
        out.into_iter()
            .map(|down| Wrote {
                t,
                control: specs[down.control].id.clone(),
                value: json!({"release": down.action}),
                serial,
            })
            .collect()
    }

    fn let_go(&mut self, code: &str, t: i64, serial: u32) -> Vec<Wrote> {
        self.down.remove(code);
        self.held.retain(|held| !holds(&held.by, code));
        let down = self.down.clone();
        let gone = |by: &Bound, _| match by {
            Bound::Key(chord) => holds(by, code) && chord.split('+').all(|k| !down.contains(k)),
            Bound::Pad(_) => false,
        };
        self.releases(gone, t, serial)
    }

    fn resolved_again(&self, doc: &Value, code: &str, t: i64, released: Vec<Wrote>) -> Vec<Wrote> {
        let now = |w: &Wrote| {
            let spec = self.specs.iter().find(|s| s.id == w.control)?;
            let held = spec.held_at(doc, t).into_iter();
            held.filter(|(_, by)| holds(by, code))
                .map(|(a, _)| a)
                .next()
        };
        let again = |w: Wrote| match now(&w) {
            Some(action) => Wrote {
                value: json!({"release": action}),
                ..w
            },
            None => w,
        };
        released.into_iter().map(again).collect()
    }

    pub fn let_go_elsewhere(&mut self, code: &str) -> bool {
        if !self.down.contains(code) || self.away.iter().any(|c| c == code) {
            return false;
        }
        self.held.retain(|held| !holds(&held.by, code));
        self.away.push(code.to_string());
        true
    }

    pub fn returned(&mut self, t: i64, serial: u32) -> Vec<Wrote> {
        if self.away.is_empty() {
            return Vec::new();
        }
        let mut out = self.due(t);
        for code in std::mem::take(&mut self.away) {
            out.extend(self.let_go(&code, t, serial));
        }
        out
    }

    pub fn motion(&mut self, motion: Motion, t: i64, serial: u32) -> Vec<Wrote> {
        match self.lock.delivers() {
            true => self.look(motion, t, serial),
            false => self.due(t),
        }
    }

    pub fn look(&mut self, motion: Motion, t: i64, serial: u32) -> Vec<Wrote> {
        let motion = match self.planted == Some(PLANTED[7]) {
            true => Motion {
                raw: true,
                ..motion
            },
            false => motion,
        };
        let closed = self.looks.add(&self.specs, motion, t, serial);
        self.pending.extend(closed);
        self.due(t)
    }

    pub fn due(&mut self, t: i64) -> Vec<Wrote> {
        let stick_steps: Vec<[Option<i64>; 2]> = (self.specs.iter())
            .map(|spec| [0, 1].map(|stick| self.stick_step(spec, stick)))
            .collect();
        let Live {
            specs,
            held,
            pending,
            sticks,
            triggers,
            looks,
            ..
        } = self;
        pending.extend(looks.before(specs, t));
        for (c, spec) in specs.iter().enumerate() {
            for (stick, axis) in sticks[c].iter_mut().enumerate() {
                if let Some((at, pair, serial)) = axis.due(t, stick_steps[c][stick]) {
                    pending.push(Wrote {
                        t: at,
                        control: spec.id.clone(),
                        value: tilted(stick, pair),
                        serial,
                    });
                }
            }
            for (trigger, axis) in triggers[c].iter_mut().enumerate() {
                if let Some((at, value, serial)) = axis.due(t, spec.step) {
                    pending.push(Wrote {
                        t: at,
                        control: spec.id.clone(),
                        value: pull(trigger, value),
                        serial,
                    });
                }
            }
        }
        for key in held.iter_mut() {
            pending.extend(repeats(&specs[key.control], key, t));
        }
        let (mut ready, later): (Vec<Wrote>, Vec<Wrote>) =
            std::mem::take(pending).into_iter().partition(|w| w.t <= t);
        *pending = later;
        ready.sort_by_key(|w| w.t);
        ready
    }

    fn press(
        &mut self,
        doc: &Value,
        pressed: Vec<(usize, usize, Bound)>,
        slot: u32,
        t: i64,
        serial: u32,
    ) -> Vec<Wrote> {
        let mut out = Vec::new();
        for (control, action, by) in pressed {
            let spec = &self.specs[control];
            if let Some(at) = self.latched.iter().position(|l| *l == (control, action)) {
                self.latched.remove(at);
                out.push(Wrote {
                    t,
                    control: spec.id.clone(),
                    value: json!({"release": action}),
                    serial,
                });
                continue;
            }
            out.push(Wrote {
                t,
                control: spec.id.clone(),
                value: json!({"action": action, "repeat": 0}),
                serial,
            });
            let toggled = spec.toggled(doc, action, t);
            if toggled {
                self.latched.push((control, action));
            }
            let held =
                spec.actions[action].release && (!toggled || self.planted == Some(PLANTED[3]));
            let each_step = (spec
                .step
                .filter(|_| held && self.planted == Some(PLANTED[2])))
            .map(|step| Repeat {
                delay: step as f64 / FLICKS,
                rate: FLICKS / step as f64,
            });
            if held && each_step.is_none() {
                let by = by.clone();
                self.downs.push(Down {
                    control,
                    action,
                    by,
                    slot,
                });
            }
            if let Some(repeat) = each_step.or(spec.actions[action].repeat) {
                self.held.push(Held {
                    control,
                    action,
                    by,
                    slot,
                    pressed: t,
                    next: 1,
                    serial,
                    repeat,
                });
            }
        }
        out
    }

    pub fn key(&mut self, doc: &Value, code: &str, down: bool, t: i64, serial: u32) -> Vec<Wrote> {
        if down && code == RELEASE_KEY {
            if let Some(ended) = self.esc(t, serial) {
                return ended;
            }
        }
        let mut out = self.due(t);
        if !down {
            let released = self.let_go(code, t, serial);
            out.extend(match self.planted == Some(PLANTED[1]) {
                true => self.resolved_again(doc, code, t, released),
                false => released,
            });
            return out;
        }
        if !self.down.insert(code.to_string()) {
            return out;
        }
        let keys = |by: &Bound| match by {
            Bound::Key(chord) => chord.split('+').count(),
            Bound::Pad(_) => 0,
        };
        let complete = |by: &Bound| match by {
            Bound::Key(chord) => chord.split('+').all(|key| self.down.contains(key)),
            Bound::Pad(_) => false,
        };
        let pressed = self
            .specs
            .iter()
            .enumerate()
            .filter_map(|(control, spec)| {
                let held = spec.held_at(doc, t).into_iter();
                let (action, by) = held
                    .filter(|(_, by)| holds(by, code) && complete(by))
                    .max_by_key(|(_, by)| keys(by))?;
                Some((control, action, by))
            })
            .collect();
        out.extend(self.press(doc, pressed, 0, t, serial));
        out
    }

    fn shaped(&self, shape: Stick, raw: [f64; 2]) -> [i32; 2] {
        match self.planted {
            Some(p) if p == PLANTED[4] && shape.fine => {
                let coarse = Stick {
                    fine: false,
                    ..shape
                };
                coarse.shaped(raw).map(|v| v * COARSE_TO_FINE)
            }
            Some(p) if p == PLANTED[5] => Stick {
                radial: false,
                ..shape
            }
            .shaped(raw),
            _ => shape.shaped(raw),
        }
    }

    pub fn pad(&mut self, doc: &Value, reading: &Reading, t: i64, serial: u32) -> Vec<Wrote> {
        self.pad_of(0, doc, reading, t, serial)
    }

    pub fn pad_of(
        &mut self,
        slot: u32,
        doc: &Value,
        reading: &Reading,
        t: i64,
        serial: u32,
    ) -> Vec<Wrote> {
        let mut out = self.due(t);
        match *reading {
            Reading::Button {
                button,
                down: false,
            } => {
                let by = Bound::Pad(button.to_string());
                self.held.retain(|held| held.by != by || held.slot != slot);
                out.extend(self.releases(|held, of| *held == by && of == slot, t, serial));
            }
            Reading::Button { button, down: true } => {
                let by = Bound::Pad(button.to_string());
                let pressed = self
                    .specs
                    .iter()
                    .enumerate()
                    .filter_map(|(control, spec)| {
                        let (action, by) = spec
                            .held_at(doc, t)
                            .into_iter()
                            .find(|(_, held)| *held == by)?;
                        Some((control, action, by))
                    })
                    .collect();
                out.extend(self.press(doc, pressed, slot, t, serial));
            }
            Reading::Stick { stick, raw } => {
                for (c, spec) in self.specs.iter().enumerate() {
                    let Some(shape) = spec.sticks[stick] else {
                        continue;
                    };
                    let pair = self.shaped(shape, raw);
                    let step = self.stick_step(spec, stick);
                    if let Some((at, pair, serial)) =
                        self.sticks[c][stick].read(pair, t, step, serial)
                    {
                        out.push(Wrote {
                            t: at,
                            control: spec.id.clone(),
                            value: tilted(stick, pair),
                            serial,
                        });
                    }
                }
            }
            Reading::Trigger { trigger, raw } => {
                for (c, spec) in self.specs.iter().enumerate() {
                    let Some(value) =
                        spec.triggers[trigger].map(|dead_zone| pulled(dead_zone, raw))
                    else {
                        continue;
                    };
                    if let Some((at, value, serial)) =
                        self.triggers[c][trigger].read(value, t, spec.step, serial)
                    {
                        out.push(Wrote {
                            t: at,
                            control: spec.id.clone(),
                            value: pull(trigger, value),
                            serial,
                        });
                    }
                }
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const STEP: i64 = deep_canvas::grammar::FLICKS_PER_SECOND / 60;

    fn written(count: usize, steps: &[(i64, usize, i64)]) -> Value {
        let steps: Vec<Value> = steps
            .iter()
            .map(|(step, at, value)| json!({"step": step, "changed": [[at, at + 1]], "values": [[at, [value]]]}))
            .collect();
        json!({"type": "i32", "count": count, "every": STEP, "linear": false, "steps": steps})
    }

    fn piece(control: Value, arrays: Value) -> Value {
        json!({
            "items": {"rules": {"kind": "logic@1", "params": {"step_rate": 60, "reads": ["moves"],
                "writes": {"mode": {"type": "i32", "count": 1}, "bindings": {"type": "i32", "count": 8}}}}},
            "controls": {"moves": control},
            "arrays": arrays,
        })
    }

    fn rebindable() -> Value {
        json!({"kind": "actions", "bindings": "rules.bindings",
            "actions": {"jump": {"keys": ["KeyW"], "pad": ["south"]}, "fire": {"keys": ["KeyF"]}}})
    }

    fn values(wrote: &[Wrote]) -> Vec<Value> {
        wrote.iter().map(|w| w.value.clone()).collect()
    }

    #[test]
    fn a_stick_that_changes_twice_in_one_step_writes_the_second_change_at_the_next_step() {
        let doc = piece(
            json!({"kind": "actions", "sticks": {"left": {}}}),
            json!({}),
        );
        let mut live = Live::of(&doc);
        let tilt = |x: f64| Reading::Stick {
            stick: 0,
            raw: [x, 0.0],
        };
        let first = live.pad(&doc, &tilt(0.5), 10 * STEP, 1);
        assert_eq!(values(&first), [json!({"stick": "left", "x": 32, "y": 0})]);
        assert_eq!(live.pad(&doc, &tilt(1.0), 10 * STEP + 5, 2), []);
        assert_eq!(live.due(10 * STEP + 9), []);
        let next = live.due(11 * STEP + 3);
        assert_eq!(values(&next), [json!({"stick": "left", "x": 64, "y": 0})]);
        assert_eq!((next[0].t, next[0].serial), (11 * STEP, 2));
        assert_eq!(live.pad(&doc, &tilt(0.5), 12 * STEP, 3).len(), 1);
        assert_eq!(live.pad(&doc, &tilt(1.0), 12 * STEP + 1, 4), []);
        assert_eq!(live.pad(&doc, &tilt(0.5), 12 * STEP + 2, 5), []);
        assert_eq!(live.due(14 * STEP), []);
        assert_eq!(live.pad(&doc, &tilt(0.75), 14 * STEP + 1, 6), []);
        assert_eq!(live.due(15 * STEP), []);
        let at_its_step = live.pad(&doc, &tilt(1.0), 15 * STEP, 7);
        assert_eq!(
            values(&at_its_step),
            [json!({"stick": "left", "x": 64, "y": 0})]
        );
        assert_eq!((at_its_step[0].t, at_its_step[0].serial), (15 * STEP, 7));
    }

    #[test]
    fn a_chord_of_two_keys_fires_when_its_last_key_goes_down_and_the_longer_chord_wins() {
        let control = json!({"kind": "actions", "actions": {
            "walk": {"keys": ["KeyW"]}, "run": {"keys": ["ShiftLeft+KeyW"]}}});
        let doc = piece(control, json!({}));
        let mut live = Live::of(&doc);
        assert_eq!(
            values(&live.key(&doc, "KeyW", true, 0, 1)),
            [json!({"action": 0, "repeat": 0})]
        );
        assert_eq!(live.key(&doc, "KeyW", true, 1, 2), []);
        assert_eq!(live.key(&doc, "KeyW", false, 2, 3), []);
        assert_eq!(live.key(&doc, "ShiftLeft", true, 3, 4), []);
        assert_eq!(
            values(&live.key(&doc, "KeyW", true, 4, 5)),
            [json!({"action": 1, "repeat": 0})]
        );
    }

    #[test]
    fn a_button_held_past_its_delay_repeats_at_steps_until_it_is_let_go() {
        let control = json!({"kind": "actions",
            "actions": {"fire": {"pad": ["south"], "key_repeat": {"delay": 0.05, "rate": 20}}}});
        let doc = piece(control, json!({}));
        let mut live = Live::of(&doc);
        let south = |down| Reading::Button {
            button: "south",
            down,
        };
        assert_eq!(live.pad(&doc, &south(true), 60 * STEP + 7, 1).len(), 1);
        let held = live.pad(&doc, &south(false), 70 * STEP, 2);
        assert_eq!(
            values(&held),
            [
                json!({"action": 0, "repeat": 1}),
                json!({"action": 0, "repeat": 2}),
                json!({"action": 0, "repeat": 3})
            ]
        );
        assert_eq!(
            held.iter().map(|w| w.t / STEP).collect::<Vec<_>>(),
            [64, 67, 70]
        );
        assert_eq!(live.due(90 * STEP), []);
    }

    #[test]
    fn a_toggled_sprint_releases_at_the_next_press_and_an_untoggled_one_at_its_let_go() {
        let control = |toggle: Value| {
            json!({"kind": "actions", "toggle": toggle,
                "actions": {"sprint": {"keys": ["ShiftLeft"], "release": true}}})
        };
        let run = |slot: i64, planted: Option<&str>| {
            let arrays = json!({"rules.toggle": written(1, &[(0, 0, slot)])});
            let doc = piece(control(json!("rules.toggle")), arrays);
            let mut live = Live::of(&doc).planted(planted);
            let mut out = live.key(&doc, "ShiftLeft", true, 100 * STEP, 1);
            out.extend(live.key(&doc, "ShiftLeft", false, 110 * STEP, 2));
            out.extend(live.key(&doc, "ShiftLeft", true, 300 * STEP, 3));
            out.iter()
                .map(|w| (w.t / STEP, w.value.clone()))
                .collect::<Vec<_>>()
        };
        let (press, release) = (json!({"action": 0, "repeat": 0}), json!({"release": 0}));
        assert_eq!(run(1, None), [(100, press.clone()), (300, release.clone())]);
        assert_eq!(
            run(0, None),
            [
                (100, press.clone()),
                (110, release.clone()),
                (300, press.clone())
            ]
        );
        assert_eq!(
            run(1, Some(PLANTED[3])),
            [(100, press), (110, release.clone()), (300, release)]
        );
    }

    #[test]
    fn a_toggle_of_none_is_no_toggle_and_the_check_takes_it() {
        let control = json!({"kind": "actions", "toggle": "none",
            "actions": {"sprint": {"keys": ["ShiftLeft"], "release": true}}});
        let doc = piece(control, json!({}));
        assert_eq!(check(&doc, &[]).len(), 0);
        let mut live = Live::of(&doc);
        let mut out = live.key(&doc, "ShiftLeft", true, 100 * STEP, 1);
        out.extend(live.key(&doc, "ShiftLeft", false, 110 * STEP, 2));
        assert_eq!(out.len(), 2);
    }

    #[test]
    fn a_rebind_moves_the_key_from_its_step_on_and_a_conflict_keeps_the_declared_chord() {
        let k = crate::keys::key_code("KeyK").unwrap_or(0);
        let arrays = json!({"rules.bindings": written(8, &[(100, 0, i64::from(k)), (200, 4, i64::from(k))])});
        let doc = piece(rebindable(), arrays);
        let spec = &controls(&doc)[0];
        let keys = |t: i64, action: usize| {
            spec.table(&doc, t)
                .chords(action)
                .cloned()
                .collect::<Vec<_>>()
        };
        assert_eq!(
            keys(99 * STEP, 0),
            [Bound::Key("KeyW".into()), Bound::Pad("south".into())]
        );
        assert_eq!(
            keys(100 * STEP, 0),
            [Bound::Key("KeyK".into()), Bound::Pad("south".into())]
        );
        assert_eq!(keys(300 * STEP, 1), [Bound::Key("KeyF".into())]);
        assert_eq!(spec.table(&doc, 199 * STEP).refused, []);
        let refused = spec.table(&doc, 300 * STEP).refused;
        assert_eq!(
            refused,
            [Refused {
                step: 200,
                actions: [0, 1],
                code: k
            }]
        );
        let raised = raised_at(&doc, 300 * STEP);
        assert_eq!(raised.len(), 1);
        assert_eq!(
            (&raised[0]["code"], &raised[0]["step"]),
            (&json!(BAD_BINDING), &json!(200))
        );
        assert_eq!(raised[0]["actions"], json!(["jump", "fire"]));
        let mut live = Live::of(&doc);
        assert_eq!(live.key(&doc, "KeyW", true, 150 * STEP, 1), []);
        assert_eq!(
            values(&live.key(&doc, "KeyK", true, 250 * STEP, 2)),
            [json!({"action": 0, "repeat": 0})]
        );
        assert_eq!(
            values(&live.key(&doc, "KeyF", true, 260 * STEP, 3)),
            [json!({"action": 1, "repeat": 0})]
        );
    }

    #[test]
    fn a_context_value_that_names_no_context_resolves_nothing_and_raises_actions_context() {
        let control = json!({"kind": "actions", "context": "rules.mode",
            "actions": {"north": {"keys": ["KeyW"]}, "up": {"keys": ["KeyW"]}},
            "contexts": {"walk": ["north"], "menu": ["up"]}});
        let doc = piece(
            control,
            json!({"rules.mode": written(1, &[(150, 0, 1), (300, 0, 7)])}),
        );
        let mut live = Live::of(&doc);
        let press = |live: &mut Live, step: i64| {
            let wrote = values(&live.key(&doc, "KeyW", true, step * STEP, 1));
            live.key(&doc, "KeyW", false, step * STEP + 1, 2);
            wrote
        };
        assert_eq!(press(&mut live, 100), [json!({"action": 0, "repeat": 0})]);
        assert_eq!(press(&mut live, 150), [json!({"action": 1, "repeat": 0})]);
        assert_eq!(press(&mut live, 310), [] as [Value; 0]);
        assert_eq!(raised_at(&doc, 200 * STEP), [] as [Value; 0]);
        let raised = raised_at(&doc, 310 * STEP);
        assert_eq!(
            (&raised[0]["code"], &raised[0]["value"], &raised[0]["step"]),
            (&json!(BAD_CONTEXT), &json!(7), &json!(310))
        );
    }

    #[test]
    fn the_check_refuses_a_chord_two_actions_of_one_context_hold_and_takes_it_across_contexts() {
        let control = |walk: Value| {
            json!({"kind": "actions",
            "actions": {"north": {"keys": ["KeyW"]}, "up": {"keys": ["KeyW"]}, "sprint": {"keys": ["KeyW"], "pad": ["south"]}},
            "contexts": {"walk": walk, "menu": ["up"]}})
        };
        assert_eq!(
            check(&piece(control(json!(["north"])), json!({})), &[]).len(),
            0
        );
        let issues = check(&piece(control(json!(["north", "sprint"])), json!({})), &[]);
        assert_eq!(issues.len(), 1);
        assert_eq!(issues[0].code, SHARED_CHORD);
        assert_eq!(issues[0].actual["actions"], json!(["north", "sprint"]));
        let unwritten = json!({"kind": "actions", "context": "rules.missing", "actions": {"north": {"keys": ["KeyW"]}}});
        let lacking = check(&piece(unwritten.clone(), json!({})), &[]);
        assert_eq!(lacking[0].code, "module_missing");
        assert_eq!(lacking[0].actual["module"], "logic");
        let logic_arrays = SealedEntry {
            name: "logic.array@1".into(),
            registry: deep_canvas::columns::REGISTRY.into(),
            origin: "first_party",
            module: "logic".into(),
            pack: String::new(),
            value: json!({"form": "<logic>.<name>"}),
            since: "R6".into(),
            digest: String::new(),
            kit: deep_canvas::registry::lists::KitResult {
                entry: "logic.array@1".into(),
                rules: Vec::new(),
            },
            twin: None,
            description: None,
        };
        assert_eq!(
            check(&piece(unwritten, json!({})), &[logic_arrays])[0].code,
            "ref_unresolved"
        );
        let narrow =
            json!({"kind": "actions", "sticks": {"left": {"dead_zone": 0.5, "outer": 0.5}}});
        assert_eq!(
            check(&piece(narrow, json!({})), &[])[0].code,
            "out_of_range"
        );
        let unshaped = json!({"kind": "actions", "sticks": {"left": {"shape": "round"}}});
        assert_eq!(
            check(&piece(unshaped, json!({})), &[])[0].code,
            "out_of_range"
        );
        let fine = json!({"kind": "actions", "sticks": {"left": {"shape": "radial", "precision": "fine"}}});
        assert_eq!(check(&piece(fine, json!({})), &[]), []);
    }

    #[test]
    fn a_fine_radial_stick_reads_its_fields_and_writes_its_pair() {
        let doc = piece(
            json!({"kind": "actions", "sticks": {"left": {"shape": "radial", "precision": "fine"}}}),
            json!({}),
        );
        let mut live = Live::of(&doc);
        let wrote = live.pad(
            &doc,
            &Reading::Stick {
                stick: 0,
                raw: [0.3, 0.05],
            },
            0,
            1,
        );
        assert_eq!(
            values(&wrote),
            [json!({"stick": "left", "x": 9_830, "y": 1_638})]
        );
    }

    #[test]
    fn a_prompt_reads_the_key_under_the_layout_then_the_pad_that_wrote_last_then_a_rebind() {
        let l = crate::keys::key_code("KeyL").unwrap_or(0);
        let arrays = json!({"rules.bindings": written(8, &[(500, 0, i64::from(l))])});
        let mut doc = piece(rebindable(), arrays);
        doc["items"]["hint"] = json!({"kind": "text@1", "params": {"text": {"prompt": "jump"}}});
        let azerty = Layout::from([("KeyW".to_string(), "Z".to_string())]);
        let pad = |control: &str| match control {
            "moves" => vec![(200 * STEP, Device::Pad(Some("shapes".into())))],
            _ => Vec::new(),
        };
        let at = |step: i64, layout: &Layout| label(&doc, "jump", step * STEP, layout, &pad);
        assert_eq!(at(100, &azerty).as_deref(), Some("Z"));
        assert_eq!(at(100, &Layout::new()).as_deref(), Some("W"));
        assert_eq!(at(220, &azerty).as_deref(), Some("(✕)"));
        assert_eq!(at(520, &azerty).as_deref(), Some("L"));
        let shown = prompted(&doc, 220 * STEP, &azerty, &pad).unwrap_or_default();
        assert_eq!(shown["items"]["hint"]["params"]["text"], "(✕)");
        let prompts = json!({"hint": "jump"})
            .as_object()
            .cloned()
            .unwrap_or_default();
        let texts = |doc: &Value, t: i64| {
            let shown = prompted(doc, t, &azerty, &pad).unwrap_or_else(|| doc.clone());
            let text = shown["items"]["hint"]["params"]["text"].clone();
            Map::from_iter([("hint".to_string(), text)])
        };
        let agreed = agree(&doc, &prompts, (600, STEP), &azerty, &pad, &mut |t| {
            texts(&doc, t)
        });
        assert_eq!(agreed, [] as [Value; 0]);
        let mut fixed = doc.clone();
        fixed["items"]["hint"]["params"]["text"] = json!("W");
        let failures = agree(&doc, &prompts, (600, STEP), &azerty, &pad, &mut |t| {
            texts(&fixed, t)
        });
        assert_eq!(failures.len(), 1);
        assert_eq!(
            (
                &failures[0]["item"],
                &failures[0]["step"],
                &failures[0]["want"]
            ),
            (&json!("hint"), &json!(0), &json!("Z"))
        );
    }
}
