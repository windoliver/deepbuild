use std::io::{BufRead, BufReader, Lines, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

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
    fn open(name: &str) -> Side {
        let folder = format!("deep-show-{name}-{}", std::process::id());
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

    fn keep_look(&self, moss: &str) -> String {
        let mut look = deep_canvas_marks::look::shipped("clean").expect("the clean look");
        look["palette"]["moss"] = json!(moss);
        look["roles"]["moss"] = json!("moss");
        let bytes = look.to_string();
        let hash = Sha256::digest(&bytes);
        let sha: String = hash.iter().map(|b| format!("{b:02x}")).collect();
        let folder = self.evidence.join(&sha[..2]);
        std::fs::create_dir_all(&folder).expect("the store's folder");
        std::fs::write(folder.join(&sha[2..]), bytes).expect("the look is kept");
        sha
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

fn block_of_moss(look: &str) -> Value {
    let license = json!({"id": "Apache-2.0", "terms": "Apache License, version 2.0.",
        "shareable": true, "credit": "Made by deep-show's tests."});
    json!({"format": 1, "profile": "board", "title": "Moss",
        "description": "A block in a role its own look colors.", "size": [320, 200],
        "look": {"asset": "mossy@1"}, "assets": {"mossy": {"sha256": look, "license": license}},
        "items": {"block": {"id": "block", "kind": "rect@1", "name": "Block", "order": "a0",
            "params": {"box": [40, 40, 120, 80], "paint": {"fill": {"role": "moss"}}}}}})
}

fn picture_sent<'a>(answer: &'a Value, doc: &str) -> Option<&'a str> {
    let layers = answer["presented"]["layers"].as_array()?;
    layers.iter().find(|l| l["doc"] == doc)?["picture"].as_str()
}

#[test]
fn a_layer_keeps_its_own_documents_colors_once_another_document_is_shown_and_once_it_is_patched() {
    let mut side = Side::open("5728");
    side.reads(1.0);
    let looks = ["#e0c060", "#60c0e0"].map(|moss| side.keep_look(moss));
    let [first, other] = [(BOUND, &looks[0]), (OTHER, &looks[1])].map(|(doc, look)| {
        let answer = side.shows(doc, block_of_moss(look));
        let sent = [BOUND, OTHER].map(|doc| picture_sent(&answer, doc).map(str::to_string));
        (answer["reply"]["rev"].clone(), sent)
    });
    let (rev, [Some(picture), None]) = first else {
        panic!("the first document's layer alone has a picture: {first:?}");
    };
    let (_, [sent_again, Some(others)]) = other else {
        panic!("the other document's layer has a picture: {other:?}");
    };
    assert_ne!(picture, others, "the two looks color the block apart");
    assert!(
        sent_again.is_none_or(|p| p == picture),
        "another document's look leaves the first one's picture as it was"
    );
    let patch = json!({"patch": "01JB5728P00000000000000001", "doc": BOUND, "base": rev,
        "reason": "a name", "ops": [{"op": "set", "id": "block", "path": "items/block/name", "value": "Moss"}]});
    let call = json!({"call": "deep_show", "session": "alpha", "doc": BOUND, "patch": patch});
    let patched = side.line(json!({"call": call}));
    assert_eq!(patched["reply"]["outcome"], "applied", "{patched}");
    assert_eq!(
        picture_sent(&patched, BOUND),
        Some(picture.as_str()),
        "{patched}"
    );
}

#[test]
fn a_layer_whose_bound_reading_changed_is_drawn_again_when_another_document_is_presented() {
    let mut side = Side::open("4213");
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
