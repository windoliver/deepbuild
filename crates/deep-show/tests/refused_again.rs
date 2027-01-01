mod common;

use common::{Side, Store};
use serde_json::{json, Value};

const DOC: &str = "01JB1790D00000000000000041";
const OTHER: &str = "01JB1790D00000000000000042";

fn world(evidence: &Store, height: u32, quotas: Value) -> Value {
    json!({"evidence": evidence.0, "record": {}, "packs": [], "quotas": quotas,
        "sessions": {"alpha": {"thread": "thread-alpha", "name": "alpha", "process": {"pid": 0, "start": 0}}},
        "panels": {"main": {"rect": [0, 0, 320, height]}},
        "docs": {DOC: {"panel": "main"}, OTHER: {"panel": "main"}}})
}

fn board(image: &str) -> Value {
    let license = json!({"id": "cc0", "terms": "CC0 1.0", "shareable": true, "credit": "a #1790 test fixture"});
    json!({"format": 1, "profile": "board", "title": "Probe", "description": "A probe.", "size": [320, 200],
        "assets": {"image": {"sha256": image.repeat(64), "license": license}},
        "items": {"card": {"id": "card", "kind": "rect@1", "name": "card", "order": "a0",
            "params": {"box": [0, 0, 40, 40], "paint": {"fill": {"role": "ink"}}}}}})
}

fn shown(document: Value) -> Value {
    json!({"call": {"call": "deep_show", "session": "alpha", "doc": DOC, "document": document}})
}

fn set(patch: &str, base: u64, path: &str, value: Value) -> Value {
    json!({"call": {"call": "deep_show", "session": "alpha", "doc": DOC, "patch": {
        "patch": patch, "doc": DOC, "base": base, "reason": "a test",
        "ops": [{"op": "set", "id": "card", "path": format!("items/card/{path}"), "value": value}]}}})
}

fn read(side: &mut Side) -> [Value; 2] {
    let reply = side.line(json!({"call": {"call": "read", "doc": DOC}}))["reply"].take();
    assert!(reply["rev"].is_u64(), "{reply}");
    [reply["rev"].clone(), reply["hash"].clone()]
}

fn is_played_again_as_it_was_answered(
    side: &mut Side,
    call: Value,
    code: &str,
    base: u64,
    change_the_world: impl FnOnce(&mut Side),
) {
    let refused = side.line(call)["reply"].take();
    assert_eq!(refused["outcome"], "refused", "{refused}");
    let found = [&refused["code"], &refused["issues"][0]["code"]];
    assert!(found.contains(&&json!(code)), "{refused}");
    let widened = set(
        "01JB1790P00000000000000082",
        base,
        "params/box",
        json!([0, 0, 50, 40]),
    );
    let applied = side.line(widened);
    assert_eq!(applied["reply"]["outcome"], "applied", "{applied}");

    let recorded = read(side);
    change_the_world(side);
    assert_eq!(read(side), recorded);
}

fn is_presented(side: &mut Side, document: Value) {
    let first = side.line(shown(document));
    assert_eq!(first["reply"]["outcome"], "presented", "{first}");
}

#[test]
fn a_show_refused_for_a_missing_terminal_recording_stays_refused_and_keeps_its_number_when_played_again() {
    let recording = format!(
        "{}\n{}\n",
        json!({"cols": 20, "rows": 4}),
        json!({"at": 352_800_000, "text": "step 1\r\n"})
    );
    let colors = [
        "black", "red", "green", "yellow", "blue", "magenta", "cyan", "white",
    ];
    let ansi: Vec<String> = ["term_", "term_bright_"]
        .iter()
        .flat_map(|set| colors.map(|color| format!("{set}{color}")))
        .collect();
    let naming = |sha: &str| {
        let mut played = board("a");
        played["transport"] = json!({"span": "3s", "frame_rate": [30, 1]});
        played["requires"] = json!({"modules": {"cells": "^1"}});
        played["assets"]["recording"] = json!({"sha256": sha, "license": played["assets"]["image"]["license"]});
        played["items"]["run"] = json!({"id": "run", "kind": "cells@1", "name": "Test run", "order": "a1", "at": {"pos": [16, 16, 0]},
            "params": {"size": {"cols": 20, "rows": 4, "cell": [8, 16]},
                "font": {"family": "mono", "size": 13, "fallback": [], "ligatures": false},
                "palette": {"fg": "ink", "bg": "ground", "ansi": ansi, "truecolor": true},
                "play": {"asset": sha, "start": "0s", "in": 0, "rate": [1, 1]}}});
        played
    };

    let evidence = Store::new("1790-refused-again");
    let sha = common::put(&evidence.0, recording.as_bytes());
    std::fs::remove_file(evidence.0.join(&sha[..2]).join(&sha[2..])).expect("the file goes");
    let mut side = Side::open(world(&evidence, 200, json!({})));
    is_presented(&mut side, board("a"));
    is_played_again_as_it_was_answered(&mut side, shown(naming(&sha)), "unknown_asset", 1, |side| {
        common::put(&evidence.0, recording.as_bytes());
        side.takes(world(&evidence, 240, json!({})));
    });
}

