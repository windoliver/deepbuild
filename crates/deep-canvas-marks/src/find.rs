use std::borrow::Cow;
use std::cmp::Ordering;
use std::collections::BTreeMap;

use deep_canvas::document::Issue;
use serde_json::{json, Map, Value};
use unicode_normalization::UnicodeNormalization;

use crate::data::Column;
use crate::scene::{object_or_empty, refuse, Refused};
use crate::story::Rows;

pub const FOLD_KEEPS_PUNCTUATION: &str = "fold_keeps_punctuation";
pub const RANK_BY_NAME: &str = "rank_by_name";
pub const QUERY_THROUGH_LOGIC: &str = "match_query_through_logic";
pub const PLANTED: [&str; 3] = [FOLD_KEEPS_PUNCTUATION, RANK_BY_NAME, QUERY_THROUGH_LOGIC];

pub const BAD_QUERY: &str = "match.query";
pub const FOLD: &str = "fold@1";

const FIELDS: [&str; 7] = ["query", "in", "mode", "fold", "top", "empty", "into"];
const ENTRY: &str = "entry";
const PLANT: &str = "planted";
const TOP: u64 = 8;
const MOST: u64 = 64;

const DROPPED: [char; 38] = [
    '\'', '\u{2018}', '\u{2019}', '\u{201B}', '\u{02BB}', '\u{02BC}', '\u{02BD}', '-', '\u{00AD}',
    '\u{058A}', '\u{05BE}', '\u{1400}', '\u{1806}', '\u{2010}', '\u{2011}', '\u{2012}', '\u{2013}',
    '\u{2014}', '\u{2015}', '\u{2E17}', '\u{2E1A}', '\u{2E3A}', '\u{2E3B}', '\u{2E40}', '\u{301C}',
    '\u{3030}', '\u{30A0}', '\u{FE31}', '\u{FE32}', '\u{FE58}', '\u{FE63}', '\u{00B7}', '\u{0387}',
    '\u{2027}', '\u{2E31}', '\u{30FB}', '\u{FF65}', '\u{2043}',
];

pub fn fold(s: &str) -> String {
    folded(s, false)
}

fn folded(s: &str, keeps_punctuation: bool) -> String {
    let mut out = String::new();
    fold_into(s, keeps_punctuation, &mut out);
    out
}

fn fold_into(s: &str, keeps_punctuation: bool, out: &mut String) {
    out.clear();
    let kept = |c: &char| !c.is_whitespace() && (keeps_punctuation || !DROPPED.contains(c));
    if s.is_ascii() {
        out.extend(s.chars().filter(kept).map(|c| c.to_ascii_lowercase()));
        return;
    }
    let nfkc = match unicode_normalization::is_nfkc_quick(s.chars()) {
        unicode_normalization::IsNormalized::Yes => Cow::Borrowed(s),
        _ => Cow::Owned(s.nfkc().collect()),
    };
    out.extend(
        unicase::UniCase::new(nfkc.as_ref())
            .to_folded_case()
            .chars()
            .filter(kept),
    );
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
enum Mode {
    Exact,
    Prefix,
    Contains,
}

struct Spec<'a> {
    columns: Vec<&'a str>,
    mode: Mode,
    top: usize,
    all_when_empty: bool,
    into: &'a str,
    query: Option<&'a str>,
    planted: Option<&'a str>,
}

fn spec<'a>(spec: &'a Map<String, Value>, path: &str) -> Result<Spec<'a>, Refused> {
    let unknown = spec
        .keys()
        .find(|k| !FIELDS.contains(&k.as_str()) && *k != ENTRY && *k != PLANT);
    if let Some(k) = unknown {
        return refuse("bad_transform", format!("{path}/{k}"));
    }
    if !spec
        .get("query")
        .and_then(Value::as_str)
        .is_some_and(|q| !q.is_empty())
    {
        return refuse("bad_transform", format!("{path}/query"));
    }
    let columns: Option<Vec<&str>> = spec
        .get("in")
        .and_then(Value::as_array)
        .filter(|c| !c.is_empty())
        .map(|c| c.iter().filter_map(Value::as_str).collect());
    let columns = match columns {
        Some(c) if c.len() == spec["in"].as_array().map_or(0, Vec::len) => c,
        _ => return refuse("bad_transform", format!("{path}/in")),
    };
    let mode = match spec.get("mode").map(Value::as_str) {
        None | Some(Some("contains")) => Mode::Contains,
        Some(Some("prefix")) => Mode::Prefix,
        Some(Some("exact")) => Mode::Exact,
        _ => return refuse("bad_transform", format!("{path}/mode")),
    };
    if !matches!(spec.get("fold").map(Value::as_str), None | Some(Some(FOLD))) {
        return refuse("bad_transform", format!("{path}/fold"));
    }
    let top = match spec.get("top").map(Value::as_u64) {
        None => TOP,
        Some(Some(n)) if (1..=MOST).contains(&n) => n,
        _ => return refuse("out_of_range", format!("{path}/top")),
    };
    let all_when_empty = match spec.get("empty").map(Value::as_str) {
        None | Some(Some("none")) => false,
        Some(Some("all")) => true,
        _ => return refuse("bad_transform", format!("{path}/empty")),
    };
    let into = match spec.get("into").map(Value::as_str) {
        None => "rank",
        Some(Some(c)) if !c.is_empty() => c,
        _ => return refuse("bad_transform", format!("{path}/into")),
    };
    Ok(Spec {
        columns,
        mode,
        top: top as usize,
        all_when_empty,
        into,
        query: spec.get(ENTRY).and_then(Value::as_str),
        planted: spec.get(PLANT).and_then(Value::as_str),
    })
}

