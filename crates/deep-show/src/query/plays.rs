use deep_canvas::schedule::{Hasher, Key};
use deep_canvas_media::doc as media_doc;
use serde_json::{json, Value};

use crate::hub::Hub;

fn is_sha256(text: &str) -> bool {
    text.len() == 64 && text.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

fn attached_to<'d>(doc: &'d Value, asset: Option<&'d str>) -> impl Iterator<Item = &'d str> {
    doc.get("assets")
        .and_then(Value::as_object)
        .into_iter()
        .flat_map(|assets| assets.values())
        .filter(move |a| asset.is_none() || a.get("sha256").and_then(Value::as_str) == asset)
        .filter_map(|a| a.get("attached")?.as_array())
        .flatten()
        .filter_map(Value::as_str)
}

fn plays(doc: &Value, asset: &str, placed: &Value) -> Option<Value> {
    if !is_sha256(asset) {
        return None;
    }
    let mut attached: Vec<&str> = Vec::new();
    for record in attached_to(doc, Some(asset)) {
        if !attached.contains(&record) {
            attached.push(record);
        }
    }
    Some(json!({
        "asset": asset,
        "start": media_doc::time(doc, placed.get("start"))?,
        "in": media_doc::time(doc, placed.get("in"))?,
        "rate": media_doc::rate(placed.get("rate")),
        "attached": attached,
    }))
}

impl Hub<'_> {
    pub(super) fn media_read(&mut self, doc: &Value, path: &str) -> Option<(Value, Key)> {
        let value = match path.split('/').collect::<Vec<_>>()[..] {
            ["strips", id, "plays"] => {
                let strip = doc.get("strips")?.get(id)?;
                plays(doc, media_doc::strip_asset(strip)?, strip)?
            }
            ["items", id, "plays"] => {
                let params = doc.get("items")?.get(id)?.get("params")?;
                plays(doc, params.get("asset")?.as_str()?, params.get("frames")?)?
            }
            ["script", "lines", id, "words"] => {
                let script = self.script_of(doc)?;
                let prefix = format!("{id}.word:");
                let words: Vec<Value> = script
                    .spoken
                    .iter()
                    .filter(|(name, _)| name.starts_with(&prefix))
                    .map(|(name, (start, end))| json!({"word": name, "start": start, "end": end}))
                    .collect();
                if words.is_empty() {
                    return None;
                }
                Value::Array(words)
            }
            ["records", sha] => {
                if !attached_to(doc, None).any(|record| record == sha) {
                    return None;
                }
                let record: Value = serde_json::from_slice(&self.stored(sha).ok()?).ok()?;
                if !record.is_object() {
                    return None;
                }
                record
            }
            _ => return None,
        };
        let key = Hasher::of(self.sched.hash(), "deep_query.media")
            .text(path)
            .text(&value.to_string())
            .finish();
        Some((value, key))
    }
}
