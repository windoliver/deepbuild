use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas::schedule::core_ops::{Edit, Fields, Transform};
use deep_canvas::schedule::{OpError, Val, View};
use deep_canvas_geo::map::is_map;
use serde_json::{Map, Value};

use crate::modules::item_as_written;

pub(crate) fn placed_items(v: &mut View<'_>) -> Result<Map<String, Value>, OpError> {
    let worlds: BTreeMap<&str, Val> = v.every("core.world")?.into_iter().collect();
    let doc = v.document()?;
    let mut items = Map::new();
    for (id, fields) in v.every("core.fields")? {
        let Some(fields) = fields.as_typed::<Fields>() else {
            continue;
        };
        let world = worlds.get(id).and_then(|w| w.as_typed::<Transform>());
        let fields = as_drawn(v, doc, id, fields);
        let item = item_as_written(&fields, world.as_deref(), &doc["items"][id]);
        items.insert(id.to_string(), item);
    }
    Ok(items)
}

fn as_drawn(v: &View<'_>, doc: &Value, id: &str, fields: Arc<Fields>) -> Arc<Fields> {
    let written_kind = (doc.get("items").and_then(|i| i.get(id)))
        .filter(|item| !is_map(item))
        .and_then(kind_of);
    let lowered_from_a_module_kind = kind_of(&fields.lowered).as_deref() == Some("group@1")
        && written_kind.is_some_and(|k| v.is_module_kind(&k));
    let writes_params = |e: &&Edit| e.path.first().is_some_and(|p| p == "params");
    if !lowered_from_a_module_kind || !fields.edits.iter().any(|e| writes_params(&e)) {
        return fields;
    }
    Arc::new(Fields {
        lowered: fields.lowered.clone(),
        edits: fields
            .edits
            .iter()
            .filter(|e| !writes_params(e))
            .cloned()
            .collect(),
    })
}

pub(crate) fn drawn_fields<'a>(
    v: &mut View<'a>,
    doc: &Value,
) -> Result<Vec<(&'a str, Arc<Fields>)>, OpError> {
    let every = v.every("core.fields")?;
    Ok(every
        .into_iter()
        .filter_map(|(id, f)| {
            f.as_typed::<Fields>()
                .map(|f| (id, as_drawn(v, doc, id, f)))
        })
        .collect())
}

fn kind_of(item: &Value) -> Option<String> {
    item.get("kind").and_then(Value::as_str).map(str::to_owned)
}
