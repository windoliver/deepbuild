//! What a frame holds, read as the app's `eval` reads it (#497's `arrays`, #1918's `paths`), so
//! the web player's `probe()` reads the same values the app does (#172).

use deep_canvas::canon::{canonical_value, NoShape, Shape};
use deep_canvas::document::DocShape;
use deep_canvas::schedule::core_ops::{Fields, Transform};
use deep_canvas::schedule::{Key, Scheduler, Session};
use serde_json::{json, Map, Value};

use crate::drawing::program_of;

/// `items/<id>/<field…>` split at the item.
pub fn item_path(path: &str) -> Option<(&str, &str)> {
    path.strip_prefix("items/")?.split_once('/')
}

/// The JSON at a `/`-separated field path.
pub fn at_field<'v>(value: &'v Value, field: &str) -> Option<&'v Value> {
    field.split('/').try_fold(value, |v, part| match v {
        Value::Array(list) => list.get(part.parse::<usize>().ok()?),
        Value::Object(map) => map.get(part),
        _ => None,
    })
}

/// Item `id`'s evaluated `field` in `s`: its transform's `at/…`, or one of its fields, with the
/// keys of what made it (`deep_query`'s read, and #1918's `eval` `paths`).
pub fn item_value(
    sched: &Scheduler<'_>,
    s: &Session,
    id: &str,
    field: &str,
) -> Option<(Value, Vec<Key>)> {
    // #142: the whole `at` reads the evaluated transform too, as each of its fields does.
    let (array, rest) = match field.strip_prefix("at/") {
        Some(rest) => ("core.transform", rest),
        None if field == "at" => ("core.transform", ""),
        None => ("core.fields", field),
    };
    let (val, keys) = s.read(sched, array, Some(id))?;
    let value = match array {
        "core.transform" => {
            let t = val.as_typed::<Transform>()?;
            let mut at = json!({"pos": t.pos, "rot": t.rot, "scale": t.scale});
            if rest.is_empty() {
                if let Some(p) = t.pivot {
                    at["pivot"] = json!(p);
                }
                return Some((at, keys));
            }
            at_field(&at, rest)?.clone()
        }
        _ => {
            let fields = val.as_typed::<Fields>()?;
            let head = rest.split('/').next()?;
            let json = match written_module_item(s, id, &fields) {
                Some(written) => Fields {
                    lowered: written,
                    edits: fields.edits.clone(),
                }
                .to_json_of(head),
                None => fields.to_json_of(head),
            };
            at_field(&json, rest)?.clone()
        }
    };
    Some((value, keys))
}

pub fn default_value(sched: &Scheduler<'_>, s: &Session, id: &str, field: &str) -> Option<Value> {
    let drawn = s.document()?;
    let item = drawn.get("items")?.get(id)?;
    let steps: Vec<&str> = field.split('/').collect();
    let whole = match steps[..] {
        ["params" | "at", _, ..] => 2,
        _ => 1,
    };
    let (left_out, part) = steps.split_at(whole);
    if at_field(item, &left_out.join("/")).is_some() {
        return None;
    }
    let shape = DocShape::new(drawn, sched.sealed.kinds_ref());
    let named = [&["items", id][..], left_out].concat();
    let default = canonical_value(shape.default_at(&named)?, &NoShape).ok()?;
    let value = match part {
        [] => &default,
        part => at_field(&default, &part.join("/"))?,
    };
    (!value.is_null()).then(|| value.clone())
}

fn written_module_item(s: &Session, id: &str, fields: &Fields) -> Option<std::sync::Arc<Value>> {
    let kind = |item: &Value| item.get("kind").and_then(Value::as_str).map(str::to_owned);
    let written = s.document()?.get("items")?.get(id)?;
    let lowered_to_a_group = kind(&fields.lowered).as_deref() == Some("group@1");
    let written_kind = kind(written)?;
    (lowered_to_a_group && written_kind != "group@1").then(|| std::sync::Arc::new(written.clone()))
}

