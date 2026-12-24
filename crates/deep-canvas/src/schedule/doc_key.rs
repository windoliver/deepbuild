use serde_json::Value;

use super::{canonical, HashVersion, Hasher, Item, Key, KeyTree, Scheduler};
use crate::document::keeps_written_order;

pub(super) fn doc_key(v: HashVersion, doc: &mut Value, items: &[Item]) -> (Key, KeyTree, Key) {
    if v == HashVersion::V2 {
        return tree_parts(doc, items);
    }
    let id = doc.as_object_mut().and_then(|map| {
        let at = map.keys().position(|k| k == "id")?;
        Some((at, map.shift_remove("id")?))
    });
    let key = Hasher::of(v, "document").bytes(&canonical(doc)).finish();
    if let (Some((at, id)), Some(map)) = (id, doc.as_object_mut()) {
        map.shift_insert(at, "id".into(), id);
    }
    (Key::default(), KeyTree::default(), key)
}

pub(super) fn tree_parts(doc: &Value, items: &[Item]) -> (Key, KeyTree, Key) {
    let envelope = envelope_key(doc);
    let tree = KeyTree::new(items.iter().map(item_leaf).collect());
    let key = tree_doc_key(&envelope, &tree);
    (envelope, tree, key)
}

fn envelope_key(doc: &Value) -> Key {
    let mut h = Hasher::of(HashVersion::V2, "envelope");
    if let Some(map) = doc.as_object() {
        let mut members: Vec<(&String, &Value)> = map
            .iter()
            .filter(|(k, _)| *k != "id" && *k != "items")
            .collect();
        members.sort_by(|a, b| a.0.cmp(b.0));
        for (k, value) in members {
            h.text(k).bytes(&canonical(value));
        }
    }
    h.finish()
}

pub(super) fn item_key(s: &Scheduler<'_>, item: &Value) -> Key {
    let bytes = match keeps_written_order(s.sealed.kinds_ref(), item) {
        true => item.to_string().into_bytes(),
        false => canonical(item),
    };
    Hasher::of(s.options.hash, "self").bytes(&bytes).finish()
}

pub(super) fn item_leaf(item: &Item) -> Key {
    Hasher::of(HashVersion::V2, "item")
        .text(&item.id)
        .key(&item.key)
        .finish()
}

pub(super) fn tree_doc_key(envelope: &Key, items: &KeyTree) -> Key {
    Hasher::of(HashVersion::V2, "document")
        .key(envelope)
        .text("items")
        .int(items.len() as i64)
        .key(&items.root())
        .finish()
}
