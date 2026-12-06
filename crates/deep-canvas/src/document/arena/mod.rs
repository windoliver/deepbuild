use std::borrow::Cow;
use std::collections::BTreeMap;
use std::fmt;

use serde::de::{Deserialize, Deserializer, MapAccess, Visitor};
use serde_json::value::RawValue;
use serde_json::Value;

use super::ID_MAPS;
use crate::kinds::{lookup, Lookup, Registry};

mod merge;

pub use merge::{merged_line, timing};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Planted {
    UnknownFieldDropped,
    UnknownFieldsReordered,
}

impl Planted {
    pub fn named(name: &str) -> Option<Planted> {
        match name {
            "unknown_field_dropped" => Some(Planted::UnknownFieldDropped),
            "unknown_fields_reordered" => Some(Planted::UnknownFieldsReordered),
            _ => None,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Symbol(u32);

#[derive(Default)]
struct Symbols {
    names: BTreeMap<String, Symbol>,
    known: Vec<bool>,
}

impl Symbols {
    fn kind(&mut self, text: &str, registry: &Registry) -> Symbol {
        if let Some(symbol) = self.names.get(text) {
            return *symbol;
        }
        let symbol = Symbol(self.known.len() as u32);
        self.known
            .push(matches!(lookup(registry, text), Lookup::Known { .. }));
        self.names.insert(text.to_owned(), symbol);
        symbol
    }

    fn known(&self, symbol: Symbol) -> bool {
        self.known[symbol.0 as usize]
    }
}

struct Arena<'a> {
    symbols: Symbols,
    ids: Vec<Cow<'a, str>>,
    texts: Vec<&'a RawValue>,
    unknown: Vec<Option<Members<'a>>>,
}

impl<'a> Arena<'a> {
    fn with_capacity(count: usize) -> Self {
        Arena {
            symbols: Symbols::default(),
            ids: Vec::with_capacity(count),
            texts: Vec::with_capacity(count),
            unknown: Vec::with_capacity(count),
        }
    }

    fn read(items: &Members<'a>, registry: &Registry) -> Self {
        let mut arena = Arena::with_capacity(items.0.len());
        for (id, text) in &items.0 {
            let text: &'a RawValue = text;
            let fields = Members::read(text.get());
            let kind = fields
                .as_ref()
                .and_then(|f| f.get("kind"))
                .and_then(|raw| serde_json::from_str::<String>(raw.get()).ok());
            arena.push(id.clone(), text, kind.as_deref(), fields, registry);
        }
        arena
    }

    fn push(
        &mut self,
        id: Cow<'a, str>,
        text: &'a RawValue,
        kind: Option<&str>,
        fields: Option<Members<'a>>,
        registry: &Registry,
    ) {
        let kind = kind.map(|k| self.symbols.kind(k, registry));
        let unknown = kind.is_some_and(|k| !self.symbols.known(k));
        self.ids.push(id);
        self.texts.push(text);
        self.unknown.push(fields.filter(|_| unknown));
    }

    fn write_items(&self, planted: Option<Planted>, out: &mut String) {
        out.push('{');
        for (k, id) in self.ids.iter().enumerate() {
            if k > 0 {
                out.push(',');
            }
            push_key(out, id);
            out.push(':');
            match &self.unknown[k] {
                Some(fields) => fields.write(planted, out),
                None => out.push_str(self.texts[k].get()),
            }
        }
        out.push('}');
    }
}

struct Members<'a>(Vec<(Cow<'a, str>, &'a RawValue)>);

impl<'a> Members<'a> {
    fn read(text: &'a str) -> Option<Members<'a>> {
        serde_json::from_str(text).ok()
    }

    fn get(&self, key: &str) -> Option<&'a RawValue> {
        self.0
            .iter()
            .rev()
            .find(|(k, _)| k == key)
            .map(|(_, value)| *value)
    }

    fn write(&self, planted: Option<Planted>, out: &mut String) {
        let fields: Vec<&(Cow<'a, str>, &'a RawValue)> = match planted {
            Some(Planted::UnknownFieldDropped) => {
                self.0.iter().take(self.0.len().saturating_sub(1)).collect()
            }
            Some(Planted::UnknownFieldsReordered) => self.0.iter().rev().collect(),
            None => self.0.iter().collect(),
        };
        out.push('{');
        for (k, (key, value)) in fields.into_iter().enumerate() {
            if k > 0 {
                out.push(',');
            }
            push_key(out, key);
            out.push(':');
            out.push_str(value.get());
        }
        out.push('}');
    }
}

fn push_key(out: &mut String, key: &str) {
    if key.bytes().all(|b| b >= 0x20 && b != b'"' && b != b'\\') {
        out.push('"');
        out.push_str(key);
        out.push('"');
    } else {
        out.push_str(&Value::String(key.to_owned()).to_string());
    }
}

fn by_id(key: &str) -> bool {
    key == "layers" || key == "items" || ID_MAPS.contains(&key)
}

enum Member<'a> {
    Raw(&'a RawValue),
    ById(Members<'a>),
}

struct RawDoc<'a>(Vec<(Cow<'a, str>, Member<'a>)>);

pub fn read_through(
    line: &str,
    field: &str,
    registry: &Registry,
    planted: Option<Planted>,
) -> Option<Value> {
    let text = Members::read(line)?.get(field)?.get();
    let doc: RawDoc = serde_json::from_str(text).ok()?;
    let mut out = String::with_capacity(text.len());
    out.push('{');
    for (k, (key, member)) in doc.0.iter().enumerate() {
        if k > 0 {
            out.push(',');
        }
        push_key(&mut out, key);
        out.push(':');
        match member {
            Member::Raw(raw) => out.push_str(raw.get()),
            Member::ById(items) if key == "items" => {
                Arena::read(items, registry).write_items(planted, &mut out)
            }
            Member::ById(entries) => entries.write(None, &mut out),
        }
    }
    out.push('}');
    serde_json::from_str(&out).ok()
}

struct Key<'a>(Cow<'a, str>);

struct KeyVisitor;

impl<'de> Visitor<'de> for KeyVisitor {
    type Value = Key<'de>;

    fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("an object key")
    }

    fn visit_borrowed_str<E>(self, text: &'de str) -> Result<Key<'de>, E> {
        Ok(Key(Cow::Borrowed(text)))
    }

    fn visit_str<E>(self, text: &str) -> Result<Key<'de>, E> {
        Ok(Key(Cow::Owned(text.to_owned())))
    }

    fn visit_string<E>(self, text: String) -> Result<Key<'de>, E> {
        Ok(Key(Cow::Owned(text)))
    }
}

