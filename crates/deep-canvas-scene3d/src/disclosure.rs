use std::collections::BTreeMap;

use deep_canvas::certainty;
use serde_json::{json, Value};

pub const LINE: &str = "disclosure";
const LINE_SIZE: f64 = 18.0;
const BADGE_SIZE: f64 = 14.0;
const PAD: f64 = 12.0;
const CARD: [f64; 2] = [220.0, 64.0];

pub fn part(kind: &str) -> bool {
    kind == "mesh.asset@1"
        || (crate::scene::is_3d(kind)
            && kind != crate::road::KIND
            && !matches!(kind, "mark.text@1" | "mark.line@1" | "mark.point@1"))
}

pub fn paved<'d>(doc: &'d Value, id: &str, planted: Option<&str>) -> Vec<(String, &'d str)> {
    let item = doc.get("items").and_then(|i| i.get(id));
    let Some(item) = item.filter(|i| i.get("kind") == Some(&json!(crate::road::KIND))) else {
        return Vec::new();
    };
    let params = item.get("params").unwrap_or(&Value::Null);
    let own = certainty::mark(doc, id).map_or("documented", |m| m.kind);
    let known = crate::road::documented(&crate::road::items_of(doc), params, planted);
    (known.into_iter())
        .map(|(part, known)| (part, if known { own } else { "inferred" }))
        .collect()
}

fn paved_as<'d>(doc: &'d Value, id: &str) -> Option<&'d str> {
    let marks = paved(doc, id, None);
    let guessed = marks.iter().find(|(_, kind)| *kind == "inferred");
    guessed.or(marks.first()).map(|(_, kind)| *kind)
}

fn kinds(doc: &Value, cover: &BTreeMap<String, f64>) -> Vec<&'static str> {
    let min = certainty::disclosure(doc).min_cover;
    let own = certainty::shown(doc, cover);
    let seen = cover.iter().filter(|(_, share)| **share >= min);
    let paving: Vec<&str> = seen
        .flat_map(|(id, _)| paved(doc, id, None))
        .map(|(_, kind)| kind)
        .collect();
    let mut all = certainty::KINDS.to_vec();
    all.retain(|k| own.contains(k) || paving.contains(k));
    all
}

pub fn cover(size: [u32; 2], ids: &[u8], picks: &BTreeMap<u32, String>) -> BTreeMap<String, f64> {
    let mut counts: BTreeMap<u32, u64> = BTreeMap::new();
    for px in ids.as_chunks::<4>().0 {
        let pick = u32::from_le_bytes([px[0], px[1], px[2], px[3]]);
        if pick != 0 {
            *counts.entry(pick).or_default() += 1;
        }
    }
    let frame = f64::from(size[0]) * f64::from(size[1]);
    let mut out: BTreeMap<String, f64> = BTreeMap::new();
    for (pick, n) in counts {
        if let Some(id) = picks.get(&pick) {
            let item = id.split('#').next().unwrap_or(id);
            *out.entry(item.to_string()).or_default() += n as f64 / frame.max(1.0);
        }
    }
    out
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Shown {
    pub line: Option<String>,
    pub badges: Vec<(String, String)>,
}

fn entry<'d>(doc: &'d Value, id: &str) -> Option<&'d Value> {
    ["items", "assemblies"]
        .iter()
        .find_map(|s| doc.get(s)?.get(id))
}

fn under(doc: &Value, id: &str, ancestor: &str) -> bool {
    let mut at = id;
    for _ in 0..64 {
        if at == ancestor {
            return true;
        }
        match entry(doc, at)
            .and_then(|e| e.get("parent"))
            .and_then(Value::as_str)
        {
            Some(p) => at = p,
            None => return false,
        }
    }
    false
}

