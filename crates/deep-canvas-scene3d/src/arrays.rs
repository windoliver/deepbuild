//! #537: scene3d's readers of a piece's logic arrays. An instancer's columns and a line's points
//! read an array through the core's column view (Array and table: column view), never naming
//! the logic module. A frame folds the array the host baked into the document's `arrays` at its
//! own t, from nothing, so it is a pure function of the document and t and seeking equals
//! playing; narrowing, hiding and `column.out_of_range` are the view's one rule. Only the records
//! a step changed upload, by the renderer's own comparison of each record with its last.

use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas::columns::baked::{Arrays, Steps};
use deep_canvas::columns::{self, Mapped, Read};
use deep_canvas::document::Issue;
use deep_canvas::registry::lists::SealedEntry;
use serde_json::{json, Map, Value};

use crate::scene::{OpArray, Refused};

/// A column of a scene3d item that reads an array.
pub(crate) struct Reader {
    /// Its name in its issues: `pos`, `live`, `attrs.heat`, `points`.
    pub name: String,
    /// The path of its column.
    pub path: String,
    /// The column: `{array, as, part, range}`.
    pub column: Value,
}

impl Reader {
    /// The array's form, `<logic>.<name>`.
    pub(crate) fn form(&self) -> &str {
        self.column["array"].as_str().unwrap_or_default()
    }

    /// How it reads an array of type `ty`: a vector whole unless it names a part.
    fn read(&self, ty: &str) -> Option<Read> {
        if self.column.get("part").is_some_and(|p| !p.is_null()) {
            Read::of(&self.column, ty)
        } else {
            Read::whole(&self.column, ty)
        }
    }
}

/// Whether `v` is a column that reads an array.
pub(crate) fn is_array(v: &Value) -> bool {
    v.get("array").is_some_and(Value::is_string)
}

/// Every reader of item `id`, by its kind.
fn readers(id: &str, item: &Value) -> Vec<Reader> {
    match item["kind"].as_str() {
        Some("instance@1") => {
            let mut out = crate::slots::readers(id, &item["params"]);
            out.extend(crate::icons::readers(id, item));
            out
        }
        Some(crate::bars::KIND) => crate::bars::readers(id, item),
        Some("mark.line@1") => crate::points::readers(id, &item["params"]),
        _ => Vec::new(),
    }
}

/// The baked array `r` reads, from the document's `arrays`.
fn baked<'d>(map: &'d Map<String, Value>, r: &Reader) -> Option<&'d Value> {
    map.get("arrays")?.get(r.form())
}

/// `r`'s values at `t` from nothing, from the host's binary columns (`logic`) where they hold its
/// array, else the document's; refused at its column where neither does or the reader can't.
pub(crate) fn at(
    map: &Map<String, Value>,
    logic: Option<&Arrays>,
    r: &Reader,
    t: i64,
) -> Result<Mapped, Refused> {
    let mut m = Mapped::default();
    at_onto(map, logic, r, t, &mut m)?;
    Ok(m)
}

pub(crate) fn at_onto(
    map: &Map<String, Value>,
    logic: Option<&Arrays>,
    r: &Reader,
    t: i64,
    m: &mut Mapped,
) -> Result<(), Refused> {
    let refused = |code| Refused {
        code,
        path: format!("{}/array", r.path),
    };
    let mut onto = |array: &dyn Steps| {
        let ty = array.shape().map_or("", |s| s.0);
        let read = r.read(ty).ok_or_else(|| refused("bad_column"))?;
        columns::mapped_onto(&read, array, t, m).ok_or_else(|| refused("bad_column"))
    };
    match logic.and_then(|l| l.get(r.form())) {
        Some(array) => onto(array),
        None => onto(baked(map, r).ok_or_else(|| refused("ref_unresolved"))?),
    }
}

pub(crate) fn operator_inputs(
    map: &Map<String, Value>,
    logic: Option<&Arrays>,
    t: i64,
) -> BTreeMap<String, OpArray> {
    let mut out = BTreeMap::new();
    let operators = map
        .get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten();
    for (id, item) in operators.filter(|(_, i)| i["kind"] == "gpu.material@1") {
        for (name, input) in item["params"]["inputs"].as_object().into_iter().flatten() {
            let from = &input["from"]["array"];
            let form = from["source"].as_str().unwrap_or_default();
            let array: &dyn Steps = match (logic.and_then(|l| l.get(form)), map.get("arrays")) {
                (Some(a), _) => a,
                (None, Some(baked)) if baked.get(form).is_some() => &baked[form],
                _ => continue,
            };
            let Some((ty, count, ..)) = array.shape() else {
                continue;
            };
            let as_ = from["as"].as_str().unwrap_or_default();
            let Some((read, lanes, word)) = operator_read(as_, ty) else {
                continue;
            };
            let Some(m) = columns::mapped(&read, array, t, None) else {
                continue;
            };
            let fallback: Vec<f64> = match &input["default"] {
                Value::Array(l) => l.iter().map(|x| x.as_f64().unwrap_or(0.0)).collect(),
                v => vec![v.as_f64().or(v.as_bool().map(f64::from)).unwrap_or(0.0)],
            };
            let words: Vec<u32> = (0..count)
                .flat_map(|row| {
                    let v = if m.hidden[row] {
                        &fallback[..]
                    } else {
                        &m.values[row * m.per..(row + 1) * m.per]
                    };
                    (0..lanes).map(move |k| word(v.get(k).copied().unwrap_or(0.0)))
                })
                .collect();
            let ranges = vec![[0, words.len() as u32]];
            out.insert(
                format!("{id}/{name}"),
                OpArray {
                    words: Arc::new(words),
                    ranges,
                    since: None,
                },
            );
        }
    }
    out
}

