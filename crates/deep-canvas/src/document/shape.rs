//! What the document declares per field for its canonical form (Revision): float widths and
//! defaults. `format`, `id`, `profile`, `title`, `description`, `size`, `layers`, `items` and an
//! item's `params`, `id`, `kind`, `layer`, `name` and `order` have no default, so they are
//! always written; everything else with a declared default is left out when equal to it.

use serde_json::{json, Value};

use crate::canon::{canonical_bytes, sha256_hex, CanonError, Shape, Width};
use crate::kinds::{parse_kind, registry, Param, Registry, Version};

use super::requires::derived_kinds;
use super::{kind_text, member, AT_VECTORS, ID_MAPS};

/// The default values, built with the shape so [`Shape::default_at`] can hand out references.
struct Defaults {
    null: Value,
    true_: Value,
    false_: Value,
    zero: Value,
    zero3: Value,
    one3: Value,
    empty_object: Value,
    empty_list: Value,
    decoration: Value,
    content: Value,
    safe: Value,
    locale: Value,
    letterbox: Value,
    extend: Value,
    auto: Value,
    transport: Value,
}

fn defaults() -> Defaults {
    Defaults {
        null: Value::Null,
        true_: json!(true),
        false_: json!(false),
        zero: json!(0),
        zero3: json!([0, 0, 0]),
        one3: json!([1, 1, 1]),
        empty_object: json!({}),
        empty_list: json!([]),
        decoration: json!("decoration"),
        content: json!("content"),
        safe: json!(24),
        locale: json!("en"),
        letterbox: json!("letterbox"),
        extend: json!("extend"),
        auto: json!("auto"),
        transport: json!({
            "frame_rate": [60, 1],
            "start": 0,
            "span": 0,
            "loop": "none",
            "reduced_motion": "hold",
            "sample_rate": 48_000,
        }),
    }
}

/// The shape of one document: params are looked up by each item's `kind` in the kind registry
/// of the build that reads it (the core's own, or a sealed set's with its modules' kinds), so
/// one document has one canonical form per build. The defaults are built with the shape, since
/// the lint refuses a static.
pub struct DocShape<'a> {
    doc: &'a Value,
    registry: &'a Registry,
    defaults: Defaults,
    /// `requires.kinds` as the document's fields need it: written so, it is a default.
    kinds: Value,
}

impl<'a> DocShape<'a> {
    pub fn new(doc: &'a Value, registry: &'a Registry) -> Self {
        Self::with_kinds(doc, registry, json!(derived_kinds(doc, registry)))
    }

    pub(crate) fn with_kinds(doc: &'a Value, registry: &'a Registry, kinds: Value) -> Self {
        DocShape {
            doc,
            registry,
            defaults: defaults(),
            kinds,
        }
    }

    /// The registered param `name` of the item `id`'s kind, at the major the item names.
    fn param(&self, id: &str, name: &str) -> Option<&Param> {
        let item = member(self.doc, "items").and_then(|items| member(items, id))?;
        self.param_of(item, name)
    }

    fn param_of(&self, item: &Value, name: &str) -> Option<&Param> {
        param_in(self.registry, item, name)
    }

    fn declared_default(&self, item: &Value, name: &str) -> Option<&Value> {
        param_default(self.registry, item, name)
    }

    pub fn reads_as(&self, path: &[&str]) -> Option<&Value> {
        match param_at(path) {
            Some((id, name)) => self.param(id, name).map(|p| &p.default),
            None => self.default_at(path),
        }
    }
}

fn always_written(item: &Value, name: &str) -> bool {
    let kind = || parse_kind(kind_text(item)?);
    name == "target" && kind().is_some_and(|(kind, _)| kind == "camera")
}

pub(super) fn param_in<'k>(kinds: &'k Registry, item: &Value, name: &str) -> Option<&'k Param> {
    version_of(kinds, item)?.param(name)
}