fn cell<'a>(column: &'a Column, i: usize) -> Cow<'a, str> {
    match column {
        Column::Texts(v) => Cow::Borrowed(v[i].as_str()),
        c => Cow::Owned(c.text(i).unwrap_or_default()),
    }
}

fn band(cell: &str, query: &str, mode: Mode) -> Option<Mode> {
    let found = if cell == query {
        Mode::Exact
    } else if cell.starts_with(query) {
        Mode::Prefix
    } else if cell.contains(query) {
        Mode::Contains
    } else {
        return None;
    };
    (found <= mode).then_some(found)
}

fn by_key(a: &str, b: &str) -> Ordering {
    match (a.parse::<f64>(), b.parse::<f64>()) {
        (Ok(x), Ok(y)) => x.total_cmp(&y),
        _ => a.cmp(b),
    }
}

pub fn matched(
    rows: &Rows,
    fields: &Map<String, Value>,
    order: Option<&str>,
    path: &str,
) -> Result<Rows, Refused> {
    let s = spec(fields, path)?;
    let n = rows.keys.len();
    let mut columns = Vec::with_capacity(s.columns.len());
    for (i, name) in s.columns.iter().enumerate() {
        let Some(c) = rows.columns.get(*name) else {
            return refuse("ref_unresolved", format!("{path}/in/{i}"));
        };
        columns.push(c);
    }
    let keeps = s.planted == Some(FOLD_KEEPS_PUNCTUATION);
    let query = s.query.map(|q| folded(q, keeps)).unwrap_or_default();
    let order_of = |i: usize| {
        order
            .and_then(|o| rows.columns.get(o))
            .and_then(|c| c.number(i))
            .unwrap_or(i as f64)
    };
    let kept: Vec<usize> = if query.is_empty() {
        if s.all_when_empty {
            let mut all: Vec<usize> = (0..n).collect();
            all.sort_by(|a, b| {
                order_of(*a)
                    .total_cmp(&order_of(*b))
                    .then_with(|| by_key(&rows.keys[*a], &rows.keys[*b]))
            });
            all
        } else {
            Vec::new()
        }
    } else {
        let mut buffer = String::new();
        let mut found: Vec<(Mode, usize, usize)> = (0..n)
            .filter_map(|i| {
                let mut best: Option<(Mode, usize)> = None;
                for (c, column) in columns.iter().enumerate() {
                    fold_into(&cell(column, i), keeps, &mut buffer);
                    if let Some(b) = band(&buffer, &query, s.mode) {
                        best = Some(best.map_or((b, c), |was| was.min((b, c))));
                    }
                }
                best.map(|(b, c)| (b, c, i))
            })
            .collect();
        if s.planted == Some(RANK_BY_NAME) {
            let name = |i: usize| folded(&cell(columns[0], i), keeps);
            found.sort_by(|a, b| {
                name(a.2)
                    .cmp(&name(b.2))
                    .then_with(|| by_key(&rows.keys[a.2], &rows.keys[b.2]))
            });
        } else {
            found.sort_by(|a, b| {
                (a.0, a.1)
                    .cmp(&(b.0, b.1))
                    .then_with(|| order_of(a.2).total_cmp(&order_of(b.2)))
                    .then_with(|| by_key(&rows.keys[a.2], &rows.keys[b.2]))
            });
        }
        found.truncate(s.top);
        found.into_iter().map(|f| f.2).collect()
    };
    Ok(take(rows, &kept, s.into))
}

