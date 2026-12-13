use std::io::{BufRead, BufReader, Lines, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};

use serde_json::{json, Value};

const READING: &str = "reading:01JB4213R00000000000000001";
const BOUND: &str = "01JB4213B00000000000000001";
const OTHER: &str = "01JB4213C00000000000000001";

struct Side {
    evidence: PathBuf,
    child: Child,
    stdin: ChildStdin,
    lines: Lines<BufReader<ChildStdout>>,
}

impl Side {
    fn open() -> Side {
        let folder = format!("deep-show-4213-{}", std::process::id());
        let evidence = std::env::temp_dir().join(folder);
        std::fs::create_dir_all(&evidence).expect("a folder");
        let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
            .arg("canvas")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .expect("deep-show starts");
        let stdin = child.stdin.take().expect("stdin");
        let lines = BufReader::new(child.stdout.take().expect("stdout")).lines();
        Side {
            evidence,
            child,
            stdin,
            lines,
        }
    }

    fn line(&mut self, line: Value) -> Value {
        writeln!(self.stdin, "{line}").expect("written");
        let answer = self.lines.next().expect("an answer").expect("a line");
        serde_json::from_str(&answer).expect("JSON")
    }

    fn reads(&mut self, reading: f64) {
        let world = json!({"world": {"evidence": self.evidence,
            "record": {READING: {"session": null, "value": reading}},
            "sessions": {"alpha": {"thread": "thread-alpha", "name": "alpha",
                "process": {"pid": 0, "start": 0}}},
            "panels": {"main": {"rect": [0, 0, 320, 200]}},
            "docs": {BOUND: {"panel": "main"}, OTHER: {"panel": "main"}}}});
        assert_eq!(self.line(world)["ok"], json!(true), "the world is taken");
    }

    fn shows(&mut self, doc: &str, document: Value) -> Value {
        let call =
            json!({"call": "deep_show", "session": "alpha", "doc": doc, "document": document});
        let answer = self.line(json!({"call": call}));
        assert_eq!(answer["reply"]["outcome"], "presented", "{answer}");
        answer
    }

    fn bound_picture_once_other_shows(&mut self, title: &str) -> Value {
        let mut answer = self.shows(OTHER, board(title, None));
        let layers = answer["presented"]["layers"].as_array_mut();
        let bound = layers.and_then(|l| l.iter_mut().find(|l| l["doc"] == BOUND));
        bound.expect("the bound document's layer")["picture"].take()
    }
}

impl Drop for Side {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
        let _ = std::fs::remove_dir_all(&self.evidence);
    }
}

fn board(title: &str, source: Option<&str>) -> Value {
    let text = json!({"text": title, "font": "body", "size": 13, "box": {"w": 120, "h": 20}});
    let count = json!({"id": "count", "kind": "text@1", "name": "Count", "order": "a0",
        "params": text, "at": {"pos": [32, 72, 0]}});
    let mut doc = json!({"format": 1, "profile": "board", "title": title,
        "description": format!("{title}, a board a test shows."), "size": [320, 200],
        "items": {"count": count}});
    if let Some(source) = source {
        let params = &mut doc["items"]["count"]["params"];
        params["text"] = json!("");
        params["numerals"] = json!("tabular");
        params["widest"] = json!("999,999");
        doc["bound_values"] =
            json!({"count-value": {"target": "items/count/params/text", "source": source}});
    }
    doc
}

#[test]
fn a_layer_whose_bound_reading_changed_is_drawn_again_when_another_document_is_presented() {
    let mut side = Side::open();
    side.reads(1.0);
    side.shows(BOUND, board("Bound", Some(READING)));
    let before = side.bound_picture_once_other_shows("Other early");
    side.reads(2.0);
    let after = side.bound_picture_once_other_shows("Other later");
    assert!(
        before.is_string(),
        "the bound document's layer has a picture: {before}"
    );
    assert_ne!(
        before, after,
        "the bound document's picture is drawn again once the reading it binds changed"
    );
}
