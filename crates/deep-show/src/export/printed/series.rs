use std::collections::BTreeSet;

use deep_canvas::document::frame_rate_of;
use deep_canvas::page::is_page;
use deep_canvas::template::{self, Part};
use deep_canvas::time as clock;
use deep_canvas_geo::map::is_map;
use deep_canvas_geo::Atlas;
use deep_codecs::DECODE_WORKER;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};

use crate::hub::Hub;

pub(super) struct Row {
    pub t: i64,
    pub key: Value,
    pub sets: Vec<(String, Value)>,
}

fn bad(why: &str, at: &str) -> Value {
    json!({"code": "bad_target", "path": format!("series/{at}"), "why": why})
}

fn sets_of(series: &Value) -> Result<Vec<(String, String)>, Value> {
    let wrong = || bad("series.set is a list of {path, from}", "set");
    let list = match series.get("set") {
        None => return Ok(Vec::new()),
        Some(list) => list.as_array().ok_or_else(wrong)?,
    };
    list.iter()
        .map(|s| {
            let path = s["path"].as_str().ok_or_else(wrong)?;
            let from = s["from"].as_str().ok_or_else(wrong)?;
            Ok((path.to_string(), from.to_string()))
        })
        .collect()
}

fn stages(doc: &Value) -> Result<Vec<Row>, Value> {
    let path = crate::present::path_of(&crate::present::with_track_only(doc, &[]));
    let (p, q) = doc
        .get("transport")
        .and_then(frame_rate_of)
        .unwrap_or((60, 1));
    let frame = clock::frame_length(p, q)
        .map_err(|why| json!({"code": "bad_rate", "frame_rate": [p, q], "why": why}))?;
    let stops = path.stops.iter().filter(|s| s.stage.is_some());
    Ok(stops
        .map(|s| Row {
            t: clock::index(clock::film_time(s.at, 0, frame), frame) * frame,
            key: json!(s.marker),
            sets: Vec::new(),
        })
        .collect())
}

impl Hub<'_> {
    pub(super) fn series_rows(&mut self, series: &Value, doc: &Value) -> Result<Vec<Row>, Value> {
        let sets = sets_of(series)?;
        let rows = match (&series["by"], series["by"]["rows"].as_str()) {
            (Value::String(by), _) if by == "stages" => stages(doc)?,
            (_, Some(table)) => self.table_rows(table, &sets, doc)?,
            _ => {
                return Err(bad(
                    "series.by is stages, or {rows: a table asset's ID}",
                    "by",
                ))
            }
        };
        if rows.is_empty() {
            return Err(
                json!({"code": "no_rows", "why": "a series prints one page a row, and this one has none"}),
            );
        }
        Ok(rows)
    }

    fn table_rows(
        &mut self,
        table: &str,
        sets: &[(String, String)],
        doc: &Value,
    ) -> Result<Vec<Row>, Value> {
        let asset = &doc["assets"][table];
        let Some(sha) = asset["sha256"]
            .as_str()
            .filter(|_| asset["kind"] == "table")
        else {
            return Err(bad("series.by.rows names no table asset", "by/rows"));
        };
        crate::evidence::read(&self.scenario.evidence, sha)
            .ok_or_else(|| json!({"code": "asset_missing", "item": table, "sha256": sha}))?;
        let first = sets.first().map(|(_, from)| from.as_str());
        let key = asset
            .pointer("/probe/table/key")
            .and_then(Value::as_str)
            .or(first)
            .ok_or_else(|| bad("a series by table rows sets at least one path", "set"))?;
        let file = self.scenario.evidence.join(&sha[..2]).join(&sha[2..]);
        let job = json!({"op": "table", "path": file.to_string_lossy(), "key": key});
        let (reply, _) = self.media_job(DECODE_WORKER, job);
        let Some(probe) = reply.get("probe") else {
            return Err(json!({"code": "table_unreadable", "item": table, "table": reply}));
        };
        let count = probe["table"]["rows"].as_u64().unwrap_or(0) as usize;
        let columns = probe["table"]["columns"].as_array();
        let numeric = |name: &str| {
            let column = columns.into_iter().flatten().find(|c| c["name"] == name);
            column.is_some_and(|c| c["dtype"] != "str")
        };
        let cell = |name: &str, k: usize| -> Result<Value, Value> {
            let raw = probe["cells"][name][k]["raw"].as_str();
            let raw = raw.ok_or_else(|| {
                json!({"code": "ref_unresolved", "path": format!("series/set/{name}"), "why": format!("{table} has no column {name}")})
            })?;
            Ok(match raw.parse::<f64>() {
                Ok(n) if numeric(name) => json!(n),
                _ => json!(raw.replace("\"\"", "\"")),
            })
        };
        (0..count)
            .map(|k| {
                let sets = sets
                    .iter()
                    .map(|(path, from)| Ok((path.clone(), cell(from, k)?)))
                    .collect::<Result<_, Value>>()?;
                Ok(Row {
                    t: 0,
                    key: cell(key, k)?,
                    sets,
                })
            })
            .collect()
    }
}