fn take(rows: &Rows, kept: &[usize], into: &str) -> Rows {
    let mut columns: BTreeMap<String, Column> = rows
        .columns
        .iter()
        .map(|(name, c)| {
            let c = match c {
                Column::Numbers(v) => Column::Numbers(kept.iter().map(|i| v[*i]).collect()),
                Column::Texts(v) => Column::Texts(kept.iter().map(|i| v[*i].clone()).collect()),
                Column::Const(v) => Column::Const(v.clone()),
            };
            (name.clone(), c)
        })
        .collect();
    columns.insert(
        into.to_string(),
        Column::Numbers((1..=kept.len()).map(|r| r as f64).collect()),
    );
    let mut precision = rows.precision.clone();
    precision.insert(into.to_string(), 0);
    Rows {
        keys: kept.iter().map(|i| rows.keys[*i].clone()).collect(),
        columns,
        opacity: if rows.opacity.is_empty() {
            Vec::new()
        } else {
            kept.iter().map(|i| rows.opacity_of(*i)).collect()
        },
        precision,
        period: rows.period.clone(),
        head: rows.head.and_then(|h| kept.iter().position(|i| *i == h)),
        hidden: Default::default(),
    }
}

fn matches_of(item: &Value) -> impl Iterator<Item = (usize, &Map<String, Value>)> {
    (item["kind"] == "marks@1")
        .then(|| item.pointer("/params/transforms").and_then(Value::as_array))
        .flatten()
        .into_iter()
        .flatten()
        .enumerate()
        .filter_map(|(i, t)| Some((i, t.get("match")?.as_object()?)))
}

pub fn entry_at(doc: &Map<String, Value>, control: &str, t: i64) -> Option<String> {
    let entry = doc
        .get("track")?
        .as_array()?
        .iter()
        .rfind(|e| e["control"] == control && e["t"].as_i64().is_some_and(|at| at <= t))?;
    match &entry["value"] {
        Value::String(s) => Some(s.clone()),
        v => v
            .pointer("/key/0")
            .and_then(Value::as_i64)
            .map(|k| k.to_string()),
    }
}

pub(crate) fn register(r: &mut deep_canvas::registry::Registrar, points: Value) {
    r.contribution(
        "data.match",
        "fields",
        "item",
        "geometry",
        "items",
        "core.fields",
    );
    r.operator("match", "items", &["self", "refs", "t"], &["data.match"])
        .applies(|_, _, item| matches_of(item).next().is_some())
        .run(query_op);
    fixture(r, points);
}

fn fixture(r: &mut deep_canvas::registry::Registrar, mut found: Value) {
    found["title"] = json!("Found points");
    found["requires"] = json!({"modules": {"input": "^1"}});
    found["controls"] = json!({"find": {"kind": "text", "class": "document", "label": "Find a point",
        "role": "textbox", "text": {"max_bytes": 64, "lines": "one"}}});
    found["items"]["dots"]["params"]["transforms"] = json!([{"match": {"query": "find", "in": ["k"],
        "mode": "contains", "fold": "fold@1", "empty": "all"}}]);
    r.fixture("match", found, None).sidecar(json!({
        "checks": [{"kind": "document.validate"}],
        "oracles": ["analytic"],
        "codes": ["unknown_kind"],
    }));
}

fn query_op(v: &mut deep_canvas::schedule::View<'_>) -> Result<(), deep_canvas::schedule::OpError> {
    use deep_canvas::schedule::core_ops::{Datum, Edit, Edits};
    use deep_canvas::schedule::Val;
    let item = v.item()?;
    let doc = v.document()?;
    let t = v.t()?;
    let planted = v.planted().filter(|p| PLANTED.contains(p));
    let empty = Map::new();
    let doc = doc.as_object().unwrap_or(&empty);
    let mut transforms = item["params"]["transforms"].clone();
    for (i, m) in matches_of(item) {
        let query = m.get("query").and_then(Value::as_str).unwrap_or_default();
        let spec = &mut transforms[i]["match"];
        spec[ENTRY] = entry_at(doc, query, t).map_or(Value::Null, Value::String);
        if let Some(p) = planted {
            spec[PLANT] = json!(p);
        }
    }
    let edit = Edit {
        add: false,
        path: vec!["params".into(), "transforms".into()],
        value: Datum::Typed(Val::json(
            deep_canvas::canon::canonical_value(&transforms, &deep_canvas::canon::NoShape)
                .unwrap_or(transforms),
        )),
    };
    v.write("data.match", Val::typed(Edits(vec![edit])))
}

