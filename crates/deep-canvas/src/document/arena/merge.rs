use std::borrow::Cow;
use std::collections::BTreeMap;
use std::fmt;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::de::{Deserialize, Deserializer, IgnoredAny, MapAccess, Visitor};
use serde_json::value::RawValue;
use serde_json::{json, Map, Value};

use super::{by_id, push_key, Arena, Key, Member, Members, Planted, RawDoc};
use crate::canon::{canonical_member, sha256_hex, CanonError};
use crate::cost::Sizes;
use crate::document::check::{check_by, CheckResult};
use crate::document::chunks::in_chunks;
use crate::document::kind_text;
use crate::document::merge::fresh_errors;
use crate::document::packs::Packs;
use crate::document::requires::{count_kind, printed_kinds, write_kinds};
use crate::document::shape::{DocShape, ItemShape};
use crate::document::Issue;
use crate::kinds::{lookup, Lookup, Registry};
use crate::registry::core;
use crate::schedule::Pool;

pub fn merged_line(
    line: &str,
    registry: &Registry,
    pool: Option<Arc<dyn Pool>>,
    planted: Option<Planted>,
    clock: &dyn Fn() -> Duration,
) -> Option<String> {
    let started = clock();
    let mut packs = Packs::default();
    packs.pool = pool;
    let pool = packs.pool.as_deref();
    let Three {
        base: Some(base),
        a: Some(a),
        b: Some(b),
        writers,
        timed,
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
    let outside = match &writers {
        None => Vec::new(),
        Some(w) => outside_layers(&keys, w.as_ref()?, pool)?,
    };
    if !outside.is_empty() {
        let issues: Vec<Value> = outside.iter().map(|i| i.to_json()).collect();
        let mut answer = json!({"outcome": "invalid", "issues": issues});
        if timed {
            answer["timing"] = timing(clock().saturating_sub(started), Duration::ZERO);
        }
        return serde_json::to_string(&answer).ok();
    }
    let mut envelope = Map::new();
    let mut items: Vec<(&str, &RawValue)> = Vec::new();
    for (key, sides) in &keys {
        if *key == "requires" {
            continue;
        }
        if !by_id(key) {
            let [x, y, z] = sides.map(|side| side.and_then(raw_of));
            if let Some(raw) = pick(x, y, z)? {
                envelope.insert((*key).to_owned(), serde_json::from_str(raw.get()).ok()?);
            }
            continue;
        }
        let mut picked = Vec::new();
        for (id, [x, y, z]) in joined(sides.map(|side| side.and_then(members_of)))? {
            if let Some(raw) = pick(x, y, z)? {
                picked.push((id, raw));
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
    let [rb, ra, rbb] = [&base, &a, &b].map(|doc| requires_of(doc));
    let mut kinds: Vec<String> = [&ra, &rbb]
        .into_iter()
        .filter_map(|r| r.as_ref()?.as_ref()?.get("kinds")?.as_array())
        .flatten()
        .filter_map(Value::as_str)
        .map(str::to_owned)
        .collect();
    kinds.sort();
    kinds.dedup();
    let [rb, ra, rbb] = [rb?, ra?, rbb?].map(|r| {
        r.map(|mut r| {
            if let Some(fields) = r.as_object_mut() {
                fields.remove("kinds");
            }
            r
        })
    });
    let empty = json!({});
    let opened = rb
        .as_ref()
        .or((ra.is_some() && rbb.is_some()).then_some(&empty));
    let requires = picked_value(opened, ra.as_ref(), rbb.as_ref())?.cloned();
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
            value: None,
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
    if let Some(slot) = doc.get_mut("items") {
        *slot = Value::Object(
            entries
                .iter_mut()
                .filter_map(|entry| Some((entry.id.to_owned(), entry.value.take()?)))
                .collect(),
        );
    }
    let checked = |doc: &Value| check_by(doc, &core(), registry, None, &Sizes::new(), &packs);
    let checking = clock();
    let merged: CheckResult = checked(&doc);
    if !merged.ok {
        let sides = [&a, &b].map(|_| Mutex::new(None));
        let side_errors = |k: usize, _: usize| {
            let issues = side_value([&a, &b][k], pool).map(|side| checked(&side).issues);
            *sides[k].lock().unwrap_or_else(|e| e.into_inner()) = Some(issues);
        };
        match pool {
            Some(pool) => pool.run(2, 2, &side_errors),
            None => (0..2).for_each(|k| side_errors(k, 0)),
        }
        let [a, b] = sides.map(|side| side.into_inner().ok().flatten().flatten());
        let fresh = fresh_errors(merged.issues, [a?, b?]);
        if !fresh.is_empty() {
            let issues: Vec<Value> = fresh.iter().map(|i| i.to_json()).collect();
            let mut answer = json!({"outcome": "invalid", "issues": issues});
            if timed {
                let now = clock();
                answer["timing"] =
                    timing(now.saturating_sub(started), now.saturating_sub(checking));
            }
            return serde_json::to_string(&answer).ok();
        }
    }
    let checking = clock().saturating_sub(checking);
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
    out.push('"');
    if timed {
        out.push_str(",\"timing\":");
        out.push_str(&timing(clock().saturating_sub(started), checking).to_string());
    }
    out.push('}');
    Some(out)
}

pub fn timing(total: Duration, checking: Duration) -> Value {
    let ms = |d: Duration| d.as_secs_f64() * 1000.0;
    json!({"merge_ms": ms(total.saturating_sub(checking)), "check_ms": ms(checking)})
}

struct Entry<'r, 'a> {
    id: &'r str,
    text: &'a RawValue,
    kind: Option<String>,
    fields: Option<Members<'a>>,
    value: Option<Value>,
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
        entry.value = Some(value);
    }
    part
}

fn side_value(doc: &RawDoc<'_>, pool: Option<&dyn Pool>) -> Option<Value> {
    let mut out = Map::new();
    for (key, member) in &doc.0 {
        let value = match member {
            Member::Raw(raw) => serde_json::from_str(raw.get()).ok()?,
            Member::ById(members) => {
                let mut slots: Vec<(&str, &RawValue, Option<Value>)> = members
                    .0
                    .iter()
                    .map(|(id, raw)| (id.as_ref(), *raw, None))
                    .collect();
                in_chunks(pool, &mut slots, |chunk| {
                    for (_, raw, value) in chunk.iter_mut() {
                        *value = serde_json::from_str(raw.get()).ok();
                    }
                });
                let entries = slots
                    .into_iter()
                    .map(|(id, _, v)| Some((id.to_owned(), v?)));
                Value::Object(entries.collect::<Option<Map<String, Value>>>()?)
            }
        };
        out.insert(key.to_string(), value);
    }
    Some(Value::Object(out))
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
) -> Option<Option<&'v RawValue>> {
    let text =
        |x: Option<&RawValue>, y: Option<&RawValue>| x.map(RawValue::get) == y.map(RawValue::get);
    if text(a, b) || text(b, base) {
        Some(a)
    } else if text(a, base) {
        Some(b)
    } else if same(a, b)? || same(b, base)? {
        Some(a)
    } else if same(a, base)? {
        Some(b)
    } else {
        None
    }
}

fn picked_value<'v>(
    base: Option<&'v Value>,
    a: Option<&'v Value>,
    b: Option<&'v Value>,
) -> Option<Option<&'v Value>> {
    if a == b || b == base {
        Some(a)
    } else if a == base {
        Some(b)
    } else {
        None
    }
}