impl Row {
    pub(super) fn still(t: i64) -> Row {
        Row {
            t,
            key: Value::Null,
            sets: Vec::new(),
        }
    }

    pub(super) fn applied(&self, doc: &Value) -> Result<Value, Value> {
        let mut out = doc.clone();
        for (path, value) in &self.sets {
            let pointer = format!("/{path}");
            match out.pointer_mut(&pointer) {
                Some(slot) => *slot = value.clone(),
                None => {
                    let (parent, last) = pointer.rsplit_once('/').unwrap_or(("", path));
                    match out.pointer_mut(parent).and_then(Value::as_object_mut) {
                        Some(o) => {
                            o.insert(last.to_string(), value.clone());
                        }
                        None => {
                            return Err(
                                json!({"code": "bad_target", "path": format!("series/set/{path}"),
                                "why": format!("the document has nothing at {path} to set")}),
                            )
                        }
                    }
                }
            }
        }
        Ok(out)
    }
}

fn sorted(v: &Value) -> Value {
    match v {
        Value::Object(o) => {
            let mut keys: Vec<&String> = o.keys().collect();
            keys.sort();
            let mut out = Map::new();
            for k in keys {
                out.insert(k.clone(), sorted(&o[k]));
            }
            Value::Object(out)
        }
        Value::Array(a) => Value::Array(a.iter().map(sorted).collect()),
        other => other.clone(),
    }
}

fn key_of(inputs: &Value) -> String {
    let bytes = serde_json::to_vec(&sorted(inputs)).unwrap_or_default();
    format!("{:x}", Sha256::digest(&bytes))
}

fn named(params: &Value, items: &Map<String, Value>, out: &mut Vec<String>) {
    match params {
        Value::String(s) => {
            let id = s.strip_prefix("items/").unwrap_or(s);
            let id = id.split(['/', '#']).next().unwrap_or(id);
            if items.contains_key(id) {
                out.push(id.to_string());
            }
        }
        Value::Array(a) => a.iter().for_each(|v| named(v, items, out)),
        Value::Object(o) => o.values().for_each(|v| named(v, items, out)),
        _ => {}
    }
}

fn parent<'a>(items: &'a Map<String, Value>, id: &str) -> Option<&'a str> {
    items.get(id)?.get("parent")?.as_str()
}

fn under(items: &Map<String, Value>, id: &str, frame: &str) -> bool {
    let mut at = Some(id);
    for _ in 0..=items.len() {
        match at {
            Some(here) if here == frame => return true,
            Some(here) => at = parent(items, here),
            None => return false,
        }
    }
    false
}

fn cited(item: &Value) -> Vec<String> {
    let template = item.pointer("/params/template").and_then(Value::as_str);
    let parts = template.and_then(|t| template::parts(t).ok());
    let slots = parts.into_iter().flatten().filter_map(|p| match p {
        Part::Slot(slot, _) => slot.strip_prefix("assets/")?.split_once("/source/"),
        Part::Words(_) => None,
    });
    slots.map(|(table, _)| table.to_string()).collect()
}

