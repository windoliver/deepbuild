use std::collections::BTreeSet;

use serde_json::{json, Map, Value};

use crate::curve::Sample;
use crate::eval::{Local, Validity};
use crate::program::{Program, State, TRANSFORM};

pub struct Frame {
    pub t: i64,
    pub doc_t: i64,
    pub pass: i64,
    pub items: Map<String, Value>,
    pub channels: Vec<(String, Sample)>,
    pub placements: Vec<(String, Option<Local>)>,
    pub cameras: Vec<(String, [f64; 3])>,
    pub valid_until: Option<i64>,
    pub unwritten: Vec<String>,
}

fn at_object(item: &mut Map<String, Value>) -> &mut Map<String, Value> {
    let at = item
        .entry("at")
        .or_insert_with(|| Value::Object(Map::new()));
    if !at.is_object() {
        *at = Value::Object(Map::new());
    }
    at.as_object_mut().expect("an object")
}

fn write(item: &mut Value, field: &[String], value: Value) -> Result<(), ()> {
    let Some((last, rest)) = field.split_last() else {
        *item = value;
        return Ok(());
    };
    let next_op = |depth: usize| depth == 2 && field[0] == "params" && field[1] == "ops";
    let mut at = item;
    for (depth, name) in rest.iter().enumerate() {
        let named = at
            .as_object()
            .is_some_and(|m| m.contains_key(name.as_str()));
        if depth == 3 && rest[0] == "params" && rest[1] == "ops" && !named {
            at = through_op(at);
        }
        if at.is_null() && next_op(depth) && name.parse::<usize>().is_ok() {
            *at = Value::Array(Vec::new());
        }
        at = match at {
            Value::Array(list) => {
                let i = name.parse::<usize>().map_err(|_| ())?;
                if i == list.len() && next_op(depth) {
                    list.push(Value::Null);
                }
                list.get_mut(i).ok_or(())?
            }
            other => {
                if !other.is_object() {
                    *other = Value::Object(Map::new());
                }
                match other.as_object_mut() {
                    Some(map) => map.entry(name.clone()).or_insert(Value::Null),
                    None => return Ok(()),
                }
            }
        };
    }
    if rest.len() == 3 && rest[0] == "params" && rest[1] == "ops" {
        at = through_op(at);
    }
    match at {
        Value::Array(list) => {
            let i = last.parse::<usize>().map_err(|_| ())?;
            *list.get_mut(i).ok_or(())? = value;
        }
        other => {
            if !other.is_object() {
                *other = Value::Object(Map::new());
            }
            if let Some(map) = other.as_object_mut() {
                map.insert(last.clone(), value);
            }
        }
    }
    Ok(())
}

fn through_op(op: &mut Value) -> &mut Value {
    let one = matches!(op, Value::Object(map) if map.len() == 1);
    if !one {
        return op;
    }
    let Value::Object(map) = op else {
        unreachable!("checked above")
    };
    let inner = map.values_mut().next().expect("one key");
    if !inner.is_object() {
        *inner = Value::Object(Map::new());
    }
    inner
}

pub fn items(doc: &Map<String, Value>, program: &Program, state: &State) -> Map<String, Value> {
    items_noting(doc, program, state, &mut Vec::new())
}

fn items_noting(
    doc: &Map<String, Value>,
    program: &Program,
    state: &State,
    unwritten: &mut Vec<String>,
) -> Map<String, Value> {
    let items = match doc.get("items") {
        Some(Value::Object(items)) => items.clone(),
        _ => Map::new(),
    };
    let mut items = evaluated_noting(items, program, state, unwritten);
    keep_pose(doc, &mut items);
    crate::held::apply(doc, program, state, &mut items);
    crate::trail::flat(doc, program, state, &mut items);
    items
}

pub fn items_where(
    doc: &Map<String, Value>,
    program: &Program,
    state: &State,
    keep: impl Fn(&str) -> bool,
) -> Map<String, Value> {
    let items = match doc.get("items") {
        Some(Value::Object(items)) => items
            .iter()
            .filter(|(id, _)| keep(id))
            .map(|(id, item)| (id.clone(), item.clone()))
            .collect(),
        _ => Map::new(),
    };
    let mut items = evaluated(items, program, state);
    keep_pose(doc, &mut items);
    crate::held::apply(doc, program, state, &mut items);
    crate::trail::flat(doc, program, state, &mut items);
    items
}

pub fn written(doc: &Map<String, Value>, program: &Program, state: &State) -> Map<String, Value> {
    written_with(doc, program, state, |_| false)
}

