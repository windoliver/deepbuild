use std::hint::black_box;
use std::time::Instant;

use deep_canvas_marks::data::{rows, BoundRows, Column};
use deep_canvas_marks::find::{apply, matched};
use serde_json::{json, Map, Value};

const N: usize = 5_000;
const SET: &str = "places";
const CONTROL: &str = "q";
const PATH: &str = "items/places/params/transforms/0/match";
const SESSIONS: usize = 250;
const LEAST_MS: f64 = 300.0;

const SYLLABLES: [&str; 20] = [
    "chang", "bei", "jing", "nan", "shang", "hai", "xi", "guang", "zhou", "su", "hang", "wu", "han",
    "cheng", "du", "lan", "kun", "ming", "tai", "yun",
];
const HAN: [&str; 20] = [
    "长", "北", "京", "南", "上", "海", "西", "广", "州", "苏", "杭", "武", "汉", "成", "都", "兰",
    "昆", "明", "台", "云",
];

fn digits(i: usize) -> [usize; 3] {
    [i % 20, (i / 20) % 20, (i / 400) % 20]
}

fn capital(s: &str) -> String {
    let mut c = s.chars();
    match c.next() {
        Some(f) => f.to_uppercase().chain(c).collect(),
        None => String::new(),
    }
}

fn wide(s: &str) -> String {
    s.chars()
        .map(|c| match c {
            '!'..='~' => char::from_u32(c as u32 - 0x21 + 0xFF01).unwrap_or(c),
            ' ' => '\u{3000}',
            c => c,
        })
        .collect()
}

fn key(i: usize) -> String {
    format!("p{i:04}")
}

fn name_en(i: usize) -> String {
    let d = digits(i);
    format!("{}'{}{}", capital(SYLLABLES[d[0]]), SYLLABLES[d[1]], SYLLABLES[d[2]])
}

fn name_zh(i: usize) -> String {
    let d = digits(i);
    format!("{}{}{}", HAN[d[0]], HAN[d[1]], HAN[d[2]])
}

fn alias(i: usize) -> String {
    let d = digits(i);
    let plain = format!("{}-{} {}", SYLLABLES[d[2]], SYLLABLES[d[1]], SYLLABLES[d[0]]);
    if i % 3 == 0 {
        wide(&plain.to_uppercase())
    } else {
        capital(&plain)
    }
}

fn column(values: Vec<String>) -> Value {
    json!({"dtype": "str", "len": values.len(), "data": values})
}

fn table() -> (Value, Map<String, Value>) {
    let item = json!({
        "kind": "marks@1",
        "params": {
            "n": N,
            "key": "key",
            "columns": {
                "key": column((0..N).map(key).collect()),
                "name_en": column((0..N).map(name_en).collect()),
                "name_zh": column((0..N).map(name_zh).collect()),
                "aliases": column((0..N).map(alias).collect()),
            }
        }
    });
    let mut items = Map::new();
    items.insert(SET.to_string(), item.clone());
    (item, items)
}

fn finder() -> Map<String, Value> {
    let mut items = Map::new();
    items.insert(
        SET.to_string(),
        json!({
            "kind": "marks@1",
            "params": {"transforms": [{"match": {"query": CONTROL, "in": ["name_en", "name_zh", "aliases"]}}]}
        }),
    );
    items
}

fn track(queries: &[String]) -> Map<String, Value> {
    let entries: Vec<Value> = queries
        .iter()
        .enumerate()
        .map(|(k, q)| json!({"t": 100 * (k as i64 + 1), "control": CONTROL, "value": q}))
        .collect();
    let mut doc = Map::new();
    doc.insert("track".to_string(), Value::Array(entries));
    doc
}

fn typed(text: &str, most: usize) -> Vec<String> {
    let chars: Vec<char> = text.chars().collect();
    (1..=chars.len().min(most)).map(|n| chars[..n].iter().collect()).collect()
}

