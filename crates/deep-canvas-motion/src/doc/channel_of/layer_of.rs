use super::*;
use deep_canvas::document::expands::{Lowered, Refusal, Request};
use serde_json::json;

struct Layer<'a> {
    id: &'a str,
    target: &'a str,
    order: &'a str,
    blend: &'a str,
    influence: Option<&'a Value>,
    mute: bool,
    solo: bool,
    mask: Option<Vec<&'a str>>,
    placements: &'a [Value],
}

pub(crate) fn is_layer(item: &Value) -> bool {
    item.get("kind").and_then(Value::as_str) == Some("anim.layer@1")
}

pub fn layers_expanded(doc: &Map<String, Value>) -> Result<Option<Map<String, Value>>, Refused> {
    let Some(Value::Object(items)) = doc.get("items") else {
        return Ok(None);
    };
    let mut layers = Vec::new();
    for (id, item) in items.iter().filter(|(_, item)| is_layer(item)) {
        let layer = layer_of(id, item.get("params"))?;
        if !items.contains_key(layer.target) {
            return refuse("ref_unresolved", format!("items/{id}/params/target"));
        }
        layers.push(layer);
    }
    if layers.is_empty() {
        return Ok(None);
    }
    let mut doc = doc.clone();
    let held = doc.entry("placements").or_insert_with(|| json!({}));
    let Some(held) = held.as_object_mut() else {
        return refuse("bad_doc", "placements");
    };
    for (id, p) in played(&layers, |_| true)? {
        held.entry(id).or_insert(p);
    }
    Ok(Some(doc))
}

pub(crate) fn expand_layer(req: &Request<'_>) -> Result<Lowered, Vec<Refusal>> {
    let layers: Vec<Layer<'_>> = (req.items.iter())
        .filter(|(_, item)| is_layer(item))
        .filter_map(|(id, item)| layer_of(id, item.get("params")).ok())
        .collect();
    let mut out = Lowered::default();
    let placements = played(&layers, |l| l.id == req.id).unwrap_or_default();
    if !placements.is_empty() {
        let placements = Value::Object(placements);
        out.sections.insert("placements".into(), placements);
    }
    Ok(out)
}

