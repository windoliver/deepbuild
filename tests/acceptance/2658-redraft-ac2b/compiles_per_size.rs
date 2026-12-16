include!("../2658/common.rs");
include!("../2658/run.rs");

use std::collections::{BTreeMap, BTreeSet};

use serde_json::{json, Value};

const ID: &str = "#2658.939846fe";
const DOC: &str = "01JB2658AC2B00000000000000";
const FIRST: [u16; 2] = [384, 216];
const SECOND: [u16; 2] = [216, 576];
const TEN: usize = 10;
const KEEPS_FIRST_SIZE_PROGRAM: &str = "keeps_first_size_program";
const SHOTS_AT_SECOND: [(&str, i64); 2] = [
    ("closeup", 3 * ONE_SECOND / 2),
    ("overview", ONE_SECOND / 2),
];
const HALF_PX: f64 = 0.5;

type Failed = (Vec<&'static str>, String);

fn scene() -> Value {
    json!({
        "format": 1, "profile": "scene", "title": "A block and a post under two shots",
        "description": "A block and a post, seen whole by a posed shot, then by a shot that fits the post.",
        "size": [320, 180], "camera": "cam", "transport": {"span": "2s", "frame_rate": [60, 1]},
        "requires": {"modules": {"scene3d": "^1"}},
        "items": {
            "cam": {"id": "cam", "name": "cam", "order": "a0", "kind": "camera@1",
                    "params": {"projection": "perspective", "position": [0, 2, 8], "target": [0, 0, 0], "fov": 40}},
            "block": {"id": "block", "name": "block", "order": "a1", "kind": "mark.box@1",
                      "params": {"size": [2, 1, 1], "paint": {"fill": {"role": "ink"}}}, "at": {"pos": [0, 0.5, 0]}},
            "post": {"id": "post", "name": "post", "order": "a2", "kind": "mark.box@1",
                     "params": {"size": [0.4, 1.6, 0.4], "paint": {"fill": {"role": "ink"}}}, "at": {"pos": [2, 0.8, 0]}}
        },
        "shots": {
            "overview": {"start": "0s", "end": "1s", "camera": "cam", "move": "hold",
                         "target": [0, 0.5, 0], "orbit": {"azimuth": 0, "elevation": 15, "distance": 8}},
            "closeup": {"start": "1s", "end": "2s", "camera": "cam", "move": "hold", "frame": {"keep": ["post"]}}
        }
    })
}

fn render_back(t: i64, size: [u16; 2]) -> Value {
    json!({"call": "render_back", "session": SESSION, "doc": DOC, "rev": 1, "t": t, "size": size})
}

fn motion_compiles() -> Value {
    json!({"call": "motion_compiles"})
}

fn shown_then(home: &Home, planted: Option<&str>, calls: Vec<Value>) -> Vec<Value> {
    let mut all = vec![
        json!({"call": "deep_show", "session": SESSION, "doc": DOC, "document": scene(), "include": ["issues"]}),
    ];
    all.extend(calls);
    let mut scenario = json!({
        "evidence": home.evidence(),
        "sessions": sessions(),
        "panels": {"main": {"rect": [0, 0, 800, 600]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": all,
    });
    if let Some(planted) = planted {
        scenario["planted"] = json!(planted);
    }
    let replies = replies_of_run(ID, home, &scenario);
    presented(ID, &replies[0], "the revision");
    replies
}

struct Drawn {
    before: Value,
    first: Vec<Value>,
    after_first: Value,
    second: Vec<Value>,
    after_second_once: Value,
    fresh_second: Vec<Value>,
}

fn drawn_at_first_size_then_second(planted: Option<&str>, name: &str) -> Drawn {
    let mut calls = vec![motion_compiles()];
    calls.extend((0..TEN as i64).map(|k| render_back(k * ONE_SECOND / 5, FIRST)));
    calls.push(motion_compiles());
    calls.push(render_back(SHOTS_AT_SECOND[0].1, SECOND));
    calls.push(motion_compiles());
    calls.extend(
        SHOTS_AT_SECOND[1..]
            .iter()
            .map(|(_, t)| render_back(*t, SECOND)),
    );
    let home = Home::new(&format!("{name}-first-then-second"));
    let mut replies = shown_then(&home, planted, calls).into_iter().skip(1);
    let mut next = |what: &str| {
        replies
            .next()
            .unwrap_or_else(|| panic!("{ID}: deep-show run left {what} unanswered"))
    };
    let before = next("the first count");
    let first: Vec<Value> = (0..TEN)
        .map(|k| next(&format!("render-back {} at {FIRST:?}", k + 1)))
        .collect();
    let after_first = next("the count after the ten");
    let mut second = vec![next("the first render-back at the second size")];
    let after_second_once = next("the count after it");
    second.extend(
        SHOTS_AT_SECOND[1..]
            .iter()
            .map(|(shot, _)| next(&format!("shot {shot} at the second size"))),
    );
    let fresh_home = Home::new(&format!("{name}-second-alone"));
    let calls = SHOTS_AT_SECOND
        .iter()
        .map(|(_, t)| render_back(*t, SECOND))
        .collect();
    let fresh_second = shown_then(&fresh_home, None, calls).split_off(1);
    Drawn {
        before,
        first,
        after_first,
        second,
        after_second_once,
        fresh_second,
    }
}

fn boxes(reply: &Value) -> BTreeMap<String, Vec<f64>> {
    reply["visible"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|row| {
            let id = row["id"].as_str()?.to_string();
            let b = row["box"]
                .as_array()?
                .iter()
                .map(Value::as_f64)
                .collect::<Option<Vec<f64>>>()?;
            Some((id, b))
        })
        .collect()
}

fn shots_whose_framing_changed(drawn: &Drawn) -> Result<(), Failed> {
    let mut changed = Vec::new();
    let mut moved = Vec::new();
    for (((shot, t), here), alone) in SHOTS_AT_SECOND
        .iter()
        .zip(&drawn.second)
        .zip(&drawn.fresh_second)
    {
        drawn_back(
            ID,
            here,
            &format!("shot {shot} at {SECOND:?} after the ten at {FIRST:?}"),
        );
        drawn_back(
            ID,
            alone,
            &format!("shot {shot} at {SECOND:?} in a deep-show that drew no other size"),
        );
        let (after, own) = (boxes(here), boxes(alone));
        assert!(
            !own.is_empty(),
            "{ID}: shot {shot} at t {t} drawn back at {SECOND:?} shows no item in its visible table, so its framing can't be compared: {}",
            cut(alone)
        );
        let ids: BTreeSet<&String> = after.keys().chain(own.keys()).collect();
        let off: Vec<String> = ids
            .into_iter()
            .filter(|id| match (after.get(*id), own.get(*id)) {
                (Some(a), Some(b)) => {
                    a.len() != b.len() || a.iter().zip(b).any(|(x, y)| (x - y).abs() > HALF_PX)
                }
                _ => true,
            })
            .map(|id| {
                format!(
                    "{id} at {:?} where the second size's own program puts it at {:?}",
                    after.get(id),
                    own.get(id)
                )
            })
            .collect();
        if !off.is_empty() {
            changed.push(*shot);
            moved.push(format!("shot {shot} (t {t}): {}", off.join("; ")));
        }
    }
    if changed.is_empty() {
        return Ok(());
    }
    let message = format!(
        "{ID}: drawn back at {SECOND:?} after ten render-backs at {FIRST:?}, the framing of shots {changed:?} changed from a deep-show that drew the revision at {SECOND:?} alone: {}",
        moved.join(" | ")
    );
    Err((changed, message))
}

fn compiled_once_per_size(planted: Option<&str>, name: &str) -> Result<(), Failed> {
    let drawn = drawn_at_first_size_then_second(planted, name);
    for (k, reply) in drawn.first.iter().enumerate() {
        drawn_back(ID, reply, &format!("render-back {} at {FIRST:?}", k + 1));
    }
    shots_whose_framing_changed(&drawn)?;
    let before = count_in(ID, &drawn.before, "motion_compiles");
    let after_ten = count_in(ID, &drawn.after_first, "motion_compiles");
    if after_ten.checked_sub(before) != Some(1) {
        return Err((Vec::new(), format!(
            "{ID}: ten render-backs of revision 1 at {FIRST:?} compiled its motion program {} times ({before} before, {after_ten} after); once is expected",
            after_ten as i128 - before as i128
        )));
    }
    let after_second = count_in(ID, &drawn.after_second_once, "motion_compiles");
    if after_second.checked_sub(after_ten) != Some(1) {
        return Err((Vec::new(), format!(
            "{ID}: a render-back of revision 1 at {SECOND:?} after ten at {FIRST:?} compiled its motion program {} times ({after_ten} before, {after_second} after); once again is expected",
            after_second as i128 - after_ten as i128
        )));
    }
    Ok(())
}

#[test]
fn ac2_ten_render_backs_of_one_revision_at_one_size_compile_its_motion_program_once_and_another_size_compiles_it_again(
) {
    if let Err((_, message)) = compiled_once_per_size(None, "shipped") {
        panic!("{message}");
    }
}

#[test]
fn ac2_a_host_that_keeps_the_first_sizes_program_for_the_second_fails_naming_the_shot_whose_framing_changed(
) {
    let (shots, message) = compiled_once_per_size(Some(KEEPS_FIRST_SIZE_PROGRAM), "planted")
        .expect_err("the planted host draws the second size through the first size's program");
    assert_eq!(
        shots,
        ["closeup"],
        "{ID}: the planted host's failure names the fitted shot alone: {message}"
    );
}
