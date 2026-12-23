mod common;

use std::path::Path;

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const FLICKS: i64 = 705_600_000;
const RATE: usize = 48_000;
const DOC: &str = "01JB511R0000000000000000001";

fn film(asset: &str, attached: &[&String]) -> Value {
    let license =
        json!({"id": "CC0-1.0", "shareable": true, "credit": "A tone for deep-show's tests."});
    json!({"format": 1, "id": "film", "profile": "film", "title": "A take and its records", "description": "A film whose strip plays a take that lists its records.",
        "size": [320, 180], "camera": "cam", "requires": {"modules": {"media": "^1"}}, "transport": {"frame_rate": [24, 1], "span": "2s", "sample_rate": RATE},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0", "params": {"projection": "orthographic", "target": [160, 90, 0], "view_width": 320}},
            "mover": {"id": "mover", "kind": "rect@1", "name": "Mover", "order": "a1", "params": {"box": [0, 60, 40, 40], "paint": {"fill": {"role": "accent"}}}},
        },
        "assets": {"voice": {"sha256": asset, "license": license.clone(), "attached": attached}},
        "strips": {"presenter": {"track": 1, "src": asset, "start": "1s", "in": FLICKS / 4, "out": FLICKS / 2, "rate": [1, 2]}},
        "script": {"narrator": {"name": "A tone", "license": license}, "lines": {"l1": {"t": "0.2s", "text": "one two", "recording": {"asset": "voice"}}},
            "captions": {"profile": "netflix-en-adult"}}})
}

fn replies(root: &Path, document: Value, paths: &[String]) -> Vec<Value> {
    let scenario = json!({
        "evidence": root.join("evidence"), "sessions": {},
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 3000, "ppid": 1, "start": 100}, {"pid": 3001, "ppid": 3000, "start": 110}, {"pid": 3002, "ppid": 3001, "start": 3000}],
        "panels": {"p": {"rect": [0, 0, 640, 360]}}, "docs": {DOC: {"panel": "p"}},
        "calls": [
            {"call": "deep show", "peer": {"pid": 3002, "start": 3000}, "doc": DOC, "document": document, "include": ["issues"]},
            {"call": "deep_query", "plugin": {"id": "deepbuild/lipsync", "docs": [DOC]}, "doc": DOC, "paths": paths},
        ],
    });
    let answer = common::run(&scenario);
    assert_eq!(answer["ok"], json!(true), "{answer}");
    answer["replies"].as_array().expect("replies").clone()
}

#[test]
fn a_query_reads_what_a_strip_plays_a_lines_words_and_only_the_records_an_asset_lists() {
    let root = common::root("media-reads");
    let evidence = root.join("evidence");
    let (wav, pcm) = common::tone(0.2);
    let asset = common::put(&evidence, &wav);
    let words_record = json!({"kind": "bake.words", "analyzer": "charsiu-aligner@1.0.0", "weights": [], "pcm_sha256": format!("{:x}", Sha256::digest(&pcm)), "frame": FLICKS / 100,
        "words": [{"text": "one", "start": FLICKS / 20, "end": FLICKS / 5, "phonemes": []}, {"text": "two", "start": FLICKS / 4, "end": 2 * FLICKS / 5, "phonemes": []}]});
    let track_record = json!({"kind": "face.track", "model": "m@1.0.0", "weights": "0".repeat(64), "asset_sha256": asset, "rate": [24, 1], "open": [0.0, 0.5], "found": [true, true]});
    let words = common::put(&evidence, words_record.to_string().as_bytes());
    let track = common::put(&evidence, track_record.to_string().as_bytes());
    let unlisted = common::put(
        &evidence,
        json!({"kind": "face.track", "model": "m@2.0.0"})
            .to_string()
            .as_bytes(),
    );

    let plays = "strips/presenter/plays".to_string();
    let spoken = "script/lines/l1/words".to_string();
    let listed = format!("records/{track}");
    let stored_only = format!("records/{unlisted}");
    let not_video = "items/mover/plays".to_string();
    let no_line = "script/lines/l2/words".to_string();
    let paths = [
        plays.clone(),
        spoken.clone(),
        listed.clone(),
        stored_only.clone(),
        not_video.clone(),
        no_line.clone(),
    ];
    let got = replies(&root, film(&asset, &[&words, &track]), &paths);
    let _ = std::fs::remove_dir_all(&root);
    assert_eq!(got[0]["outcome"], json!("presented"), "{}", got[0]);
    let read = &got[1];

    assert_eq!(
        read["values"][&plays],
        json!([{"asset": asset, "start": FLICKS, "in": FLICKS / 4, "rate": [1, 2], "attached": [words, track]}]),
        "{read}"
    );
    let line = FLICKS / 5;
    assert_eq!(
        read["values"][&spoken],
        json!([[
            {"word": "l1.word:one#1", "start": line + FLICKS / 20, "end": line + FLICKS / 5},
            {"word": "l1.word:two#1", "start": line + FLICKS / 4, "end": line + 2 * FLICKS / 5},
        ]]),
        "{read}"
    );
    assert_eq!(read["values"][&listed], json!([track_record]), "{read}");
    for path in [&plays, &spoken, &listed] {
        let key = read["keys"][path][0].as_str().unwrap_or_default();
        assert!(
            key.len() == 32 && key.bytes().all(|b| b.is_ascii_hexdigit()),
            "{path} has a content key: {read}"
        );
    }
    let unresolved: Vec<&str> = read["unresolved"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|u| u["code"] == "ref_unresolved")
        .filter_map(|u| u["path"].as_str())
        .collect();
    for path in [&stored_only, &not_video, &no_line] {
        assert_eq!(read["values"][path], json!([null]), "{path}: {read}");
        assert!(
            unresolved.contains(&path.as_str()),
            "{path} is ref_unresolved: {read}"
        );
    }
}