pub fn param_default<'k>(kinds: &'k Registry, item: &Value, name: &str) -> Option<&'k Value> {
    let param = param_in(kinds, item, name)?;
    (!always_written(item, name)).then_some(&param.default)
}

fn raw_text_param(item: &Value) -> Option<&'static str> {
    let code = || member(member(item, "params")?, "code");
    match kind_text(item) {
        Some("vector@1") => Some("alt"),
        _ => code().map(|_| "raw"),
    }
}

pub fn raw_text(item: &Value) -> Option<&str> {
    member(member(item, "params")?, raw_text_param(item)?)?.as_str()
}

pub(crate) struct WrittenText<'a>(pub(crate) &'a Value);

impl Shape for WrittenText<'_> {
    fn width(&self, _path: &[&str]) -> Width {
        Width::F64
    }

    fn default_at(&self, _path: &[&str]) -> Option<&Value> {
        None
    }

    fn keeps_raw_text(&self, path: &[&str]) -> bool {
        matches!(path, ["params", name] if raw_text_param(self.0) == Some(*name))
    }
}

fn version_of<'k>(kinds: &'k Registry, item: &Value) -> Option<&'k Version> {
    let (kind, major) = parse_kind(kind_text(item)?)?;
    kinds.entry(&kind)?.version(major)
}

pub fn keeps_written_order(kinds: &Registry, item: &Value) -> bool {
    let params = version_of(kinds, item).map(|v| &v.params);
    params.is_some_and(|all| all.iter().any(|p| p.keeps_written_order))
}

pub(crate) struct ItemShape<'s, 'a> {
    pub doc: &'s DocShape<'a>,
    pub item: &'s Value,
}

impl Shape for ItemShape<'_, '_> {
    fn width(&self, path: &[&str]) -> Width {
        match path {
            ["items", _, "params", name] => match self.doc.param_of(self.item, name) {
                Some(p) if p.ty == crate::kinds::ParamType::F32 => Width::F32,
                _ => Width::F64,
            },
            _ => self.doc.width(path),
        }
    }

    fn default_at(&self, path: &[&str]) -> Option<&Value> {
        match path {
            ["items", _, "params", name] => self.doc.declared_default(self.item, name),
            _ => self.doc.default_at(path),
        }
    }

    fn keeps_written_order(&self, path: &[&str]) -> bool {
        param_at(path)
            .and_then(|(_, name)| self.doc.param_of(self.item, name))
            .is_some_and(|p| p.keeps_written_order)
    }

    fn keeps_raw_text(&self, path: &[&str]) -> bool {
        param_at(path).is_some_and(|(_, name)| raw_text_param(self.item) == Some(name))
    }
}

fn param_at<'p>(path: &[&'p str]) -> Option<(&'p str, &'p str)> {
    match path {
        ["items", id, "params", name] => Some((id, name)),
        _ => None,
    }
}

