//! #509: a time that names a narration line (`@l1.end`) resolves only once the line's words are
//! baked. Before that the document is refused naming what the line waits on, the words bake and
//! the PCM's hash, rather than a bare `bad_time`; with the words record attached it is presented
//! and the key sits at the line's last word's end. Drives `deep-show run` as the acceptance tests do.
mod common;

use std::path::Path;

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const FLICKS: i64 = 705_600_000;
const RATE: usize = 48_000;
const DOC: &str = "01JB509T0000000000000000001";

/// A film whose one line, at 0.2 s, plays the take, and whose channel key sits at `@l1.end`.
fn film(asset: &str, attached: &[String]) -> Value {
    let license =
        json!({"id": "CC0-1.0", "shareable": true, "credit": "A tone for deep-show's tests."});
    json!({"format": 1, "id": "film", "profile": "film", "title": "A line's end", "description": "A film whose key sits at a narration line's end.",
        "size": [320, 180], "camera": "cam", "transport": {"frame_rate": [24, 1], "span": "1s", "sample_rate": RATE},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0", "params": {"projection": "orthographic", "target": [160, 90, 0], "view_width": 320}},
            "mover": {"id": "mover", "kind": "rect@1", "name": "Mover", "order": "a1", "params": {"box": [0, 60, 40, 40], "paint": {"fill": {"role": "accent"}}}},
        },
        "channels": {"slide": {"target": "items/mover/params/box/0", "type": "f32",
            "keys": {"k0": {"t": "0s", "value": 0, "interp": "linear"}, "k1": {"t": "@l1.end", "value": 100, "interp": "linear"}}}},
        "assets": {"voice": {"sha256": asset, "license": license.clone(), "attached": attached}},
        "script": {"narrator": {"name": "A tone", "license": license}, "lines": {"l1": {"t": "0.2s", "text": "one two", "recording": {"asset": "voice"}}},
            "captions": {"profile": "netflix-en-adult"}}})
}

/// `deep-show run` on the film presented from your shell, then `calls`: every reply.
fn run(root: &Path, document: Value, calls: Vec<Value>) -> Vec<Value> {
    let mut all = vec![
        json!({"call": "deep show", "peer": {"pid": 3002, "start": 3000}, "doc": DOC, "document": document, "include": ["issues"]}),
    ];
    all.extend(calls);
    let scenario = json!({
        "evidence": root.join("evidence"), "sessions": {},
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 3000, "ppid": 1, "start": 100}, {"pid": 3001, "ppid": 3000, "start": 110}, {"pid": 3002, "ppid": 3001, "start": 3000}],
        "panels": {"p": {"rect": [0, 0, 640, 360]}}, "docs": {DOC: {"panel": "p"}}, "calls": all,
    });
    let answer = common::run(&scenario);
    assert_eq!(answer["ok"], json!(true), "{answer}");
    answer["replies"].as_array().expect("replies").clone()
}

#[test]
fn a_time_naming_an_unbaked_line_is_refused_naming_the_words_bake_and_resolves_once_baked() {
    let root = common::root("spoken-times");
    let evidence = root.join("evidence");
    let (wav, pcm) = common::tone(0.2);
    let asset = common::put(&evidence, &wav);
    let pcm_sha = format!("{:x}", Sha256::digest(&pcm));

    let unbaked = run(&root, film(&asset, &[]), vec![]);
    let issues = unbaked[0]["issues"].as_array().cloned().unwrap_or_default();
    let waits = issues
        .iter()
        .find(|i| i["code"] == "narration.words_unbaked");
    assert_ne!(unbaked[0]["outcome"], json!("presented"), "{}", unbaked[0]);
    let waits = waits.unwrap_or_else(|| {
        panic!(
            "the refusal names the words bake the line waits on: {}",
            unbaked[0]
        )
    });
    assert_eq!(waits["ids"], json!(["l1"]), "{waits}");
    assert_eq!(
        (&waits["actual"]["job"], &waits["actual"]["pcm_sha256"]),
        (&json!("bake.words"), &json!(pcm_sha)),
        "{waits}"
    );

    let record = json!({"kind": "bake.words", "analyzer": "charsiu-aligner@1.0.0", "weights": [], "pcm_sha256": pcm_sha, "frame": FLICKS / 100,
        "words": [{"text": "one", "start": FLICKS / 20, "end": FLICKS / 5, "phonemes": []}, {"text": "two", "start": FLICKS / 4, "end": 2 * FLICKS / 5, "phonemes": []}]});
    let words = common::put(&evidence, record.to_string().as_bytes());
    let baked = run(
        &root,
        film(&asset, &[words]),
        vec![json!({"call": "time", "doc": DOC, "text": "@l1.end"})],
    );
    let _ = std::fs::remove_dir_all(&root);
    assert_eq!(baked[0]["outcome"], json!("presented"), "{}", baked[0]);
    assert_eq!(
        baked[1]["t"],
        json!(FLICKS / 5 + 2 * FLICKS / 5),
        "@l1.end is 0.2 s plus the last word's end: {}",
        baked[1]
    );
}

#[test]
fn a_take_that_lists_only_its_face_track_still_waits_on_its_words_bake() {
    let root = common::root("spoken-times-tracked");
    let evidence = root.join("evidence");
    let (wav, pcm) = common::tone(0.2);
    let asset = common::put(&evidence, &wav);
    let track = json!({"kind": "face.track", "model": "m@1.0.0", "weights": "0".repeat(64), "asset_sha256": asset, "rate": [24, 1], "open": [0.0], "found": [true]});
    let track = common::put(&evidence, track.to_string().as_bytes());

    let tracked = run(&root, film(&asset, &[track]), vec![]);
    let _ = std::fs::remove_dir_all(&root);
    let issues = tracked[0]["issues"].as_array().cloned().unwrap_or_default();
    let codes: Vec<&str> = issues.iter().filter_map(|i| i["code"].as_str()).collect();
    assert!(codes.contains(&"narration.words_unbaked"), "{}", tracked[0]);
    assert!(!codes.contains(&"record_of_another_kind"), "{}", tracked[0]);
    let waits = issues
        .iter()
        .find(|i| i["code"] == "narration.words_unbaked")
        .expect("the line waits");
    assert_eq!(
        waits["actual"]["pcm_sha256"],
        json!(format!("{:x}", Sha256::digest(&pcm))),
        "{waits}"
    );
}
