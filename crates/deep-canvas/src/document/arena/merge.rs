use std::borrow::Cow;
use std::collections::BTreeMap;
use std::fmt;

use serde::de::{Deserialize, Deserializer, IgnoredAny, MapAccess, Visitor};
use serde_json::value::RawValue;
use serde_json::{json, Map, Value};

use super::{by_id, push_key, Arena, Key, Member, Members, Planted, RawDoc};
use crate::canon::{canonical_member, sha256_hex, CanonError};
use crate::document::chunks::in_chunks;
use crate::document::kind_text;
use crate::document::requires::{count_kind, printed_kinds, write_kinds};
use crate::document::shape::{DocShape, ItemShape};
use crate::kinds::{lookup, Lookup, Registry};
use crate::schedule::Pool;

pub fn merged_line(
    line: &str,
    registry: &Registry,
    pool: Option<&dyn Pool>,
    planted: Option<Planted>,
) -> Option<String> {
    let Three {
        base: Some(base),
        a: Some(a),
        b: Some(b),
    } = serde_json::from_str(line).ok()?
    else {
        return None;
    };
    let mut keys: BTreeMap<&str, [Option<&Member>; 3]> = BTreeMap::new();
    for (side, doc) in [&base, &a, &b].into_iter().enumerate() {
        for (key, member) in &doc.0 {
            let slot = keys.entry(key.as_ref()).or_default();
            if slot[side].is_some() {
                return None;
            }
            slot[side] = Some(member);
        }
    }
    let mut conflicts: Vec<(String, String)> = Vec::new();
    let mut envelope = Map::new();
    let mut items: Vec<(&str, &RawValue)> = Vec::new();
    for (key, sides) in &keys {
        if *key == "requires" {
            continue;
        }
        if !by_id(key) {
            let [x, y, z] = sides.map(|side| side.and_then(raw_of));
            match pick(x, y, z)? {
                Pick::Take(Some(raw)) => {
                    envelope.insert((*key).to_owned(), serde_json::from_str(raw.get()).ok()?);
                }
                Pick::Take(None) => {}
                Pick::Conflict => conflicts.push((String::new(), (*key).to_owned())),
            }
            continue;
        }
        let mut picked = Vec::new();
        for (id, [x, y, z]) in joined(sides.map(|side| side.and_then(members_of)))? {
            match pick(x, y, z)? {
                Pick::Take(Some(raw)) => picked.push((id, raw)),
                Pick::Take(None) => {}
                Pick::Conflict => conflicts.push(((*key).to_owned(), id.to_owned())),
            }
        }
        if *key == "items" {
            if picked.iter().any(|(id, _)| !id.is_ascii()) {
                return None;
            }
            items = picked;
            envelope.insert("items".to_owned(), Value::Null);
        } else {
            let mut map = Map::new();
            for (id, raw) in picked {
                map.insert(id.to_owned(), serde_json::from_str(raw.get()).ok()?);
            }
            envelope.insert((*key).to_owned(), Value::Object(map));
        }
    }
    if !conflicts.is_empty() {
        let conflicts: Vec<Value> = conflicts
            .iter()
            .map(|(map, id)| json!({"id": id, "map": map}))
            .collect();
        return serde_json::to_string(&json!({"outcome": "conflict", "conflicts": conflicts})).ok();
    }
    let mut kinds: Vec<String> = Vec::new();
    for doc in [&a, &b] {
        let Some(raw) = doc
            .0
            .iter()
            .rev()
            .find(|(k, _)| k == "requires")
            .and_then(|(_, m)| raw_of(m))
        else {
            continue;
        };
        let requires: Value = serde_json::from_str(raw.get()).ok()?;
        kinds.extend(
            requires
                .get("kinds")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .map(str::to_owned),
        );
    }
    kinds.sort();
    kinds.dedup();
    let requires = match keys.get("requires") {
        Some(sides) => {
            let [x, y, z] = sides.map(|side| side.and_then(raw_of));
            match pick(x, y, z)? {
                Pick::Take(Some(raw)) => Some(serde_json::from_str::<Value>(raw.get()).ok()?),
                _ => None,
            }
        }
        None => None,
    };
    let mut doc = Value::Object(envelope);
    if requires.is_some() || !kinds.is_empty() {
        let mut r = requires.unwrap_or_else(|| json!({}));
        if let Some(fields) = r.as_object_mut() {
            if !kinds.is_empty() {
                fields.insert("kinds".into(), json!(kinds));
            }
        }
        doc["requires"] = r;
    }
    let mut entries: Vec<Entry> = items
        .into_iter()
        .map(|(id, text)| Entry {
            id,
            text,
            kind: None,
            fields: None,
        })
        .collect();
    let mut parts = {
        let shape = DocShape::with_kinds(&doc, registry, Value::Null);
        in_chunks(pool, &mut entries, |chunk| {
            read_items(chunk, &shape, registry, planted)
        })
    };
    if parts.iter().any(|part| part.unread) {
        return None;
    }
    let mut minors: BTreeMap<String, u32> = BTreeMap::new();
    for part in &parts {
        for (kind, minor) in &part.minors {
            let slot = minors.entry(kind.clone()).or_default();
            *slot = (*slot).max(*minor);
        }
    }
    let derived = printed_kinds(minors);
    write_kinds(&mut doc, registry, derived.clone());
    let shape = DocShape::with_kinds(&doc, registry, json!(derived));
    let fields = doc.as_object()?;
    let mut sorted: Vec<(&String, &Value)> = fields.iter().collect();
    sorted.sort_unstable_by_key(|entry| entry.0);
    let mut bytes = Vec::with_capacity(parts.iter().map(|p| p.bytes.len()).sum::<usize>() + 4096);
    bytes.push(b'{');
    let mut first = true;
    for (key, value) in sorted {
        if key == "items" {
            if let Some(error) = parts.iter_mut().find_map(|part| part.error.take()) {
                return refusal(error);
            }
            if !first {
                bytes.push(b',');
            }
            first = false;
            bytes.extend_from_slice(b"\"items\":{");
            let mut written = false;
            for part in parts.iter().filter(|part| !part.bytes.is_empty()) {
                if written {
                    bytes.push(b',');
                }
                bytes.extend_from_slice(&part.bytes);
                written = true;
            }
            bytes.push(b'}');
        } else if let Err(error) =
            canonical_member(&[key.as_str()], value, &shape, &mut bytes, &mut first)
        {
            return refusal(error);
        }
    }
    bytes.push(b'}');
    let hash = sha256_hex(&bytes);
    let mut arena = Arena::with_capacity(entries.len());
    for entry in entries {
        arena.push(
            Cow::Borrowed(entry.id),
            entry.text,
            entry.kind.as_deref(),
            entry.fields,
            registry,
        );
    }
    let mut out = String::with_capacity(line.len() / 2);
    out.push_str("{\"outcome\":\"merged\",\"doc\":{");
    for (k, (key, value)) in fields.iter().enumerate() {
        if k > 0 {
            out.push(',');
        }
        push_key(&mut out, key);
        out.push(':');
        if key == "items" {
            arena.write_items(planted, &mut out);
        } else {
            out.push_str(&serde_json::to_string(value).ok()?);
        }
    }
    out.push_str("},\"hash\":\"");
    out.push_str(&hash);
    out.push_str("\"}");
    Some(out)
}