pub fn written_with(
    doc: &Map<String, Value>,
    program: &Program,
    state: &State,
    also: impl Fn(&str) -> bool,
) -> Map<String, Value> {
    let named: BTreeSet<&str> = program
        .fields
        .iter()
        .filter_map(|f| program.items.get(f.item?))
        .map(String::as_str)
        .chain(program.rows.iter().map(|r| r.item.as_str()))
        .collect();
    let items = match doc.get("items") {
        Some(Value::Object(items)) => items
            .iter()
            .filter(|(id, item)| named.contains(id.as_str()) || reads_data(item) || also(id))
            .map(|(id, item)| (id.clone(), item.clone()))
            .collect(),
        _ => Map::new(),
    };
    let mut items = evaluated(items, program, state);
    keep_pose(doc, &mut items);
    items
}

fn keep_pose(doc: &Map<String, Value>, items: &mut Map<String, Value>) {
    let Some(id) = doc.get("posed").and_then(Value::as_str) else {
        return;
    };
    let own = doc
        .get("items")
        .and_then(|items| items.get(id)?.get("params"));
    let drawn = items.get_mut(id).and_then(|cam| cam.get_mut("params"));
    let (Some(own), Some(Value::Object(drawn))) = (own, drawn) else {
        return;
    };
    for field in ["position", "target", "orbit", "roll", "fov", "view_width"] {
        match own.get(field) {
            Some(value) => drawn.insert(field.into(), value.clone()),
            None => drawn.remove(field),
        };
    }
}

pub(crate) fn evaluated(
    items: Map<String, Value>,
    program: &Program,
    state: &State,
) -> Map<String, Value> {
    evaluated_noting(items, program, state, &mut Vec::new())
}

fn evaluated_noting(
    mut items: Map<String, Value>,
    program: &Program,
    state: &State,
    unwritten: &mut Vec<String>,
) -> Map<String, Value> {
    for (i, id) in program.items.iter().enumerate() {
        let Some(item) = items.get_mut(id).and_then(Value::as_object_mut) else {
            continue;
        };
        let slots = &state.slots[i * TRANSFORM..(i + 1) * TRANSFORM];
        let at = at_object(item);
        at.insert("pos".into(), json!(slots[0..3]));
        at.insert("rot".into(), json!(slots[3..6]));
        at.insert("scale".into(), json!(slots[6..9]));
    }
    for field in &program.fields {
        let Some((id, item)) = field
            .item
            .and_then(|i| program.items.get(i))
            .and_then(|id| Some((id, items.get_mut(id)?)))
        else {
            continue;
        };
        let run = &state.slots[field.slot..field.slot + field.width];
        let value = match run {
            [one] if field.boolean => json!(*one >= 0.5),
            run if field.shape.is_some() => {
                let shape = crate::morph::unflat(run, field.shape.as_ref().expect("a shape"));
                if field.path == ["path"] {
                    if let Some(params) = item.get_mut("params").and_then(Value::as_object_mut) {
                        let d = json!(crate::morph::d_of(&shape));
                        if let Some(outline) =
                            params.get_mut("outline").and_then(Value::as_object_mut)
                        {
                            outline.insert("d".into(), d);
                            outline.remove("svg");
                        } else {
                            params.remove("verbs");
                            params.remove("pts");
                            params.insert("d".into(), d);
                        }
                    }
                    continue;
                }
                crate::morph::value_of(&shape)
            }
            [one] if field.enumerated => json!(program.label(*one)),
            [one] => json!(one),
            many => json!(many),
        };
        if write(item, &field.path, value).is_err() {
            unwritten.push(format!("items/{id}/{}", field.path.join("/")));
        }
    }
    for rows in &program.rows {
        if let Some(item) = items.get_mut(&rows.item) {
            rows.write(item, state.t);
        }
    }
    let data = || {
        let held = program.fields.iter();
        held.filter_map(|f| Some((f.data.as_ref()?, f)))
    };
    for item in items.values_mut() {
        let counter = reads_data(item);
        let slots = template_data(item);
        if !counter && slots.is_empty() {
            continue;
        }
        for (name, f) in data() {
            let x = state.slots[f.slot];
            let value = match counter {
                true => json!(x),
                false if f.written && slots.contains(name) => program.held(f, x),
                false => continue,
            };
            let _ = write(item, &["params".into(), "data".into(), name.clone()], value);
        }
    }
    items
}