fn requires_of(doc: &RawDoc<'_>) -> Option<Option<Value>> {
    match doc.0.iter().find(|(k, _)| k == "requires") {
        Some((_, member)) => Some(Some(serde_json::from_str(raw_of(member)?.get()).ok()?)),
        None => Some(None),
    }
}

struct Three<'a> {
    base: Option<RawDoc<'a>>,
    a: Option<RawDoc<'a>>,
    b: Option<RawDoc<'a>>,
    writers: Option<Option<[String; 2]>>,
    timed: bool,
}

type Keys<'k, 'a> = BTreeMap<&'k str, [Option<&'k Member<'a>>; 3]>;

fn outside_layers(
    keys: &Keys<'_, '_>,
    writers: &[String; 2],
    pool: Option<&dyn Pool>,
) -> Option<Vec<Issue>> {
    let by = |key: &str, doc: usize| keys.get(key).and_then(|s| s[doc]).and_then(members_of);
    let mut out = Vec::new();
    let mut owned_by: [Option<[BTreeMap<&str, bool>; 2]>; 2] = [None, None];
    let mut rows = Vec::new();
    for (k, writer) in writers
        .iter()
        .enumerate()
        .filter(|(_, w)| !w.starts_with("you:"))
    {
        let writes = |layer: &RawValue| {
            let layer: Value = serde_json::from_str(layer.get()).ok()?;
            Some(layer.get("writer").and_then(Value::as_str) == Some(writer.as_str()))
        };
        let owned = |doc: usize| -> Option<BTreeMap<&str, bool>> {
            let layers = by("layers", doc).map(|m| m.0.iter()).into_iter().flatten();
            layers
                .map(|(id, raw)| Some((id.as_ref(), writes(raw)?)))
                .collect()
        };
        owned_by[k] = Some([owned(0)?, owned(k + 1)?]);
        let either = |raw: Option<&RawValue>| raw.map_or(Some(true), writes);
        for (id, [x, y, _]) in joined([by("layers", 0), by("layers", k + 1), None])? {
            if !same(x, y)? && !(either(x)? && either(y)?) {
                let what = "the side changed another writer's layer";
                let path = format!("layers/{id}");
                out.push(Issue::envelope("not_your_layer", path, json!(writer), what));
            }
        }
        for (id, [x, y, _]) in joined([by("items", 0), by("items", k + 1), None])? {
            if x.map(RawValue::get) != y.map(RawValue::get) {
                rows.push((k, id, x, y));
            }
        }
    }
    let owns = |layers: &BTreeMap<&str, bool>, item: Option<&RawValue>| {
        let Some(item) = item else {
            return Some(true);
        };
        let layer = Members::read(item.get())?.get("layer");
        let layer = layer.and_then(|l| serde_json::from_str::<String>(l.get()).ok());
        Some(layer.is_some_and(|l| layers.get(l.as_str()) == Some(&true)))
    };
    let parts = in_chunks(pool, &mut rows, |chunk| {
        let mut issues = Vec::new();
        for &mut (k, id, x, y) in chunk {
            let [in_base, in_side] = owned_by[k].as_ref()?;
            if !(owns(in_base, x)? && owns(in_side, y)?) && !same(x, y)? {
                let what = "the side changed an item in another writer's layer";
                let path = format!("items/{id}");
                issues.push(Issue::error(
                    "not_your_layer",
                    id,
                    path,
                    json!(writers[k]),
                    what,
                ));
            }
        }
        Some(issues)
    });
    for part in parts {
        out.extend(part?);
    }
    out.sort_by_key(|i| (i.path.clone(), i.actual.to_string()));
    Some(out)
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
            writers: None,
            timed: false,
        };
        while let Some(Key(key)) = map.next_key()? {
            match key.as_ref() {
                "base" => three.base = Some(map.next_value()?),
                "a" => three.a = Some(map.next_value()?),
                "b" => three.b = Some(map.next_value()?),
                "include" => {
                    three.timed = map
                        .next_value::<Vec<String>>()?
                        .iter()
                        .any(|v| v == "timing");
                }
                "writers" => {
                    let w: Value = map.next_value()?;
                    let side = |k: &str| w.get(k).and_then(Value::as_str).map(str::to_owned);
                    three.writers = Some(side("a").zip(side("b")).map(|(a, b)| [a, b]));
                }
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