#[test]
fn a_patch_over_its_writers_quota_stays_refused_when_played_again_under_a_larger_one() {
    let evidence = Store::new("1790-refused-patch");
    let quota = |bytes: u64| json!({"alpha": {"msg_bytes": bytes}});
    let mut side = Side::open(world(&evidence, 200, quota(400)));
    is_presented(&mut side, board("a"));
    let renamed = set(
        "01JB1790P00000000000000081",
        1,
        "name",
        json!("card ".repeat(100)),
    );
    is_played_again_as_it_was_answered(&mut side, renamed, "too_large", 1, |side| {
        side.takes(world(&evidence, 200, quota(4000)));
    });
}

#[test]
fn a_show_over_its_writers_quota_stays_refused_on_a_document_the_world_stores() {
    let evidence = Store::new("1790-refused-stored");
    let mut stored = board("a");
    stored["items"] = json!({});
    stored["layers"] =
        json!({"alpha-main": {"writer": "agent:thread-alpha", "title": "Alpha", "order": "a0"}});
    let holding = |bytes: u64| {
        let mut world = world(&evidence, 200, json!({"alpha": {"msg_bytes": bytes}}));
        world["docs"][DOC]["document"] = stored.clone();
        world
    };
    let mut side = Side::open(holding(1000));
    is_presented(&mut side, board("a"));
    let mut long = board("a");
    long["description"] = json!("A probe. ".repeat(200));
    is_played_again_as_it_was_answered(&mut side, shown(long), "too_large", 1, |side| {
        side.takes(holding(10_000));
    });
}

#[test]
fn a_revision_whose_diagnostic_mode_was_refused_is_still_there_when_played_again() {
    let evidence = Store::new("1790-refused-mode");
    let mut side = Side::open(world(&evidence, 200, json!({})));
    is_presented(&mut side, board("a"));
    let mut in_normals = shown(board("b"));
    in_normals["call"]["mode"] = json!("normals");
    is_played_again_as_it_was_answered(&mut side, in_normals, "out_of_range", 2, |side| {
        side.takes(world(&evidence, 240, json!({})));
    });
}

#[test]
fn a_refused_shows_look_dresses_no_other_document_when_played_again() {
    let evidence = Store::new("1790-refused-look");
    let mut look = deep_canvas_marks::look::shipped("clean").expect("the clean look");
    look["palette"]["graphite"] = json!("#301040");
    let look = serde_json::to_vec(&look).expect("a look serializes");
    let sha = common::put(&evidence.0, &look);
    std::fs::remove_file(evidence.0.join(&sha[..2]).join(&sha[2..])).expect("the look goes");
    let pixels = |side: &mut Side| {
        let eval = json!({"call": {"call": "eval", "doc": DOC, "t": 0, "pixels": true}});
        let reply = side.line(eval)["reply"].take();
        assert!(reply["snapshots"][0]["sha256"].is_string(), "{reply}");
        reply["snapshots"][0]["sha256"].clone()
    };
    let mut side = Side::open(world(&evidence, 200, json!({})));
    is_presented(&mut side, board("a"));
    let mut dressed = board("a");
    dressed["look"] = json!({"asset": "purple@1"});
    dressed["assets"]["purple"] =
        json!({"sha256": sha, "license": dressed["assets"]["image"]["license"]});
    let mut other = shown(dressed);
    other["call"]["doc"] = json!(OTHER);
    let refused = side.line(other)["reply"].take();
    assert_eq!(refused["issues"][0]["code"], "asset_missing", "{refused}");
    let before = pixels(&mut side);

    common::put(&evidence.0, &look);
    side.takes(world(&evidence, 200, json!({"alpha": {"docs": 9}})));
    assert_eq!(pixels(&mut side), before);
}