struct Sheet<'d> {
    doc: &'d Value,
    items: &'d Map<String, Value>,
    page: &'d str,
}

impl Sheet<'_> {
    fn map_around(&self, frame: &str) -> Vec<String> {
        let inside = self.items.keys().filter(|id| under(self.items, id, frame));
        inside.cloned().collect()
    }

    fn element(&self, kind: &str, item: &str, from: Vec<String>, tables: &[String]) -> Value {
        let mut reached: BTreeSet<String> = BTreeSet::new();
        let mut open = from;
        while let Some(at) = open.pop() {
            if at == self.page || !reached.insert(at.clone()) {
                continue;
            }
            let item = &self.items[&at];
            named(&item["params"], self.items, &mut open);
            open.extend(parent(self.items, &at).map(str::to_string));
        }
        let mut inputs = Map::new();
        for id in &reached {
            let item = &self.items[id];
            let mut params = item["params"].clone();
            if let (true, Some(p)) = (super::plants("key_without_breaks"), params.as_object_mut()) {
                p.remove("breaks");
            }
            let input = json!({"kind": item["kind"], "params": params, "at": item["at"]});
            inputs.insert(format!("items/{id}"), input);
        }
        for table in tables {
            let source = self.doc["assets"][table]["source"].clone();
            inputs.insert(format!("assets/{table}/source"), source);
        }
        let names: Vec<String> = inputs.keys().cloned().collect();
        json!({"kind": kind, "item": item, "key": key_of(&Value::Object(inputs)), "inputs": names})
    }
}

pub(super) fn elements(doc: &Value, page: &str) -> Value {
    let Some(items) = doc.get("items").and_then(Value::as_object) else {
        return json!([]);
    };
    let sheet = Sheet { doc, items, page };
    let beside = |item: &Value| Atlas::beside(items, item).map(str::to_string);
    let locates = |frame: &str| {
        let mut held = items.values().filter(|i| i["parent"] == frame);
        held.any(|i| i["params"]["mark"] == "locator")
    };
    let mut out = Vec::new();
    let mut tables: BTreeSet<String> = BTreeSet::new();
    for (id, item) in items.iter().filter(|(id, _)| under(items, id, page)) {
        let own = vec![id.clone()];
        let mark = item["params"]["mark"].as_str().unwrap_or_default();
        if is_map(item) {
            let frame = parent(items, id).filter(|f| !is_page(&items[*f]));
            if frame.is_none_or(|f| !locates(f)) {
                let from = frame.map_or(own, |f| sheet.map_around(f));
                out.push(sheet.element("map", id, from, &[]));
            }
        } else if deep_canvas_marks::data::classes::classed(item) {
            out.push(sheet.element("classes", id, own.clone(), &[]));
            if item.get("at").is_some() {
                out.push(sheet.element("legend", id, own, &[]));
            }
        } else if item["kind"] == "marks@1" && matches!(mark, "scale_bar" | "ground_bar") {
            let from = own.into_iter().chain(beside(item)).collect();
            out.push(sheet.element("scale", id, from, &[]));
        } else if item["kind"] == "marks@1" && mark == "locator" {
            let main = item["params"]["main"].as_str().unwrap_or_default();
            let shown = items
                .iter()
                .filter(|(_, i)| is_map(i) && i["parent"] == main);
            let from = own
                .into_iter()
                .chain(beside(item))
                .chain(shown.map(|(id, _)| id.clone()));
            out.push(sheet.element("locator", id, from.collect(), &[]));
        } else {
            let read = cited(item);
            if !read.is_empty() {
                out.push(sheet.element("caption", id, own, &read));
                tables.extend(read);
            }
        }
    }
    for table in tables {
        out.push(sheet.element("source", &table, Vec::new(), std::slice::from_ref(&table)));
    }
    Value::Array(out)
}
