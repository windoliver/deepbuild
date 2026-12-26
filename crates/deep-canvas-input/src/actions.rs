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
pub const PLANTED: [&str; 9] = [
    "actions_writes_no_release",
    "actions_releases_in_current_context",
    "actions_repeat_for_holds",
    "actions_toggle_releases_on_let_go",
    "pad_backend_scales_coarse",
    "stick_radial_zeroes_each_axis",
    "stick_fine_writes_each_frame",
    "look_backend_marks_accelerated_raw",
    "router_logs_every_key",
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

pub fn prompts_at(doc: &Value, t: i64, layout: &Layout, devices: Devices) -> Vec<(String, String)> {
    let items = doc.get("items").and_then(Value::as_object);
    items
        .into_iter()
        .flatten()
        .filter_map(|(id, item)| {
            let text = label(doc, prompt_of(item)?, t, layout, devices)?;
            Some((id.clone(), text))
        })
        .collect()
}

pub fn write_prompts(doc: &mut Value, prompts: &[(String, String)]) {
    for (id, text) in prompts {
        doc["items"][id]["params"]["text"] = json!(text);
    }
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
    pub player: Option<u8>,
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

    fn centre(&mut self, rest: T, t: i64, step: Option<i64>, serial: u32) -> Option<(i64, T, u32)> {
        let moved = self.written != rest || self.open.is_some();
        moved.then(|| self.read(rest, t, step, serial)).flatten()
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
            player: None,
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
            player: None,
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
                player: None,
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
                        player: None,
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
                        player: None,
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
                    player: None,
                });
                continue;
            }
            out.push(Wrote {
                t,
                control: spec.id.clone(),
                value: json!({"action": action, "repeat": 0}),
                serial,
                player: None,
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
            .collect::<Vec<_>>();
        if pressed.is_empty() && self.planted == Some(PLANTED[8]) {
            out.extend(self.specs.first().map(|spec| Wrote {
                t,
                control: spec.id.clone(),
                value: json!({"key": code}),
                serial,
            }));
        }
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

    pub fn forget(&mut self) {
        self.held.clear();
        self.downs.clear();
        self.latched.clear();
        self.pending.clear();
    }

    pub fn dropped(&mut self, slot: u32, t: i64, serial: u32) -> Vec<Wrote> {
        let mut out = self.due(t);
        self.held
            .retain(|held| matches!(held.by, Bound::Key(_)) || held.slot != slot);
        out.extend(self.releases(
            |by, of| matches!(by, Bound::Pad(_)) && of == slot,
            t,
            serial,
        ));
        for (c, spec) in self.specs.iter().enumerate() {
            let centred = |(t, value, serial)| Wrote {
                t,
                control: spec.id.clone(),
                value,
                serial,
                player: None,
            };
            for (trigger, axis) in self.triggers[c].iter_mut().enumerate() {
                let rest = axis.centre(0, t, spec.step, serial);
                out.extend(rest.map(|(at, v, serial)| centred((at, pull(trigger, v), serial))));
            }
            for (stick, axis) in self.sticks[c].iter_mut().enumerate() {
                let rest = axis.centre([0, 0], t, spec.step, serial);
                out.extend(rest.map(|(at, v, serial)| centred((at, tilted(stick, v), serial))));
            }
        }
        out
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
                            player: None,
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
                            player: None,
                        });
                    }
                }
            }
        }
        out
    }
}

#[cfg(test)]
mod tests;
