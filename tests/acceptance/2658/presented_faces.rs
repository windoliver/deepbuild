use std::collections::BTreeMap;
use std::io::{BufRead, BufReader, Lines, Write};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};

use serde_json::{json, Map, Value};

include!("common.rs");

const AC4: &str = "AC4 #2658.08f9c9a3";
const DOCS: usize = 20;

fn doc_id(k: usize) -> String {
    format!("01JB2658D{k:017}")
}

fn reading_id(k: usize) -> String {
    format!("reading:01JB2658R{k:017}")
}

fn bound_board(k: usize) -> Value {
    let text = json!({"text": "", "font": "body", "size": 13, "box": {"w": 120, "h": 20}, "numerals": "tabular", "widest": "999,999"});
    json!({
        "format": 1, "profile": "board", "title": format!("Board {k:02}"),
        "description": "A board whose count reads a reading of its own.", "size": [320, 200],
        "items": {"count": {"id": "count", "kind": "text@1", "name": "Count", "order": "a0", "params": text, "at": {"pos": [16 + 8 * k, 8 * k, 0]}}},
        "bound_values": {"count-value": {"target": "items/count/params/text", "source": reading_id(k)}}
    })
}

fn world(home: &Home, first: f64) -> Value {
    let record: Map<String, Value> = (1..=DOCS)
        .map(|k| (reading_id(k), json!({"session": null, "value": first + k as f64})))
        .collect();
    let docs: Map<String, Value> = (1..=DOCS).map(|k| (doc_id(k), json!({"panel": "main"}))).collect();
    json!({"world": {"evidence": home.evidence(), "record": record, "sessions": sessions(),
        "panels": {"main": {"rect": [0, 0, 320, 200]}}, "docs": docs}})
}

struct Side {
    child: Child,
    stdin: ChildStdin,
    lines: Lines<BufReader<ChildStdout>>,
}

impl Side {
    fn open(home: &Home) -> Side {
        let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
            .arg("canvas")
            .env("HOME", &home.path)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .expect("deep-show canvas starts");
        let stdin = child.stdin.take().expect("stdin");
        let lines = BufReader::new(child.stdout.take().expect("stdout")).lines();
        Side { child, stdin, lines }
    }

    fn line(&mut self, line: Value) -> Value {
        writeln!(self.stdin, "{line}").expect("the line is written");
        let answer = self.lines.next().expect("an answer").expect("a line");
        serde_json::from_str(&answer).expect("the answer is JSON")
    }

    fn call(&mut self, call: Value) -> Value {
        self.line(json!({"call": call}))
    }
}

impl Drop for Side {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn font_collections(side: &mut Side) -> u64 {
    let answer = side.call(json!({"call": "font_collections"}));
    count_in(AC4, &answer["reply"], "font_collections")
}

fn show(side: &mut Side, k: usize) {
    let answer = side.call(json!({"call": "deep_show", "session": SESSION, "doc": doc_id(k), "document": bound_board(k)}));
    assert_eq!(answer["reply"]["outcome"], "presented", "{AC4}: board {k} is presented: {}", cut(&answer));
}

fn pictures(presented: &Value) -> BTreeMap<String, String> {
    let layers = presented["layers"].as_array().cloned().unwrap_or_default();
    layers
        .iter()
        .filter_map(|l| Some((l["doc"].as_str()?.to_string(), l["picture"].as_str()?.to_string())))
        .collect()
}

fn base_pictures() -> BTreeMap<String, String> {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tests/acceptance/2658/base.json");
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{AC4}: {} reads: {e}", path.display()));
    let base: Value = serde_json::from_str(&text).unwrap_or_else(|e| panic!("{AC4}: {} is JSON: {e}", path.display()));
    serde_json::from_value(base["ac4"]["pictures"].clone()).expect("base.json holds ac4's pictures by document")
}

#[test]
fn ac4_08f9c9a3_a_revision_presented_with_20_documents_on_its_panel_registers_the_bundled_faces_once_and_draws_the_merge_bases_pictures() {
    let home = Home::new("faces");
    let mut side = Side::open(&home);
    assert_eq!(side.line(world(&home, 0.0))["ok"], json!(true), "{AC4}: the world is taken");
    for k in 1..=DOCS {
        show(&mut side, k);
    }
    assert_eq!(side.line(world(&home, 1000.0))["ok"], json!(true), "{AC4}: the world with every reading moved is taken");
    let before = font_collections(&mut side);
    let answer = side.call(json!({"call": "presented", "doc": doc_id(DOCS)}));
    let made = font_collections(&mut side) - before;
    let drawn = pictures(&answer["presented"]);
    assert_eq!(
        drawn.len(),
        DOCS,
        "{AC4}: the revision presented after every reading moved draws each of the {DOCS} layers on its panel again: {}",
        cut(&answer)
    );
    let base = base_pictures();
    let differ: Vec<&String> = (drawn.iter()).filter(|(doc, picture)| base.get(*doc) != Some(*picture)).map(|(doc, _)| doc).collect();
    assert!(differ.is_empty(), "{AC4}: each layer's picture hashes as on the merge base (base.json); these differ: {differ:?}");
    assert!(
        made <= 1,
        "{AC4}: the revision presented with {DOCS} documents on its panel registered the bundled faces in {made} font collections; once is the bound"
    );
}
