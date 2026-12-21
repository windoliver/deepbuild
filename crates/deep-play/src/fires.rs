//! #194, #1834: what a document's logic items fire into its worlds (canvas primitives: Logic
//! `logic@1`, its fire region). At check each fired input must be one the world declares with
//! `on: {logic: <item>}`, and each such input one the item's `fires` lists. The piece the
//! logic module checks takes each input's number fields, in its kind's order, so the program's slot
//! holds them after its count. The fires are baked before the worlds that take them, and kept in
//! the form as `logic_fires`, which the shared derivation (derive.rs) reads.

use std::rc::Rc;

use deep_canvas::document::Issue;
use deep_canvas_physics::doc::number_fields;
use deep_logic::piece::Piece;
use deep_logic::world::{track_of, Entry, Record, World};
use serde_json::{json, Map, Value};

use crate::logic::refused;

/// Whether any logic item of `form` fires.
pub fn any(form: &Value) -> bool {
    items(form).any(|(_, fires)| fires.as_object().is_some_and(|o| !o.is_empty()))
        || worlds(form).any(|(_, w)| starts(w).next().is_some())
}

fn worlds(form: &Value) -> impl Iterator<Item = (&String, &Value)> {
    let listed = form.get("worlds").and_then(Value::as_object);
    listed.into_iter().flatten()
}

pub(crate) fn starts(world: &Value) -> impl Iterator<Item = (String, &str, &str)> {
    let ragdolls = world.get("ragdolls").and_then(Value::as_object);
    ragdolls.into_iter().flatten().filter_map(|(id, r)| {
        let (logic, kind) = r.get("start")?.as_str()?.rsplit_once('.')?;
        Some((format!("{id}#start"), logic, kind))
    })
}

fn items(form: &Value) -> impl Iterator<Item = (&String, &Value)> {
    form.get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter(|(_, i)| i["kind"] == "logic@1")
        .filter_map(|(id, i)| Some((id, i.pointer("/params/fires")?)))
}

fn refusal(item: &str, input: &str, what: String) -> Box<Issue> {
    Box::new(refused(
        json!({"ok": false, "code": "logic_refused", "item": item,
        "refusals": [{"rule": "fires", "what": what, "field": "fires", "input": input}]}),
    ))
}

/// `piece`, the logic module's piece of `form`, with each fired input's number fields written
/// (`{world: {input: [field]}}`), or the refusal naming the item and the input.
pub fn expand(form: &Value, piece: &mut Value) -> Result<(), Box<Issue>> {
    let worlds = form.get("worlds").and_then(Value::as_object);
    for (item, fires) in items(form) {
        let mut out = Map::new();
        for (world, list) in fires.as_object().into_iter().flatten() {
            let declared = worlds
                .and_then(|w| w.get(world))
                .and_then(|w| w.get("inputs"));
            let mut inputs = Map::new();
            for input in list
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
            {
                let Some(i) = declared.and_then(|d| d.get(input)) else {
                    let what = format!(
                        "{item} fires {world}.{input}, which world {world} doesn't declare"
                    );
                    return Err(refusal(item, input, what));
                };
                if i.pointer("/on/logic").and_then(Value::as_str) != Some(item.as_str()) {
                    let what = format!(
                        "{world}.{input} isn't on {{logic: {item}}}, so {item} can't fire it"
                    );
                    return Err(refusal(item, input, what));
                }
                let kind = i.get("kind").and_then(Value::as_str).unwrap_or_default();
                inputs.insert(input.into(), json!(number_fields(kind)));
            }
            out.insert(world.clone(), Value::Object(inputs));
        }
        piece["items"][item.as_str()]["params"]["fires"] = Value::Object(out);
    }
    for (world, w) in worlds.into_iter().flatten() {
        for (input, item, kind) in starts(w) {
            let emits = form["items"][item].pointer("/params/emits");
            if emits.is_none_or(|e| e.get(kind).is_none()) {
                let what = format!(
                    "{world}.{input} waits for {item}.{kind}, a kind no logic item {item} emits"
                );
                return Err(refusal(item, &input, what));
            }
            piece["items"][item]["params"]["fires"][world.as_str()][input] = json!(kind);
        }
    }
    // Each world input on a logic item that item's `fires` lists.
    for (world, w) in worlds.into_iter().flatten() {
        for (input, i) in w
            .get("inputs")
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
        {
            let Some(item) = i.pointer("/on/logic").and_then(Value::as_str) else {
                continue;
            };
            let listed = form["items"][item].pointer(&format!("/params/fires/{world}"));
            let named = listed
                .and_then(Value::as_array)
                .is_some_and(|l| l.iter().any(|x| x == input));
            if !named {
                let what = format!(
                    "{world}.{input} takes what {item} fires, and {item}'s fires doesn't list it"
                );
                return Err(refusal(item, input, what));
            }
        }
    }
    Ok(())
}

/// `form`'s logic fires, baked from `piece` on `track` over the transport's span with `planted`'s
/// twins (#1834: `fire_one_step_late`), kept in the form as `logic_fires`: `[{item, step, t, world, input, data}]`, `t` in flicks.
pub fn inline(
    form: &mut Value,
    piece: Piece,
    track: &[Value],
    planted: deep_logic::Planted,
) -> Result<(), Box<Issue>> {
    let entries: Vec<Entry> = track
        .iter()
        .filter(|e| e.get("present").is_none())
        .filter_map(Entry::parse)
        .collect();
    let span = deep_canvas_media::doc::time(form, form.pointer("/transport/span"))
        .unwrap_or(0)
        .max(0);
    let steps = piece
        .items
        .iter()
        .map(|i| (span + i.step - 1) / i.step.max(1))
        .max()
        .unwrap_or(0);
    let piece = Rc::new(piece);
    let mut rec = Record::default();
    let mut world = World::new(
        piece.clone(),
        track_of(&entries),
        false,
        planted,
        &mut rec,
        None,
    )
    .map_err(refused)?;
    world.run(steps, &mut rec, &mut |_, _| {});
    let fires = deep_logic::piece::fires::of(&rec, &piece.items);
    if let Some(doc) = form.as_object_mut() {
        doc.insert("logic_fires".into(), Value::Array(fires));
    }
    Ok(())
}
