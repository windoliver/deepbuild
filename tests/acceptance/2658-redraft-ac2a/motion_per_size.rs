include!("../2658/common.rs");
include!("../2658/run.rs");

use serde_json::{json, Value};

const ID: &str = "#2658.939846fe";
const DOC: &str = "01JB2658A2A00000000000000A";
const OWN: [u16; 2] = [320, 180];
const FIRST: [u16; 2] = [640, 360];
const SECOND: [u16; 2] = [360, 360];
const KEPT: &str = "block";
const HELD: &str = "held";
const FRAMED: &str = "framed";
const HELD_AT: i64 = ONE_SECOND / 4;
const FRAMED_AT: i64 = 3 * ONE_SECOND / 4;
const KEEPS_FIRST_SIZE_PROGRAM: &str = "keeps_first_size_program";

fn scene() -> Value {
    json!({
        "format": 1, "profile": "scene", "title": "Two shots of a block",
        "description": "A block under a camera that holds its own pose, then frames the block.",
        "size": OWN, "camera": "cam", "transport": {"span": "1s", "frame_rate": [60, 1]},
        "requires": {"modules": {"scene3d": "^1", "motion": "^1"}},
        "items": {
            "cam": {"id": "cam", "name": "cam", "order": "a0", "kind": "camera@1",
                    "params": {"projection": "perspective", "position": [0, 3, 10], "target": [0, 0.5, 0], "fov": 40}},
            KEPT: {"id": KEPT, "name": KEPT, "order": "a1", "kind": "mark.box@1",
                   "params": {"size": [4, 1, 1], "paint": {"fill": {"role": "ink"}}}, "at": {"pos": [0, 0.5, 0]}}
        },
        "shots": {
            HELD: {"camera": "cam", "start": "0s", "end": "0.5s"},
            FRAMED: {"camera": "cam", "start": "0.5s", "end": "1s", "frame": {"keep": [KEPT]}}
        }
    })
}

fn render_back(t: i64, size: [u16; 2]) -> Value {
    json!({"call": "render_back", "session": SESSION, "doc": DOC, "t": t, "rev": 1, "size": size})
}

fn motion_compiles() -> Value {
    json!({"call": "motion_compiles"})
}

fn replies_after_showing(home: &Home, planted: Option<&str>, calls: Vec<Value>) -> Vec<Value> {
    let mut all = vec![json!({"call": "deep_show", "session": SESSION, "doc": DOC, "document": scene(), "include": ["issues"]})];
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
    presented(ID, &replies[0], "the scene of a held shot and a framed shot");
    replies
}

struct SizedRun {
    replies: Vec<Value>,
}

impl SizedRun {
    fn ten_at_first_size_then_the_second(home: &Home, planted: Option<&str>) -> SizedRun {
        let mut calls = vec![motion_compiles()];
        calls.extend((0..10).map(|k| render_back(k * ONE_SECOND / 10, FIRST)));
        calls.extend([
            motion_compiles(),
            render_back(FRAMED_AT, SECOND),
            motion_compiles(),
            render_back(HELD_AT, SECOND),
        ]);
        SizedRun { replies: replies_after_showing(home, planted, calls) }
    }

    fn at_first_size(&self) -> &[Value] {
        &self.replies[2..12]
    }

    fn compiles(&self, at: usize) -> u64 {
        count_in(ID, &self.replies[at], "motion_compiles")
    }

    fn before_the_ten(&self) -> u64 {
        self.compiles(1)
    }

    fn after_the_ten(&self) -> u64 {
        self.compiles(12)
    }

    fn after_one_at_the_second_size(&self) -> u64 {
        self.compiles(14)
    }

    fn at_second_size(&self) -> [(&'static str, &Value); 2] {
        [(FRAMED, &self.replies[13]), (HELD, &self.replies[15])]
    }
}

fn second_size_first(home: &Home, planted: Option<&str>) -> [(&'static str, Value); 2] {
    let replies = replies_after_showing(home, planted, vec![render_back(FRAMED_AT, SECOND), render_back(HELD_AT, SECOND)]);
    [(FRAMED, replies[1].clone()), (HELD, replies[2].clone())]
}

fn kept_row(reply: &Value, what: &str) -> Value {
    drawn_back(ID, reply, what);
    reply["visible"]
        .as_array()
        .and_then(|rows| rows.iter().find(|row| row["id"] == KEPT))
        .cloned()
        .unwrap_or_else(|| panic!("{ID}: {what} shows {KEPT} in its visible table: {}", cut(reply)))
}

fn framing_at_second_size_after_the_first(run: &SizedRun, home: &Home, planted: Option<&str>) -> Result<(), String> {
    let fresh = second_size_first(home, planted);
    let changed: Vec<String> = run
        .at_second_size()
        .into_iter()
        .zip(fresh.iter())
        .filter_map(|((shot, after), (_, first))| {
            let after_row = kept_row(after, &format!("shot {shot} at {SECOND:?} after ten render-backs at {FIRST:?}"));
            let first_row = kept_row(first, &format!("shot {shot} at {SECOND:?} as a process's first render-back"));
            (after_row != first_row).then(|| {
                format!("`{shot}` frames {KEPT} as {after_row} at {SECOND:?} after {FIRST:?}, as {first_row} when {SECOND:?} is drawn first")
            })
        })
        .collect();
    if changed.is_empty() {
        Ok(())
    } else {
        Err(format!("{ID}: the framing of a shot changed at the second size: {}", changed.join("; ")))
    }
}

#[test]
fn ten_render_backs_at_one_size_compile_the_motion_program_once_and_one_at_another_size_compiles_it_again_framing_as_that_size_drawn_first() {
    let home = Home::new("a2a-compiles");
    let run = SizedRun::ten_at_first_size_then_the_second(&home, None);
    for (k, reply) in run.at_first_size().iter().enumerate() {
        drawn_back(ID, reply, &format!("render-back {} of revision 1 at {FIRST:?}", k + 1));
    }
    let ten = run.after_the_ten() - run.before_the_ten();
    assert_eq!(
        ten, 1,
        "{ID}: ten render-backs of revision 1 at {FIRST:?} compile its motion program once; they compiled {ten} motion programs"
    );
    drawn_back(ID, run.at_second_size()[0].1, &format!("the render-back of revision 1 at {SECOND:?}"));
    let again = run.after_one_at_the_second_size() - run.after_the_ten();
    assert_eq!(
        again, 1,
        "{ID}: a render-back of revision 1 at {SECOND:?}, after ten at {FIRST:?}, compiles its motion program again, once; it compiled {again} motion programs"
    );
    framing_at_second_size_after_the_first(&run, &home, None).unwrap_or_else(|changed| panic!("{changed}"));
}

#[test]
fn a_host_that_keeps_the_first_sizes_program_for_the_second_fails_naming_the_shot_whose_framing_changed() {
    let home = Home::new("a2a-keeps-first");
    let planted = Some(KEEPS_FIRST_SIZE_PROGRAM);
    let run = SizedRun::ten_at_first_size_then_the_second(&home, planted);
    let Err(failure) = framing_at_second_size_after_the_first(&run, &home, planted) else {
        panic!("{ID}: the host planted as {KEEPS_FIRST_SIZE_PROGRAM} frames shot {FRAMED} at {SECOND:?} with the program it compiled at {FIRST:?}, so the framing check fails; it passed");
    };
    assert!(
        failure.contains(&format!("`{FRAMED}`")) && !failure.contains(&format!("`{HELD}`")),
        "{ID}: the failure names {FRAMED}, the shot that fits {KEPT} to the frame, and not {HELD}, which holds the camera's own pose: {failure}"
    );
}