/// #1918, #5604: each path's value in `s` (`eval`'s `paths`) as `deep_query` reads it, else null.
pub fn values(
    sched: &Scheduler<'_>,
    s: &Session,
    paths: &[String],
    planted: Option<&str>,
) -> Value {
    #[cfg(not(feature = "physics"))]
    let _ = planted;
    let frame = std::cell::OnceCell::new();
    let shown = || {
        frame
            .get_or_init(|| driven_values(sched, s, s.document()?))
            .as_ref()
    };
    let read = |p: &String| {
        #[cfg(feature = "physics")]
        if planted == Some("replay_reads_world_at_parent_time") {
            if let Some(v) = s.document().and_then(|d| world_at_parent_time(d, p, s.t())) {
                return Some(v);
            }
        }
        if let Some(name) = p.strip_prefix("data/") {
            let entry = shown()?.get("data")?.get(name)?;
            return Some(entry.get("value").unwrap_or(entry).clone());
        }
        if let Some(id) = p
            .strip_prefix("assemblies/")
            .and_then(|r| r.strip_suffix("/value"))
        {
            return assembly_value(sched, s, id);
        }
        if let Some(map) = deep_canvas::template::ratio_of(p) {
            return map_ratio(shown().or_else(|| s.document())?, map).map(|n| json!(n));
        }
        if let Some(id) = p
            .strip_prefix("time_remaps/")
            .and_then(|r| r.strip_suffix("/child"))
        {
            return remap_children(sched, s, s.t()).remove(id);
        }
        let (id, field) = item_path(p)?;
        // #1921: a field the core's lowered form doesn't hold, such as a 3D kind's params, reads
        // as the frame's document holds it, an instancer's columns a world writes included.
        let drawn = || at_field(s.document()?.get("items")?.get(id)?, field).cloned();
        // #222: a path channel's target `path` reads as what the item draws, its `d`.
        let outline = || {
            let (v, _) = item_value(sched, s, id, "params")?;
            v.get("d").or_else(|| v.pointer("/outline/d")).cloned()
        };
        // #2248: a readout's text as the frame shows it: its template, each slot filled from the
        // frame's document, the value a world's output writes there included.
        let readout = || {
            let doc = s.document()?;
            let template = doc.get("items")?.get(id)?.pointer("/params/template")?;
            let doc = shown().unwrap_or(doc);
            readout_text(doc, id, template.as_str()?).map(Value::String)
        };
        #[cfg(feature = "vector")]
        let formula_parts = || {
            let fields = crate::drawing::fields_of(sched, s, id)?;
            let (boxes, _) = s.read(sched, "vector.glyphs", Some(id))?;
            let (at, _) = item_value(sched, s, id, "at/pos")?;
            let at = [at.get(0)?.as_f64()?, at.get(1)?.as_f64()?];
            let formula = fields.pointer("/params/formula")?;
            deep_canvas_vector::formula::parts_at(formula, &boxes.as_typed::<Vec<[f64; 4]>>()?, at)
        };
        #[cfg(not(feature = "vector"))]
        let formula_parts = || None;
        item_value(sched, s, id, field)
            .map(|(v, _)| v)
            .or_else(|| (field == "parts").then(formula_parts).flatten())
            .or_else(drawn)
            .or_else(|| (field == "path").then(outline).flatten())
            .or_else(|| (field == "params/text").then(readout).flatten())
            .or_else(|| default_value(sched, s, id, field))
    };
    Value::Object(
        paths
            .iter()
            .map(|p| (p.clone(), read(p).unwrap_or(Value::Null)))
            .collect(),
    )
}

pub fn map_ratio(doc: &Value, map: &str) -> Option<f64> {
    let items = doc.get("items")?.as_object()?;
    let ratio = deep_canvas_marks::data::geo::map_ratio(map, items)?;
    let plant = |p: String| p == "ratio_from_px";
    if cfg!(debug_assertions) && std::env::var("DEEP_1372_PLANT").is_ok_and(plant) {
        return Some(ratio * 96.0 / (25.4 * deep_canvas::page::scale_at(items, map)?));
    }
    Some(ratio)
}