pub fn apply(
    doc: &Map<String, Value>,
    items: &Map<String, Value>,
    t: i64,
    planted: Option<&str>,
) -> Option<Map<String, Value>> {
    if !items.values().any(|i| matches_of(i).next().is_some()) {
        return None;
    }
    let planted = planted.filter(|p| PLANTED.contains(p));
    let mut out = items.clone();
    for (id, item) in items {
        for (i, m) in matches_of(item) {
            let query = m.get("query").and_then(Value::as_str).unwrap_or_default();
            let spec = &mut out[id]["params"]["transforms"][i]["match"];
            spec[ENTRY] = entry_at(doc, query, t).map_or(Value::Null, Value::String);
            if let Some(p) = planted {
                spec[PLANT] = json!(p);
            }
        }
    }
    Some(out)
}

pub fn drawn_rows(
    doc: &Map<String, Value>,
    t: i64,
    sets: &std::collections::BTreeMap<String, Vec<String>>,
    planted: Option<&str>,
) -> Value {
    let items = object_or_empty(doc.get("items"));
    let found = apply(doc, items, t, planted);
    let items = found.as_ref().unwrap_or(items);
    let value = |c: &Column, i: usize| match c {
        Column::Texts(v) => json!(v[i]),
        c => c.number(i).map_or(Value::Null, |n| {
            if n.fract() == 0.0 && n.abs() < 9.0e15 {
                json!(n as i64)
            } else {
                json!(n)
            }
        }),
    };
    let out: Map<String, Value> = sets
        .iter()
        .map(|(id, columns)| {
            let Some(item) = items.get(id) else {
                return (id.clone(), Value::Null);
            };
            let Ok(rows) = crate::data::rows(id, item, items, &Default::default()) else {
                return (id.clone(), Value::Null);
            };
            let key = (item.pointer("/params/key").and_then(Value::as_str))
                .and_then(|k| rows.columns.get(k));
            let drawn = (0..rows.keys.len()).filter(|i| !rows.hidden.contains(i));
            let listed: Vec<Value> = drawn
                .map(|i| {
                    let mut row = Map::new();
                    let k = match key {
                        Some(c @ Column::Numbers(_)) => value(c, i),
                        _ => json!(rows.keys[i]),
                    };
                    row.insert("key".into(), k);
                    for c in columns {
                        let v = rows.columns.get(c).map_or(Value::Null, |col| value(col, i));
                        row.insert(c.clone(), v);
                    }
                    Value::Object(row)
                })
                .collect();
            (id.clone(), Value::Array(listed))
        })
        .collect();
    Value::Object(out)
}

pub fn text_queries(doc: &Value) -> Vec<(String, String)> {
    let controls = doc.get("controls");
    let items = doc.get("items").and_then(Value::as_object);
    items
        .into_iter()
        .flatten()
        .flat_map(|(id, item)| {
            matches_of(item).filter_map(move |(_, m)| {
                let q = m.get("query")?.as_str()?;
                let kind = controls?.get(q)?.get("kind")?.as_str()?;
                (kind == "text").then(|| (id.clone(), q.to_string()))
            })
        })
        .collect()
}