struct Entry<'r, 'a> {
    id: &'r str,
    text: &'a RawValue,
    kind: Option<String>,
    fields: Option<Members<'a>>,
}

#[derive(Default)]
struct Part {
    bytes: Vec<u8>,
    minors: BTreeMap<String, u32>,
    error: Option<CanonError>,
    unread: bool,
}

fn read_items(
    chunk: &mut [Entry<'_, '_>],
    shape: &DocShape<'_>,
    registry: &Registry,
    planted: Option<Planted>,
) -> Part {
    let mut part = Part::default();
    let mut first = true;
    for entry in chunk.iter_mut() {
        let Ok(mut value) = serde_json::from_str::<Value>(entry.text.get()) else {
            part.unread = true;
            return part;
        };
        entry.kind = kind_text(&value).map(str::to_owned);
        let unknown = entry
            .kind
            .as_deref()
            .is_some_and(|kind| !matches!(lookup(registry, kind), Lookup::Known { .. }));
        if unknown {
            entry.fields = Members::read(entry.text.get());
            if let (Some(fields), Some(_)) = (&entry.fields, planted) {
                let mut text = String::new();
                fields.write(planted, &mut text);
                let Ok(changed) = serde_json::from_str::<Value>(&text) else {
                    part.unread = true;
                    return part;
                };
                value = changed;
            }
        }
        count_kind(&value, registry, &mut part.minors);
        let item = ItemShape {
            doc: shape,
            item: &value,
        };
        if let Err(error) = canonical_member(
            &["items", entry.id],
            &value,
            &item,
            &mut part.bytes,
            &mut first,
        ) {
            part.error = Some(error);
            return part;
        }
    }
    part
}

