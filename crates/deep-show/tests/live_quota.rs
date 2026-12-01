use std::io::{BufRead, BufReader, Lines, Write};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};

use serde_json::{json, Map, Value};

const LIVE_MSG_BYTES: usize = 4 << 20;
const LIVE_ITEMS: usize = 100_000;
const LIVE_DOCS: usize = 256;
const ITEMS_A_PATCH: usize = 25_000;

struct Side {
    evidence: std::path::PathBuf,
    child: Child,
    stdin: ChildStdin,
    lines: Lines<BufReader<ChildStdout>>,
}

impl Side {
    fn open(name: &str, docs: &[String]) -> Side {
        let evidence =
            std::env::temp_dir().join(format!("deep-show-1418-{name}-{}", std::process::id()));
        std::fs::create_dir_all(&evidence).expect("a folder");
        let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
            .arg("canvas")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .expect("deep-show starts");
        let stdin = child.stdin.take().expect("stdin");
        let lines = BufReader::new(child.stdout.take().expect("stdout")).lines();
        let mut side = Side {
            evidence: evidence.clone(),
            child,
            stdin,
            lines,
        };
        let on_panel: Map<String, Value> = docs
            .iter()
            .map(|d| {
                (
                    d.clone(),
                    json!({"panel": format!("p{}", d.to_ascii_lowercase())}),
                )
            })
            .collect();
        let panels: Map<String, Value> = docs
            .iter()
            .map(|d| {
                (
                    format!("p{}", d.to_ascii_lowercase()),
                    json!({"rect": [0, 0, 320, 200]}),
                )
            })
            .collect();
        let world = json!({"world": {"evidence": evidence, "record": {},
            "sessions": {"alpha": {"thread": "thread-alpha", "name": "alpha", "process": {"pid": 0, "start": 0}}},
            "panels": panels,
            "docs": on_panel}});
        assert_eq!(side.line(world)["ok"], json!(true), "the world is taken");
        side
    }
    fn line(&mut self, line: Value) -> Value {
        writeln!(self.stdin, "{line}").expect("written");
        serde_json::from_str(&self.lines.next().expect("an answer").expect("a line")).expect("JSON")
    }
    fn call(&mut self, call: Value) -> Value {
        self.line(json!({"call": call}))["reply"].take()
    }
    fn show(&mut self, doc: &str, items: Value) -> Value {
        self.call(
            json!({"call": "deep_show", "session": "alpha", "doc": doc, "document": board(items)}),
        )
    }
    fn patch(&mut self, doc: &str, n: usize, base: u64, reason: String, ops: Value) -> Value {
        let patch =
            json!({"patch": ulid(n), "doc": doc, "base": base, "reason": reason, "ops": ops});
        self.call(json!({"call": "deep_show", "session": "alpha", "doc": doc, "patch": patch}))
    }
}

impl Drop for Side {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
        let _ = std::fs::remove_dir_all(&self.evidence);
    }
}

fn ulid(n: usize) -> String {
    format!("01JB1418{n:018}")
}

fn board(items: Value) -> Value {
    json!({"format": 1, "profile": "board", "title": "Probe", "description": "A probe.", "size": [320, 200], "items": items})
}

fn rect(id: &str) -> Value {
    json!({"id": id, "kind": "rect@1", "name": "R", "order": "a0", "params": {"box": [0, 0, 4, 4], "paint": {"fill": {"role": "ink"}}}})
}

fn creates(from: usize, to: usize) -> Value {
    Value::Array(
        (from..to)
            .map(|k| json!({"op": "create", "item": rect(&format!("q.{k}"))}))
            .collect(),
    )
}

fn issue<'a>(reply: &'a Value, code: &str) -> Option<&'a Value> {
    reply["issues"]
        .as_array()?
        .iter()
        .find(|i| i["code"] == code)
}

fn refused_without_a_wait(reply: &Value, code: &str, path: &str) {
    assert_eq!(reply["outcome"], json!("refused"), "{}", short(reply));
    let found = issue(reply, code).unwrap_or_else(|| panic!("no {code}: {}", short(reply)));
    assert_eq!(found["path"], json!(path), "{}", short(reply));
    assert!(
        found.get("retry_after_ms").is_none() && reply.get("retry_after_ms").is_none(),
        "a cap that time doesn't refill names no wait: {}",
        short(reply)
    );
}

fn short(reply: &Value) -> String {
    reply.to_string().chars().take(600).collect()
}

#[test]
fn a_live_writers_message_past_the_default_bytes_is_too_large() {
    let doc = ulid(1);
    let mut side = Side::open("bytes", std::slice::from_ref(&doc));
    assert_eq!(
        side.show(&doc, json!({"one": rect("one")}))["rev"],
        json!(1)
    );
    let set =
        json!([{"op": "set", "id": "one", "path": "items/one/params/box", "value": [8, 0, 4, 4]}]);
    let fits = side.patch(&doc, 2, 1, "x".repeat(LIVE_MSG_BYTES - 4096), set.clone());
    assert_eq!(fits["outcome"], json!("applied"), "{}", short(&fits));
    let past = side.patch(&doc, 3, 2, "x".repeat(LIVE_MSG_BYTES + 1), set);
    refused_without_a_wait(&past, "too_large", "patch");
}

#[test]
fn a_live_writers_layer_past_the_default_items_is_over_quota_with_no_wait() {
    let doc = ulid(1);
    let mut side = Side::open("items", std::slice::from_ref(&doc));
    assert_eq!(
        side.show(&doc, json!({"one": rect("one")}))["rev"],
        json!(1)
    );
    let mut rev = 1;
    let mut made = 1;
    let mut n = 2;
    while made < LIVE_ITEMS {
        let to = (made + ITEMS_A_PATCH).min(LIVE_ITEMS);
        let r = side.patch(&doc, n, rev, "fill".into(), creates(made, to));
        assert_eq!(
            r["outcome"],
            json!("applied"),
            "the layer up to its quota applies: {}",
            short(&r)
        );
        rev = r["rev"].as_u64().expect("a revision");
        made = to;
        n += 1;
    }
    let past = side.patch(
        &doc,
        n,
        rev,
        "one more".into(),
        creates(LIVE_ITEMS, LIVE_ITEMS + 1),
    );
    refused_without_a_wait(&past, "over_quota", "items");
}

#[test]
fn a_live_writer_past_the_default_documents_is_over_quota_with_no_wait() {
    let docs: Vec<String> = (1..=LIVE_DOCS + 1).map(ulid).collect();
    let mut side = Side::open("docs", &docs);
    for doc in &docs[..LIVE_DOCS] {
        let r = side.show(doc, json!({"one": rect("one")}));
        assert_eq!(
            r["outcome"],
            json!("presented"),
            "{doc} within the quota is presented: {}",
            short(&r)
        );
    }
    let past = side.show(&docs[LIVE_DOCS], json!({"one": rect("one")}));
    assert_eq!(past["outcome"], json!("refused"), "{}", short(&past));
    let found =
        issue(&past, "over_quota").unwrap_or_else(|| panic!("no over_quota: {}", short(&past)));
    assert_eq!(found["path"], json!("doc"), "{}", short(&past));
    assert!(
        found.get("retry_after_ms").is_none() && past.get("retry_after_ms").is_none(),
        "{}",
        short(&past)
    );
}