impl Shape for DocShape<'_> {
    fn width(&self, path: &[&str]) -> Width {
        match path {
            ["size", _] | ["safe"] => Width::F32,
            ["items", _, "at", "shear"] => Width::F32,
            ["items", _, "at", member, _] if AT_VECTORS.contains(member) => Width::F32,
            ["items", id, "params", name] => match self.param(id, name) {
                Some(p) if p.ty == crate::kinds::ParamType::F32 => Width::F32,
                _ => Width::F64,
            },
            _ => Width::F64,
        }
    }

    // `seed` has the declared default `hash(id)`, but the design defines no `hash@1` yet, so
    // there is no value to compare against: a written seed is kept, an absent one left out.
    fn default_at(&self, path: &[&str]) -> Option<&Value> {
        let d = &self.defaults;
        match path {
            ["items", _, "parent"] => Some(&d.null),
            ["items", _, "role"] => Some(&d.decoration),
            ["items", _, "visible"] | ["items", _, "pickable"] => Some(&d.true_),
            ["items", _, "at"] => Some(&d.empty_object),
            ["items", _, "broken_out"] => Some(&d.empty_list),
            ["items", _, "at", "pos"] | ["items", _, "at", "rot"] | ["items", _, "at", "pivot"] => {
                Some(&d.zero3)
            }
            ["items", _, "at", "scale"] => Some(&d.one3),
            ["items", _, "at", "shear"] => Some(&d.zero),
            ["items", id, "params", name] => {
                let item = member(self.doc, "items").and_then(|items| member(items, id))?;
                self.declared_default(item, name)
            }
            ["layers", _, "role"] => Some(&d.content),
            ["layers", _, "locked"] => Some(&d.false_),
            ["transport"] => Some(&d.transport),
            ["safe"] => Some(&d.safe),
            ["locale"] => Some(&d.locale),
            ["aspect"] => {
                let profile = member(self.doc, "profile").and_then(Value::as_str);
                Some(if extends_by_default(profile) {
                    &d.extend
                } else {
                    &d.letterbox
                })
            }
            ["requires"] | ["look"] | ["budget"] | ["assets"] | ["requires", "modules"] => {
                Some(&d.empty_object)
            }
            ["requires", "kinds"] => Some(&self.kinds),
            ["requires", "preview"] | ["packs"] => Some(&d.empty_list),
            ["look", "theme"] => Some(&d.auto),
            ["camera"] => Some(&d.null),
            [map] if ID_MAPS.contains(map) => Some(&d.empty_object),
            _ => None,
        }
    }

    fn keeps_written_order(&self, path: &[&str]) -> bool {
        param_at(path)
            .and_then(|(id, name)| self.param(id, name))
            .is_some_and(|p| p.keeps_written_order)
    }

    fn keeps_raw_text(&self, path: &[&str]) -> bool {
        param_at(path).is_some_and(|(id, name)| {
            let item = member(self.doc, "items").and_then(|items| member(items, id));
            item.and_then(raw_text_param) == Some(name)
        })
    }
}

struct EarlierShape<'a>(DocShape<'a>);

impl Shape for EarlierShape<'_> {
    fn width(&self, path: &[&str]) -> Width {
        self.0.width(path)
    }

    fn default_at(&self, path: &[&str]) -> Option<&Value> {
        self.0.reads_as(path)
    }

    fn keeps_written_order(&self, path: &[&str]) -> bool {
        self.0.keeps_written_order(path)
    }
}

pub fn earlier_hash(doc: &Value, kinds: &Registry) -> Option<String> {
    let shape = EarlierShape(DocShape::new(doc, kinds));
    let bytes = canonical_bytes(doc, &shape).ok()?;
    Some(sha256_hex(&bytes))
}

/// The envelope's `aspect` default: extend for 3D scenes and figures, letterbox for films and
/// 2D documents.
pub fn extends_by_default(profile: Option<&str>) -> bool {
    matches!(profile, Some("figure") | Some("scene") | Some("world"))
}

/// A document's canonical text and the SHA-256 of its bytes.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Canonical {
    pub bytes: String,
    pub sha256: String,
}

/// The canonical form of `doc` under its own shape, by the core's own kinds.
pub fn canonical(doc: &Value) -> Result<Canonical, CanonError> {
    canonical_in(doc, &registry())
}

/// The canonical form of `doc` under its own shape, by the kinds of the build that reads it
/// (a sealed set's `kinds()`), so a module kind's param widths and defaults count.
pub fn canonical_in(doc: &Value, kinds: &Registry) -> Result<Canonical, CanonError> {
    let shape = DocShape::new(doc, kinds);
    let bytes = canonical_bytes(doc, &shape)?;
    let sha256 = sha256_hex(&bytes);
    Ok(Canonical {
        bytes: String::from_utf8_lossy(&bytes).into_owned(),
        sha256,
    })
}
