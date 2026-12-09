use super::*;
use serde_json::json;

pub(in crate::doc) const KIND: &str = "anim.layer@1";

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

pub(in crate::doc) fn layers_of(
    doc: &Map<String, Value>,
    clips: &mut Vec<Clip>,
    ctx: &Ctx,
) -> Result<Vec<Raw>, Refused> {
    let Some(Value::Object(items)) = doc.get("items") else {
        return Ok(Vec::new());
    };
    let mut layers = Vec::new();
    for (id, item) in items {
        if item.get("kind").and_then(Value::as_str) == Some(KIND) {
            layers.push(layer_of(id, item.get("params"), items)?);
        }
    }
    let solo: Vec<&str> = layers
        .iter()
        .filter(|l| l.solo && !l.mute)
        .map(|l| l.target)
        .collect();
    let mut raw = Vec::new();
    for layer in &layers {
        if !layer.solo && solo.contains(&layer.target) {
            continue;
        }
        for (i, p) in layer.placements.iter().enumerate() {
            let mut r = placed(layer, i, p, clips, ctx)?;
            if layer.mute {
                r.placement.blending.influence = Influence::Value(1e-9);
            }
            raw.push(r);
        }
    }
    Ok(raw)
}

fn layer_of<'a>(
    id: &'a str,
    params: Option<&'a Value>,
    items: &Map<String, Value>,
) -> Result<Layer<'a>, Refused> {
    let path = format!("items/{id}/params");
    let Some(Value::Object(p)) = params else {
        return refuse("bad_doc", path);
    };
    let target = match p.get("target").and_then(Value::as_str) {
        Some(t) if items.contains_key(t) => t,
        Some(_) => return refuse("ref_unresolved", format!("{path}/target")),
        None => return refuse("bad_doc", format!("{path}/target")),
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

fn placed(
    layer: &Layer<'_>,
    i: usize,
    p: &Value,
    clips: &mut Vec<Clip>,
    ctx: &Ctx,
) -> Result<Raw, Refused> {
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
    let id = format!("{}.{i}", layer.id);
    if let Some(mask) = &layer.mask {
        masked(&id, mask, &mut p, clips);
    }
    let mut raw = placement_of(&id, &p, clips, ctx, None)?;
    raw.placement.rank.0 = layer.order.to_string();
    Ok(raw)
}

fn masked(id: &str, mask: &[&str], p: &mut Map<String, Value>, clips: &mut Vec<Clip>) {
    let Some(clip) = p
        .get("clip")
        .and_then(Value::as_str)
        .and_then(|c| clips.iter().find(|k| k.id == c))
    else {
        return;
    };
    let kept = |item: &str, field: &[String]| {
        let full = format!("items/{item}/{}", field.join("/"));
        mask.iter()
            .any(|m| full == *m || full.starts_with(&format!("{m}/")))
    };
    let mut slots = Map::new();
    let mut channels = Vec::new();
    for (slot, bound) in p
        .get("slots")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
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
    };
    p.insert("clip".into(), json!(derived.id));
    p.insert("slots".into(), Value::Object(slots));
    clips.push(derived);
}