pub fn check(doc: &Value, planted: Option<&str>) -> Vec<Issue> {
    let controls = doc.get("controls");
    let items = doc.get("items").and_then(Value::as_object);
    let mut out = Vec::new();
    for (id, item) in items.into_iter().flatten() {
        for (i, m) in matches_of(item) {
            let path = format!("items/{id}/params/transforms/{i}/match");
            if let Some(k) = m.keys().find(|k| !FIELDS.contains(&k.as_str())) {
                out.push(Issue::error(
                    "bad_transform",
                    id,
                    format!("{path}/{k}"),
                    json!({"field": k}),
                    "a match takes query, in, mode, fold, top, empty and into",
                ));
                continue;
            }
            let query = m.get("query").and_then(Value::as_str).unwrap_or_default();
            let control = controls.and_then(|c| c.get(query));
            let reads = control.is_some_and(|c| {
                c.get("kind").and_then(Value::as_str) == Some("text")
                    || (c.get("verb").and_then(Value::as_str) == Some("pick")
                        && c.get("rows").is_some())
            });
            let through_logic = control.is_none() && query.contains('.');
            if reads || (through_logic && planted == Some(QUERY_THROUGH_LOGIC)) {
                continue;
            }
            out.push(Issue::error(
                BAD_QUERY,
                id,
                format!("{path}/query"),
                json!({"match": id, "query": query}),
                "a match reads its query from the input track: a text control's last entry or a pick control's key, never a logic array",
            ));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rows(names: &[&str]) -> Rows {
        Rows {
            keys: (0..names.len()).map(|i| (100 - i).to_string()).collect(),
            columns: BTreeMap::from([(
                "name".to_string(),
                Column::Texts(names.iter().map(|n| n.to_string()).collect()),
            )]),
            ..Rows::default()
        }
    }

    fn ranked(names: &[&str], fields: Value) -> Vec<String> {
        let set = rows(names);
        let got = matched(&set, fields.as_object().unwrap(), None, "p").unwrap();
        let Some(Column::Texts(v)) = got.columns.get("name") else {
            panic!("names")
        };
        v.clone()
    }

    #[test]
    fn fold_one_drops_case_width_spaces_and_punctuation_but_keeps_han() {
        for s in [
            "Chang'an",
            "ＣＨＡＮＧ'ＡＮ",
            "chang-an",
            "Chang·an",
            "CHANG\u{2019}AN",
            " chang an ",
        ] {
            assert_eq!(fold(s), "changan", "{s}");
        }
        assert_eq!(fold("Straße"), "strasse");
        assert_eq!(fold("长安"), "长安");
        assert_eq!(fold("Ürümqi"), "ürümqi");
        assert_eq!(folded("Chang'an", true), "chang'an");
    }

    #[test]
    fn bands_rank_exact_then_prefix_then_contains_in_row_order() {
        let names = ["xchang", "changsha", "chang", "nanchang", "changde"];
        let all = json!({"query": "q", "in": ["name"], "entry": "Chang"});
        assert_eq!(
            ranked(&names, all.clone()),
            ["chang", "changsha", "changde", "xchang", "nanchang"]
        );
        let mut prefix = all.clone();
        prefix["mode"] = json!("prefix");
        assert_eq!(ranked(&names, prefix), ["chang", "changsha", "changde"]);
        let mut exact = all.clone();
        exact["mode"] = json!("exact");
        assert_eq!(ranked(&names, exact), ["chang"]);
        let mut top = all;
        top["top"] = json!(2);
        assert_eq!(ranked(&names, top), ["chang", "changsha"]);
    }

    #[test]
    fn an_empty_query_shows_none_or_every_row() {
        let names = ["b", "a"];
        assert!(ranked(&names, json!({"query": "q", "in": ["name"]})).is_empty());
        assert_eq!(
            ranked(
                &names,
                json!({"query": "q", "in": ["name"], "empty": "all", "entry": " "})
            ),
            ["b", "a"]
        );
    }

    #[test]
    fn the_rank_column_counts_drawn_rows_from_one() {
        let set = rows(&["ab", "b", "abc"]);
        let fields = json!({"query": "q", "in": ["name"], "entry": "ab", "into": "r"});
        let got = matched(&set, fields.as_object().unwrap(), None, "p").unwrap();
        assert_eq!(got.keys, ["100", "98"]);
        assert_eq!(got.columns["r"], Column::Numbers(vec![1.0, 2.0]));
    }

    #[test]
    fn a_query_is_the_latest_entry_at_or_before_t_or_a_picks_key() {
        let doc = json!({"track": [
            {"t": 10, "control": "q", "value": "c"},
            {"t": 20, "control": "q", "value": "ch"},
            {"t": 15, "control": "pick", "value": {"set": 0, "key": [1014, 0]}}
        ]});
        let doc = doc.as_object().unwrap();
        assert_eq!(entry_at(doc, "q", 9), None);
        assert_eq!(entry_at(doc, "q", 10).as_deref(), Some("c"));
        assert_eq!(entry_at(doc, "q", 25).as_deref(), Some("ch"));
        assert_eq!(entry_at(doc, "pick", 15).as_deref(), Some("1014"));
    }

    #[test]
    fn a_query_naming_a_logic_array_is_refused_naming_the_match() {
        let doc = json!({
            "controls": {"q": {"kind": "text"}},
            "items": {
                "ok": {"kind": "marks@1", "params": {"transforms": [{"match": {"query": "q", "in": ["a"]}}]}},
                "bad": {"kind": "marks@1", "params": {"transforms": [{"match": {"query": "echo.head", "in": ["a"]}}]}}
            }
        });
        let issues = check(&doc, None);
        assert_eq!(issues.len(), 1);
        assert_eq!(issues[0].ids, ["bad"]);
        assert_eq!(issues[0].path, "items/bad/params/transforms/0/match/query");
        assert!(check(&doc, Some(QUERY_THROUGH_LOGIC)).is_empty());
    }
}