impl<'de> Deserialize<'de> for Key<'de> {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        deserializer.deserialize_str(KeyVisitor)
    }
}

struct MembersVisitor;

impl<'de> Visitor<'de> for MembersVisitor {
    type Value = Members<'de>;

    fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("an object")
    }

    fn visit_map<M: MapAccess<'de>>(self, mut map: M) -> Result<Members<'de>, M::Error> {
        let mut out = Vec::with_capacity(map.size_hint().unwrap_or(0));
        while let Some(Key(key)) = map.next_key()? {
            let value: &'de RawValue = map.next_value()?;
            out.push((key, value));
        }
        Ok(Members(out))
    }
}

impl<'de> Deserialize<'de> for Members<'de> {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        deserializer.deserialize_map(MembersVisitor)
    }
}

struct RawDocVisitor;

impl<'de> Visitor<'de> for RawDocVisitor {
    type Value = RawDoc<'de>;

    fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("a document")
    }

    fn visit_map<M: MapAccess<'de>>(self, mut map: M) -> Result<RawDoc<'de>, M::Error> {
        let mut out = Vec::new();
        while let Some(Key(key)) = map.next_key()? {
            let member = if by_id(&key) {
                Member::ById(map.next_value()?)
            } else {
                Member::Raw(map.next_value()?)
            };
            out.push((key, member));
        }
        Ok(RawDoc(out))
    }
}

impl<'de> Deserialize<'de> for RawDoc<'de> {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        deserializer.deserialize_map(RawDocVisitor)
    }
}

#[cfg(test)]
mod tests;