pub fn shown(doc: &Value, cover: &BTreeMap<String, f64>) -> Shown {
    if !certainty::real(doc) {
        return Shown::default();
    }
    let d = certainty::disclosure(doc);
    let kinds = kinds(doc, cover);
    let line = (d.line() && !kinds.is_empty()).then(|| certainty::line_text(&kinds));
    let mut badges = Vec::new();
    let cards = doc.get("items").and_then(Value::as_object);
    for (id, card) in cards.into_iter().flatten().filter(|_| d.badges()) {
        if card.get("kind").and_then(Value::as_str) != Some(crate::scene::OVERLAY) {
            continue;
        }
        let Some(anchor) = card.pointer("/params/anchor/item").and_then(Value::as_str) else {
            continue;
        };
        let on = cover
            .iter()
            .any(|(part, share)| *share > 0.0 && under(doc, part, anchor));
        let kind = paved_as(doc, anchor).or(certainty::mark(doc, anchor).map(|m| m.kind));
        if let Some(kind) = kind.filter(|k| on && certainty::BADGED.contains(k)) {
            badges.push((id.clone(), certainty::label(kind).to_string()));
        }
    }
    Shown { line, badges }
}

fn anchor(doc: &Value) -> Value {
    match certainty::disclosure(doc).anchor {
        None => json!("s"),
        Some(Value::String(s)) if s == "bottom" => json!("s"),
        Some(a) => a.clone(),
    }
}

pub fn badge_id(card: &str) -> String {
    format!("{card}-badge")
}

pub fn disclosed(doc: &Value, shown: &Shown) -> Value {
    let mut out = doc.clone();
    let layer_of = |id: &str| doc.pointer(&format!("/items/{id}/layer")).cloned();
    let camera = doc
        .get("camera")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let mut added: Vec<(String, Value)> = Vec::new();
    if let Some(text) = &shown.line {
        let mut line = json!({"id": LINE, "name": "Disclosure", "kind": "overlay.text@1", "order": format!("~{LINE}"),
            "params": {"anchor": anchor(doc), "role": "caption", "size": LINE_SIZE, "template": text}});
        if let Some(layer) = layer_of(camera) {
            line["layer"] = layer;
        }
        added.push((LINE.to_string(), line));
    }
    for (card, text) in &shown.badges {
        let frame = doc
            .pointer(&format!("/items/{card}/params/frame"))
            .and_then(Value::as_str)
            .unwrap_or_default();
        let at = |k: usize, d: f64| {
            doc.pointer(&format!("/items/{frame}/params/box/{k}"))
                .and_then(Value::as_f64)
                .unwrap_or(d)
        };
        let (w, h) = (at(2, CARD[0]), at(3, CARD[1]));
        let id = badge_id(card);
        let high = (BADGE_SIZE * 1.4).round();
        let mut badge = json!({"id": id, "name": id, "kind": "text@1", "parent": frame, "order": format!("~{id}"),
            "params": {"text": text, "font": "body", "size": BADGE_SIZE, "box": {"w": w - 2.0 * PAD, "h": high},
                       "align": "end", "paint": {"fill": {"role": "accent"}}},
            "at": {"pos": [PAD, h - PAD / 2.0 - high, 0]}});
        if let Some(layer) = layer_of(frame) {
            badge["layer"] = layer;
        }
        added.push((id, badge));
    }
    if let Some(items) = out.get_mut("items").and_then(Value::as_object_mut) {
        items.extend(added);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_pick_counts_toward_its_item_and_an_instance_toward_the_item_it_repeats() {
        let ids: Vec<u8> = [1u32, 1, 2, 0, 3, 3, 3, 0]
            .iter()
            .flat_map(|p| p.to_le_bytes())
            .collect();
        let picks = BTreeMap::from([
            (1, "vault".to_string()),
            (2, "wall".to_string()),
            (3, "tile#2".to_string()),
        ]);
        let cover = cover([4, 2], &ids, &picks);
        assert_eq!(cover["vault"], 0.25);
        assert_eq!(cover["wall"], 0.125);
        assert_eq!(cover["tile"], 0.375);
    }
}