pub fn readout_text(doc: &Value, id: &str, template: &str) -> Option<String> {
    use deep_canvas_marks::scene;
    let item = doc.get("items")?.get(id)?;
    if !scene::reads_anchor(item) {
        return deep_canvas::template::expand_in(doc, id, template).ok();
    }
    let locale = doc.get("locale").and_then(Value::as_str).unwrap_or("en");
    let shown = scene::bound_text(
        doc.as_object()?,
        id,
        item,
        &scene::Record::default(),
        locale,
    );
    Some(shown.ok()??.text)
}

#[cfg(feature = "physics")]
fn world_at_parent_time(doc: &Value, path: &str, t: i64) -> Option<Value> {
    let channels = doc.get("channels")?.as_object()?;
    let written =
        |(name, c): &(&String, &Value)| name.starts_with("physics-") && c["target"] == path;
    let (_, channel) = channels.iter().find(written)?;
    let rate = doc.pointer("/transport/frame_rate")?;
    let frame = deep_canvas::grammar::FLICKS_PER_SECOND * rate[1].as_i64()? / rate[0].as_i64()?;
    let keyed = |k: i64| channel["keys"].get(format!("f{k}"))?.get("value").cloned();
    keyed(t / frame.max(1))
}

/// #5604: assembly `id`'s value as the frame moves it, held to its range; None for no assembly.
fn assembly_value(sched: &Scheduler<'_>, s: &Session, id: &str) -> Option<Value> {
    use deep_canvas_motion::eval::Validity;
    let program = program_of(sched, s)?;
    let a = program.assemblies.iter().find(|a| a.id == id)?;
    let mut state = program.state();
    program.evaluate(s.t(), Validity::Full, &mut state);
    Some(json!(a.held(state.slots[a.slot])))
}

pub fn remap_children(sched: &Scheduler<'_>, s: &Session, t: i64) -> Map<String, Value> {
    let Some(program) = program_of(sched, s) else {
        return Map::new();
    };
    let motion = &program.motion;
    let start = motion.transport.start;
    let child =
        |r: &deep_canvas_motion::remap::Remap| (r.id.clone(), json!(start + r.child(t - start)));
    motion.remaps.iter().map(child).collect()
}

fn driven_values(sched: &Scheduler<'_>, s: &Session, doc: &Value) -> Option<Value> {
    use deep_canvas_motion::eval::{shown_doc, Validity};
    let program = program_of(sched, s)?;
    let mut state = program.state();
    program.evaluate(s.t(), Validity::Full, &mut state);
    Some(shown_doc(doc.as_object()?, &program, &state))
}

/// Array `name` as the frame at `t` read it (`eval`'s `arrays`): a count-1 i64 or f64 array, a
/// logic item's array `<logic ID>.<name>` of count 1 as the logic module's last step at or before
/// the frame left it, or the document's baked array (a spectrum's bands) at `t`; null otherwise.
pub fn array(sched: &Scheduler<'_>, s: &Session, name: &str, t: i64) -> Value {
    let v = s.array(sched, name);
    let n = v
        .as_ref()
        .and_then(|v| v.as_typed::<i64>())
        .map(|n| json!(*n));
    let x = v
        .as_ref()
        .and_then(|v| v.as_typed::<f64>())
        .map(|x| json!(*x));
    #[cfg(feature = "logic")]
    let logic = || {
        let state = s.array(sched, deep_logic::module::STATE)?;
        let state = state.as_typed::<deep_logic::module::State>()?;
        match state.arrays.get(name)?.as_slice() {
            [one] => Some(one.clone()),
            _ => None,
        }
    };
    #[cfg(not(feature = "logic"))]
    let logic = || None;
    let bands = || {
        s.document()
            .and_then(|d| d.get("arrays")?.get(name))
            .and_then(|a| deep_canvas::columns::map(a, a, t, None, false))
            .map(|m| json!(m.values))
    };
    n.or(x).or_else(logic).or_else(bands).unwrap_or(Value::Null)
}