fn played(
    layers: &[Layer<'_>],
    wanted: impl Fn(&Layer<'_>) -> bool,
) -> Result<Map<String, Value>, Refused> {
    let solo: Vec<&str> = layers
        .iter()
        .filter(|l| l.solo && !l.mute)
        .map(|l| l.target)
        .collect();
    let mut out = Map::new();
    for layer in layers.iter().filter(|l| wanted(l)) {
        if layer.mute || (!layer.solo && solo.contains(&layer.target)) {
            continue;
        }
        for (i, p) in layer.placements.iter().enumerate() {
            let (id, p) = placed(layer, i, p)?;
            out.insert(id, p);
        }
    }
    Ok(out)
}

fn layer_of<'a>(id: &'a str, params: Option<&'a Value>) -> Result<Layer<'a>, Refused> {
    let path = format!("items/{id}/params");
    let Some(Value::Object(p)) = params else {
        return refuse("bad_doc", path);
    };
    let Some(target) = p.get("target").and_then(Value::as_str) else {
        return refuse("bad_doc", format!("{path}/target"));
    };
    let Some(order) = p.get("order").and_then(Value::as_str) else {
        return refuse("bad_doc", format!("{path}/order"));
    };
    let blend = match p.get("blend") {
        None => "replace",
        Some(Value::String(b)) if ["replace", "add", "multiply", "mix"].contains(&b.as_str()) => b,
        Some(_) => return refuse("bad_doc", format!("{path}/blend")),
    };
    let flag = |key: &str| match p.get(key) {
        None => Ok(false),
        Some(Value::Bool(b)) => Ok(*b),
        Some(_) => refuse("bad_doc", format!("{path}/{key}")),
    };
    let mask = match p.get("mask") {
        None => None,
        Some(Value::Array(list)) => Some(
            list.iter()
                .map(|m| m.as_str().filter(|m| m.starts_with("items/")))
                .collect::<Option<Vec<_>>>()
                .map_or_else(|| refuse("bad_path", format!("{path}/mask")), Ok)?,
        ),
        Some(_) => return refuse("bad_doc", format!("{path}/mask")),
    };
    let Some(Value::Array(placements)) = p.get("placements") else {
        return refuse("bad_doc", format!("{path}/placements"));
    };
    Ok(Layer {
        id,
        target,
        order,
        blend,
        influence: p.get("influence"),
        mute: flag("mute")?,
        solo: flag("solo")?,
        mask,
        placements,
    })
}

fn placed(layer: &Layer<'_>, i: usize, p: &Value) -> Result<(String, Value), Refused> {
    let path = format!("items/{}/params/placements/{i}", layer.id);
    let Value::Object(p) = p else {
        return refuse("bad_doc", path);
    };
    let mut p = p.clone();
    match p.get("blend").and_then(Value::as_str) {
        Some(b) if b != layer.blend => return refuse("bad_doc", format!("{path}/blend")),
        _ => p.insert("blend".into(), json!(layer.blend)),
    };
    let one = |v: Option<&Value>| v.is_none_or(|v| v.as_f64() == Some(1.0));
    match (layer.influence, p.get("influence")) {
        (l, _) if one(l) => {}
        (Some(l), None) => {
            p.insert("influence".into(), l.clone());
        }
        (Some(Value::Number(l)), Some(Value::Number(own))) => {
            let product = l.as_f64().unwrap_or(1.0) * own.as_f64().unwrap_or(1.0);
            p.insert("influence".into(), json!(product));
        }
        _ => return refuse("bad_doc", format!("items/{}/params/influence", layer.id)),
    }
    let mut own = json!({"order": layer.order});
    if let Some(mask) = &layer.mask {
        own["mask"] = json!(mask);
    }
    p.insert("layer".into(), own);
    let id = format!("{}.{i}", layer.id);
    Ok((id, Value::Object(p)))
}

pub(super) fn masked(
    id: &str,
    p: &Map<String, Value>,
    clips: &mut Vec<Clip>,
) -> Option<Map<String, Value>> {
    let mask = p.get("layer")?.get("mask")?.as_array()?;
    let mask: Vec<&str> = mask.iter().filter_map(Value::as_str).collect();
    let clip = p.get("clip")?.as_str()?;
    let clip = clips
        .iter()
        .find(|c| c.id == clip && !c.channels.is_empty())?;
    let kept = |item: &str, field: &[String]| {
        let full = format!("items/{item}/{}", field.join("/"));
        mask.iter()
            .any(|m| full == *m || full.starts_with(&format!("{m}/")))
    };
    let mut slots = Map::new();
    let mut channels = Vec::new();
    for (slot, bound) in entries_in(p.get("slots")) {
        let list = match bound {
            Value::Array(list) => list.iter().filter_map(Value::as_str).collect(),
            one => one.as_str().into_iter().collect::<Vec<_>>(),
        };
        for item in list {
            let name = format!("{slot}.{item}");
            for c in clip.channels.iter().filter(|c| &c.target.owner == slot) {
                if kept(item, &c.target.field) {
                    let mut c = c.clone();
                    c.target.owner.clone_from(&name);
                    channels.push(c);
                }
            }
            slots.insert(name, json!(item));
        }
    }
    let derived = Clip {
        id: format!("{id}.masked"),
        span: clip.span,
        channels,
        asset: clip.asset.clone(),
        sha: clip.sha.clone(),
    };
    let mut p = p.clone();
    p.insert("clip".into(), json!(derived.id));
    p.insert("slots".into(), Value::Object(slots));
    clips.push(derived);
    Some(p)
}