type Word = fn(f64) -> u32;

fn operator_read(as_: &str, ty: &str) -> Option<(Read, usize, Word)> {
    let of = |a: &str| Read::of(&json!({ "as": a }), ty);
    let whole = || Read::whole(&json!({"as": "f32"}), ty);
    let f32_bits: Word = |v| (v as f32).to_bits();
    match (as_, ty) {
        ("f32", "f64") => Some((of("f32")?, 1, f32_bits)),
        ("i32", "i32") => Some((of("i32")?, 1, |v| (v as i32) as u32)),
        ("u32", "i32") => Some((of("u32")?, 1, |v| v as u32)),
        ("u32", "bool") => Some((of("u8")?, 1, |v| v as u32)),
        ("vec2", "vec2") => Some((whole()?, 2, f32_bits)),
        ("vec4", "vec3" | "quat") => Some((whole()?, 4, f32_bits)),
        _ => None,
    }
}

/// The length of a step of the array `r` reads, in flicks.
pub(crate) fn every(map: &Map<String, Value>, r: &Reader) -> i64 {
    baked(map, r)
        .and_then(|a| a["every"].as_i64())
        .unwrap_or(1)
        .max(1)
}

pub fn column_paths(doc: &Value) -> Vec<String> {
    let mut out: Vec<String> = (items(doc).flat_map(|(id, item)| readers(id, item)))
        .map(|r| r.path)
        .collect();
    out.extend(crate::tints::grid_paths(doc));
    out.extend(crate::skinning::pose::paths(doc));
    out
}

/// The items of `doc`, by ID.
fn items(doc: &Value) -> impl Iterator<Item = (&String, &Value)> {
    doc.get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
}

/// At check: each scene3d reader of `doc` resolved through `entries` (the build's
/// `column.source@1`) as the core's view resolves a mark set's, its `as` checked against the
/// array's type, every excursion its array makes raised as `column.out_of_range`; and each
/// kind's own rules over its readers' counts.
pub fn check(doc: &Value, entries: &[SealedEntry]) -> Vec<Issue> {
    let null = Value::Null;
    let arrays = doc.get("arrays").unwrap_or(&null);
    let worlds = doc.get("worlds").unwrap_or(&null);
    let mut issues = Vec::new();
    for (id, item) in items(doc) {
        let mut counts = Vec::new();
        for r in readers(id, item) {
            let path = format!("{}/array", r.path);
            let array = match columns::source((arrays, worlds), entries, id, &path, r.form()) {
                Ok(array) => array,
                Err(issue) => {
                    issues.push(*issue);
                    continue;
                }
            };
            let ty = array["type"].as_str().unwrap_or_default();
            let Some(read) = r.read(ty) else {
                issues.push(Issue::error(
                    "bad_column",
                    id,
                    format!("{}/as", r.path),
                    json!({"array": r.form(), "type": ty, "as": r.column.get("as"), "part": r.column.get("part")}),
                    "the array's type can't narrow to this `as`",
                ));
                continue;
            };
            for (step, row, value) in crate::cycle::excursions(arrays, item, &r, &read, array) {
                issues.push(columns::out_of_range(
                    id, &r.name, &r.path, row, value, step,
                ));
            }
            if item["kind"].as_str() == Some("mark.line@1") {
                issues.extend(crate::points::check(id, &item["params"], array));
            }
            counts.push((r, array["count"].as_u64().unwrap_or(0)));
        }
        if item["kind"].as_str() == Some("instance@1") {
            issues.extend(crate::slots::check(id, &item["params"], &counts));
            issues.extend(crate::cycle::check(id, &item["params"]));
        }
    }
    issues.extend(crate::logic_mesh::check(doc, entries));
    issues.extend(crate::skinning::pose::check(doc, entries));
    // #224: what each surface's build at the start drops or stops short of.
    issues.extend(crate::surface::raised_at(doc, 0));
    // #1781: the elements each store gave its fallback.
    issues.extend(crate::field::raised(doc));
    issues
}

/// The `column.out_of_range` issues a frame at `t` of `doc` raises: each row of a scene3d
/// reader whose excursion begins at the frame's step; and a plate overlay's
/// `terrain.overlay_range`.
pub fn raised_at(doc: &Value, t: i64) -> Vec<Issue> {
    let Some(map) = doc.as_object() else {
        return Vec::new();
    };
    let mut out = crate::tints::raised_at(doc, t);
    out.extend(crate::surface::raised_at(doc, t));
    out.extend(crate::logic_mesh::raised_at(doc, t));
    out.extend(crate::skinning::pose::raised_at(doc, t));
    for (id, item) in items(doc) {
        for r in readers(id, item) {
            let Some(array) = baked(map, &r) else {
                continue;
            };
            let Some(read) = r.read(array["type"].as_str().unwrap_or_default()) else {
                continue;
            };
            let k = t.div_euclid(every(map, &r));
            let arrays = map.get("arrays").unwrap_or(&Value::Null);
            for (step, row, value) in crate::cycle::excursions(arrays, item, &r, &read, array) {
                if step == k {
                    out.push(columns::out_of_range(
                        id, &r.name, &r.path, row, value, step,
                    ));
                }
            }
        }
    }
    out
}