fn refusal(error: CanonError) -> Option<String> {
    serde_json::to_string(
        &json!({"ok": false, "code": "out_of_range", "path": error.path, "what": error.what}),
    )
    .ok()
}

fn raw_of<'a>(member: &Member<'a>) -> Option<&'a RawValue> {
    match member {
        Member::Raw(raw) => Some(*raw),
        Member::ById(_) => None,
    }
}

fn members_of<'r, 'a>(member: &'r Member<'a>) -> Option<&'r Members<'a>> {
    match member {
        Member::ById(members) => Some(members),
        Member::Raw(_) => None,
    }
}

type Row<'r, 'a> = (&'r str, [Option<&'a RawValue>; 3]);

fn joined<'r, 'a>(maps: [Option<&'r Members<'a>>; 3]) -> Option<Vec<Row<'r, 'a>>> {
    let mut sides: [Vec<(&'r str, &'a RawValue)>; 3] = maps.map(|map| {
        map.map_or_else(Vec::new, |m| {
            m.0.iter().map(|(k, v)| (k.as_ref(), *v)).collect()
        })
    });
    for side in &mut sides {
        side.sort_unstable_by_key(|entry| entry.0);
        if side.windows(2).any(|w| w[0].0 == w[1].0) {
            return None;
        }
    }
    let mut out = Vec::with_capacity(sides.iter().map(Vec::len).max().unwrap_or(0));
    let mut at = [0usize; 3];
    while let Some(id) = (0..3)
        .filter_map(|s| sides[s].get(at[s]).map(|e| e.0))
        .min()
    {
        let mut row = [None; 3];
        for ((side, at), slot) in sides.iter().zip(at.iter_mut()).zip(row.iter_mut()) {
            if let Some(entry) = side.get(*at).filter(|entry| entry.0 == id) {
                *slot = Some(entry.1);
                *at += 1;
            }
        }
        out.push((id, row));
    }
    Some(out)
}

enum Pick<'v> {
    Take(Option<&'v RawValue>),
    Conflict,
}

fn same(x: Option<&RawValue>, y: Option<&RawValue>) -> Option<bool> {
    match (x, y) {
        (None, None) => Some(true),
        (Some(x), Some(y)) if x.get() == y.get() => Some(true),
        (Some(x), Some(y)) => Some(
            serde_json::from_str::<Value>(x.get()).ok()?
                == serde_json::from_str::<Value>(y.get()).ok()?,
        ),
        _ => Some(false),
    }
}

fn pick<'v>(
    base: Option<&'v RawValue>,
    a: Option<&'v RawValue>,
    b: Option<&'v RawValue>,
) -> Option<Pick<'v>> {
    Some(if same(a, b)? || same(b, base)? {
        Pick::Take(a)
    } else if same(a, base)? {
        Pick::Take(b)
    } else {
        Pick::Conflict
    })
}

struct Three<'a> {
    base: Option<RawDoc<'a>>,
    a: Option<RawDoc<'a>>,
    b: Option<RawDoc<'a>>,
}

struct ThreeVisitor;

impl<'de> Visitor<'de> for ThreeVisitor {
    type Value = Three<'de>;

    fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("a merge line")
    }

    fn visit_map<M: MapAccess<'de>>(self, mut map: M) -> Result<Three<'de>, M::Error> {
        let mut three = Three {
            base: None,
            a: None,
            b: None,
        };
        while let Some(Key(key)) = map.next_key()? {
            match key.as_ref() {
                "base" => three.base = Some(map.next_value()?),
                "a" => three.a = Some(map.next_value()?),
                "b" => three.b = Some(map.next_value()?),
                _ => {
                    map.next_value::<IgnoredAny>()?;
                }
            }
        }
        Ok(three)
    }
}

impl<'de> Deserialize<'de> for Three<'de> {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        deserializer.deserialize_map(ThreeVisitor)
    }
}
