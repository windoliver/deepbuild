//! The gallery deep_kinds serves (#412): every example an agent is shown presents through deep_show
//! with no error, so copying one never starts from a refusal. Drives `deep-show run` as the
//! acceptance tests do.
mod common;

use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};

use serde_json::{json, Value};
use sha2::Digest as _;

const DOC: &str = "01JB412G0000000000000000001";

fn gallery() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("gallery")
}

fn read(file: &str) -> Vec<u8> {
    std::fs::read(gallery().join(file)).unwrap_or_else(|e| panic!("{file}: {e}"))
}

fn index() -> Value {
    serde_json::from_slice(&read("gallery.json")).expect("JSON")
}

static SHOWN: AtomicUsize = AtomicUsize::new(0);

fn show(document: Value) -> Value {
    let evidence = common::temp(&format!(
        "gallery-{}",
        SHOWN.fetch_add(1, Ordering::Relaxed)
    ));
    // #548: the programs the gallery's logic examples run, in the evidence store by their bytes' hash.
    for f in std::fs::read_dir(gallery()).expect("the gallery").flatten() {
        let name = f.file_name().to_string_lossy().into_owned();
        if [
            ".wasm",
            ".png",
            ".bin",
            ".stg",
            ".tmr",
            ".wav",
            ".words.json",
        ]
        .iter()
        .any(|e| name.ends_with(e))
        {
            let bytes = std::fs::read(f.path()).expect("a program");
            common::put(&evidence, &bytes);
        }
    }
    let scenario = json!({
        "evidence": evidence,
        "sessions": common::alpha(),
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 4100, "ppid": 1, "start": 1000}],
        "panels": {"p1": {"rect": [0, 0, 1280, 800]}},
        "docs": {DOC: {"panel": "p1"}},
        "calls": [{"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document, "include": ["issues"]}],
    });
    let answer = common::run(&scenario);
    let _ = std::fs::remove_dir_all(&evidence);
    assert_eq!(answer["ok"], json!(true), "{answer}");
    answer["replies"][0].clone()
}

#[test]
fn every_gallery_example_presents_with_no_error() {
    let index = index();
    let examples = index["examples"].as_array().expect("examples");
    assert!(!examples.is_empty());
    for example in examples {
        let file = example["file"].as_str().expect("a file");
        let shown = show(serde_json::from_slice(&read(file)).expect("JSON"));
        let errors: Vec<&Value> = shown["issues"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|i| i["severity"] == json!("error"))
            .collect();
        assert!(errors.is_empty(), "{file} has no error: {errors:?}");
        assert_eq!(shown["outcome"], json!("presented"), "{file}: {shown}");
    }
}

#[test]
fn the_first_listing_page_names_every_installed_guide_and_read_answers_each() {
    let index = index();
    let names: Vec<&str> = index["guides"]
        .as_array()
        .expect("guides")
        .iter()
        .filter_map(|g| g["name"].as_str())
        .collect();
    assert!(names.contains(&"lesson"));
    let mut calls = vec![json!({"call": "deep_kinds", "op": "list"})];
    calls.extend(
        names
            .iter()
            .map(|n| json!({"call": "deep_kinds", "op": "read", "guide": n})),
    );
    let evidence = common::temp("guides");
    let scenario = json!({
        "evidence": evidence,
        "sessions": common::alpha(),
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 4100, "ppid": 1, "start": 1000}],
        "panels": {"p1": {"rect": [0, 0, 1280, 800]}},
        "docs": {},
        "calls": calls,
    });
    let answer = common::run(&scenario);
    let _ = std::fs::remove_dir_all(&evidence);
    let replies = answer["replies"].as_array().expect("replies");
    let listed: Vec<&str> = replies[0]["guides"]
        .as_array()
        .unwrap_or_else(|| panic!("the first page lists the guides: {}", replies[0]))
        .iter()
        .filter_map(|g| g["name"].as_str())
        .collect();
    assert_eq!(listed, names);
    for (name, reply) in names.iter().zip(&replies[1..]) {
        let text = reply["text"].as_str().unwrap_or_default();
        assert!(!text.is_empty(), "read answers guide {name}: {reply}");
    }
}

#[test]
fn a_rough_book_request_leads_to_a_readable_guide_without_inventing_a_hit() {
    let evidence = common::temp("search");
    let calls = [
        "interactive book",
        "energy lesson",
        "pop-up book",
        "i need a little book to teach my class about energy",
    ]
    .map(|query| json!({"call": "deep_kinds", "op": "search", "query": query}));
    let answer = common::run(&json!({"evidence": evidence, "calls": calls}));
    let _ = std::fs::remove_dir_all(evidence);
    let replies = &answer["replies"];
    for i in 0..3 {
        assert_eq!(replies[i]["hits"][0]["name"], "lesson", "{}", calls[i]);
    }
    let miss = &replies[3];
    assert_eq!(miss["code"], "no_match");
    assert_eq!(miss["hits"], json!([]));
    assert!(miss["guides"]
        .as_array()
        .unwrap()
        .iter()
        .any(|g| g["name"] == "lesson"));
}

#[test]
fn an_agent_can_present_a_gallery_example_by_hash_and_an_unknown_hash_never_draws() {
    let index = index();
    let lamp = index["examples"]
        .as_array()
        .unwrap()
        .iter()
        .find(|e| e["file"] == "product-reveal.json")
        .unwrap();
    let shown = show(json!({"example": lamp["hash"]}));
    assert_eq!(shown["outcome"], "presented", "{shown}");
    assert_eq!(
        show(json!({"example": "0".repeat(64)}))["outcome"],
        "refused"
    );
}

#[test]
fn the_illustrated_book_has_a_cover_an_experiment_and_a_camera_tour() {
    let index = index();
    let book = index["examples"]
        .as_array()
        .unwrap()
        .iter()
        .find(|e| e["words"].as_array().unwrap().contains(&json!("book")))
        .expect("book starter");
    let bytes = read(book["file"].as_str().unwrap());
    let doc: Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(book["hash"], format!("{:x}", sha2::Sha256::digest(&bytes)));
    assert_eq!(doc["controls"]["drop"]["kind"], "slider");
    assert_eq!(doc["controls"]["predict"]["kind"], "choice");
    assert!(doc["shots"].as_object().unwrap().len() >= 5);
    assert_eq!(
        show(json!({"example": book["hash"]}))["outcome"],
        "presented"
    );
}