fn template_data(item: &Value) -> Vec<String> {
    let template = item.pointer("/params/template").and_then(Value::as_str);
    let parts = template.and_then(|t| deep_canvas::template::parts(t).ok());
    parts
        .into_iter()
        .flatten()
        .filter_map(|p| match p {
            deep_canvas::template::Part::Slot(s, _) => s.strip_prefix("data/").map(str::to_string),
            deep_canvas::template::Part::Words(_) => None,
        })
        .collect()
}

pub fn shown_values(doc: &Map<String, Value>, program: &Program, state: &State) -> Value {
    let data: Map<String, Value> = program
        .fields
        .iter()
        .filter(|f| f.written)
        .filter_map(|f| Some((f.data.clone()?, program.held(f, state.slots[f.slot]))))
        .collect();
    let assemblies: Map<String, Value> = program
        .assemblies
        .iter()
        .map(|a| (a.id.clone(), json!(a.held(state.slots[a.slot]))))
        .collect();
    let mut entries: Vec<&crate::input::Entry> = program
        .options
        .input
        .iter()
        .filter(|e| e.t <= state.t)
        .collect();
    entries.sort_by_key(|e| e.key());
    let controls: Map<String, Value> = doc
        .get("controls")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .map(|(id, c)| {
            let last = entries
                .iter()
                .rev()
                .find(|e| e.control == *id)
                .map(|e| e.value.clone());
            let default = || c.get("default").or_else(|| c.pointer("/range/0")).cloned();
            (id.clone(), last.or_else(default).unwrap_or(Value::Null))
        })
        .collect();
    json!({"data": data, "assemblies": assemblies, "controls": controls})
}

pub fn shown_doc(doc: &Map<String, Value>, program: &Program, state: &State) -> Value {
    if program.options.planted == crate::program::Planted::ReadoutReadsDocument {
        return Value::Object(doc.clone());
    }
    let shown = shown_values(doc, program, state);
    let mut out = Value::Object(doc.clone());
    for (name, v) in shown["data"].as_object().into_iter().flatten() {
        match out.pointer_mut(&format!("/data/{name}")) {
            Some(Value::Object(entry)) => {
                entry.insert("value".into(), v.clone());
            }
            Some(bare) => *bare = v.clone(),
            None => {}
        }
    }
    for section in ["assemblies", "controls"] {
        for (id, v) in shown[section].as_object().into_iter().flatten() {
            if let Some(Value::Object(entry)) = out.get_mut(section).and_then(|s| s.get_mut(id)) {
                entry.insert("value".into(), v.clone());
            }
        }
    }
    out
}

fn reads_data(item: &Value) -> bool {
    item.pointer("/params/text/counter").is_some()
}

pub fn frame(doc: &Map<String, Value>, program: &Program, t: i64, validity: Validity) -> Frame {
    frame_with(doc, program, t, validity, &mut program.state())
}

pub fn frame_with(
    doc: &Map<String, Value>,
    program: &Program,
    t: i64,
    validity: Validity,
    state: &mut State,
) -> Frame {
    program.evaluate(t, validity, state);
    let state = &*state;
    let motion = &program.motion;
    let mut at = 0;
    let mut channels: Vec<(String, Sample)> = motion
        .channels
        .iter()
        .zip(&state.iterations)
        .map(|(c, &iterations)| {
            let width = c.curve.keys.first().map_or(1, |k| k.value.len());
            let value = state.values[at..at + width].to_vec();
            at += width;
            (c.id.clone(), Sample { value, iterations })
        })
        .collect();
    if !motion.follows.is_empty() {
        let follows = motion.follows.iter().enumerate().map(|(f, follow)| {
            let value = vec![state.values[program.values_len + f]];
            (
                follow.id.clone(),
                Sample {
                    value,
                    iterations: 0,
                },
            )
        });
        channels.extend(follows);
        channels.sort_by(|a, b| a.0.cmp(&b.0));
    }
    let cameras = motion
        .cameras
        .iter()
        .zip(&state.cameras)
        .map(|((id, _), target)| (id.clone(), *target))
        .collect();
    let placements = motion
        .placements
        .iter()
        .zip(&state.locals)
        .map(|(p, l)| (p.id.clone(), *l))
        .collect();
    let mut unwritten = Vec::new();
    let items = items_noting(doc, program, state, &mut unwritten);
    Frame {
        t,
        doc_t: state.doc_t,
        pass: state.pass,
        items,
        channels,
        placements,
        cameras,
        valid_until: state.valid_until,
        unwritten,
    }
}
