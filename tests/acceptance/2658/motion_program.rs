use serde_json::{json, Value};

include!("common.rs");
include!("run.rs");

const AC2: &str = "AC2 #2658.939846fe";
const PLANTED: &str = "keeps_first_size_program";
const DOC: &str = "01JB2658M0000000000000000A";
const SHOT: &str = "close";
const FIRST: [u16; 2] = [256, 144];
const SECOND: [u16; 2] = [144, 256];
const AGAIN: usize = 10;

fn framed_block() -> Value {
    json!({
        "format": 1, "profile": "scene", "title": "A framed block", "description": "A block one shot frames, drawn back at two sizes.",
        "size": [320, 180], "camera": "cam", "transport": {"span": "2s", "frame_rate": [60, 1]},
        "requires": {"modules": {"scene3d": "^1", "motion": "^1"}},
        "items": {
            "cam": {"id": "cam", "name": "cam", "order": "a0", "kind": "camera@1",
                    "params": {"projection": "perspective", "position": [0, 2, 8], "target": [0, 0, 0], "fov": 40}},
            "block": {"id": "block", "name": "block", "order": "a1", "kind": "mark.box@1",
                      "params": {"size": [2, 1, 1], "paint": {"fill": {"role": "ink"}}}, "at": {"pos": [0, 0.5, 0]}}
        },
        "shots": {SHOT: {"camera": "cam", "start": "0s", "end": "2s", "move": "hold", "frame": {"keep": ["block"], "fill": 0.6}}}
    })
}

fn render_back(t: i64, size: [u16; 2]) -> Value {
    json!({"call": "render_back", "session": SESSION, "doc": DOC, "t": t, "rev": 1, "size": size})
}

fn scenario(home: &Home, planted: Option<&str>, calls: Vec<Value>) -> Value {
    let mut scenario = json!({
        "evidence": home.evidence(), "sessions": sessions(),
        "panels": {"main": {"rect": [0, 0, 800, 600]}}, "docs": {DOC: {"panel": "main"}},
        "calls": calls,
    });
    if let Some(planted) = planted {
        scenario["planted"] = json!(planted);
    }
    scenario
}

fn shown() -> Value {
    json!({"call": "deep_show", "session": SESSION, "doc": DOC, "document": framed_block(), "include": ["issues"]})
}

fn compiles() -> Value {
    json!({"call": "motion_compiles"})
}

fn box_of_block(reply: &Value) -> Vec<f64> {
    let rows = reply["visible"].as_array().cloned().unwrap_or_default();
    let row = rows.iter().find(|r| r["id"] == "block");
    let row = row.unwrap_or_else(|| panic!("{AC2}: the block is in the render-back's visible table: {}", cut(reply)));
    row["box"].as_array().map(|b| b.iter().filter_map(Value::as_f64).collect()).unwrap_or_default()
}

fn size_text(size: [u16; 2]) -> String {
    format!("{} × {}", size[0], size[1])
}

fn ten_at_first_then_one_at_second(planted: Option<&str>) -> Result<(), String> {
    let home = Home::new(&format!("motion-{}", planted.unwrap_or("host")));
    let mut calls = vec![shown(), compiles()];
    calls.extend((0..AGAIN).map(|k| render_back(k as i64 * ONE_SECOND / 10, FIRST)));
    calls.extend([compiles(), render_back(ONE_SECOND, SECOND), compiles()]);
    let replies = replies_of_run(AC2, &home, &scenario(&home, planted, calls));
    presented(AC2, &replies[0], "the framed block");
    for (k, reply) in replies[2..2 + AGAIN].iter().enumerate() {
        drawn_back(AC2, reply, &format!("render-back {} at {}", k + 1, size_text(FIRST)));
    }
    let [before, between, after] = [1, 2 + AGAIN, 4 + AGAIN].map(|at| count_in(AC2, &replies[at], "motion_compiles"));
    let at_second = &replies[3 + AGAIN];
    drawn_back(AC2, at_second, &format!("the render-back at {}", size_text(SECOND)));
    let fresh_home = Home::new("motion-fresh");
    let fresh = replies_of_run(AC2, &fresh_home, &scenario(&fresh_home, None, vec![shown(), render_back(ONE_SECOND, SECOND)]));
    drawn_back(AC2, &fresh[1], &format!("a fresh render-back at {}", size_text(SECOND)));
    let (kept, framed) = (box_of_block(at_second), box_of_block(&fresh[1]));
    let apart = kept.len() != framed.len() || kept.iter().zip(&framed).any(|(a, b)| (a - b).abs() > 1.0);
    if apart {
        return Err(format!(
            "{AC2}: shot {SHOT}'s framing changed: at {} after {AGAIN} render-backs at {} it frames the block at {kept:?}, where a fresh render-back at {} frames it at {framed:?}",
            size_text(SECOND), size_text(FIRST), size_text(SECOND)
        ));
    }
    let (first, second) = (between - before, after - between);
    if first != 1 || second != 1 {
        return Err(format!(
            "{AC2}: {AGAIN} render-backs of revision 1 at {} compiled its motion program {first} times, once is the bound, and one at {} compiled it {second} times, once is the bound",
            size_text(FIRST), size_text(SECOND)
        ));
    }
    Ok(())
}

#[test]
fn ac2_939846fe_ten_render_backs_at_one_size_compile_the_motion_program_once_and_another_size_compiles_it_again() {
    if let Err(failure) = ten_at_first_then_one_at_second(None) {
        panic!("{failure}");
    }
}

#[test]
fn ac2_939846fe_a_host_that_keeps_the_first_sizes_program_for_the_second_fails_naming_the_shot() {
    let failure = ten_at_first_then_one_at_second(Some(PLANTED))
        .expect_err("the planted host that keeps the first size's program fails the check");
    assert!(
        failure.contains(&format!("shot {SHOT}'s framing changed")),
        "{AC2}: the planted host {PLANTED} fails naming shot {SHOT} whose framing changed; it failed: {failure}"
    );
}