struct Session {
    doc: Map<String, Value>,
    flicks: Vec<i64>,
}

fn session(queries: Vec<String>) -> Session {
    let flicks = (1..=queries.len() as i64).map(|k| 100 * k).collect();
    Session { doc: track(&queries), flicks }
}

fn rank(
    base: &deep_canvas_marks::story::Rows,
    finder: &Map<String, Value>,
    doc: &Map<String, Value>,
    t: i64,
) -> deep_canvas_marks::story::Rows {
    let filled = apply(doc, finder, t, None).expect("the set has a match transform");
    let spec = filled[SET]["params"]["transforms"][0]["match"]
        .as_object()
        .expect("the match's fields")
        .clone();
    matched(base, &spec, None, PATH).expect("the match ranks")
}

fn ranks_of(rows: &deep_canvas_marks::story::Rows) -> Value {
    match rows.columns.get("rank") {
        Some(Column::Numbers(v)) => json!(v),
        Some(Column::Texts(v)) => json!(v),
        Some(Column::Const(v)) => v.clone(),
        None => Value::Null,
    }
}

fn check(
    base: &deep_canvas_marks::story::Rows,
    finder: &Map<String, Value>,
    query: &str,
) -> Value {
    let doc = track(&[query.to_string()]);
    let got = rank(base, finder, &doc, 100);
    let ranked = ranks_of(&got);
    json!({"query": query, "keys": got.keys, "rank": ranked})
}

fn main() {
    let (item, items) = table();
    let base = rows(SET, &item, &items, &BoundRows::new()).expect("the 5,000 rows read");
    let finder = finder();
    let mut checks = Vec::new();
    for r in [0usize, 1234, 4999] {
        let folded: String = name_en(r).to_lowercase().replace('\'', "");
        checks.push(json!({"row": key(r), "by": "name_en", "result": check(&base, &finder, &name_en(r))}));
        checks.push(json!({"row": key(r), "by": "folded name_en", "result": check(&base, &finder, &folded)}));
        checks.push(json!({"row": key(r), "by": "name_zh", "result": check(&base, &finder, &name_zh(r))}));
        checks.push(json!({"row": key(r), "by": "wide name_en", "result": check(&base, &finder, &wide(&name_en(r).to_uppercase()))}));
    }
    let none = check(&base, &finder, "qqq");
    let wide_open = check(&base, &finder, "a");

    let sessions: Vec<Session> = (0..SESSIONS)
        .map(|s| {
            let r = (s * 1999 + 7) % N;
            if s % 4 == 3 {
                session(typed(&name_zh(r), 3))
            } else {
                session(typed(&name_en(r), 8))
            }
        })
        .collect();
    let per_pass: usize = sessions.iter().map(|s| s.flicks.len()).sum();

    let mut drawn = 0usize;
    for s in &sessions {
        for t in &s.flicks {
            drawn += black_box(rank(&base, &finder, &s.doc, *t)).keys.len();
        }
    }

    let mut entries = 0usize;
    let mut passes = 0usize;
    let started = Instant::now();
    loop {
        for s in &sessions {
            for t in &s.flicks {
                drawn += black_box(rank(&base, &finder, black_box(&s.doc), *t)).keys.len();
            }
        }
        entries += per_pass;
        passes += 1;
        if started.elapsed().as_secs_f64() * 1000.0 >= LEAST_MS {
            break;
        }
    }
    let ms = started.elapsed().as_secs_f64() * 1000.0;
    let report = json!({
        "rows": base.keys.len(),
        "columns": ["name_en", "name_zh", "aliases"],
        "entriesPerPass": per_pass,
        "passes": passes,
        "entries": entries,
        "ms": ms,
        "perEntryMs": ms / entries as f64,
        "drawn": drawn,
        "checks": checks,
        "none": none,
        "wide": wide_open,
    });
    println!("{report}");
}
