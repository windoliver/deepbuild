use std::cell::RefCell;
use std::path::Path;
use std::sync::Arc;

use deep_canvas::registry::Sealed;
use deep_canvas_loop::exposure;
use deep_gpu::device::Device;
use deep_gpu::failed::{plant_next_submission, PlantedBuffer, Status};

use super::*;
use crate::hub::Hub;

thread_local! {
    static FAILS_ITS_COUNT: RefCell<Option<Arc<Device>>> = const { RefCell::new(None) };
}

const DOC: &str = "01JB6311F00000000000000001";
const CLAIM: &str = "claim:01JB6311C00000000000000001";
const CUT_SHORT: &str = "shadows, cut short";

fn card() -> Value {
    json!({
        "format": 1, "profile": "figure", "title": "A gray card",
        "description": "A gray card on black, in the middle of the frame, that a press can aim at.",
        "size": [320, 180], "camera": "cam",
        "requires": {"modules": {"scene3d": "^1", "input": "^1"}},
        "controls": {"aim": {"kind": "point", "class": "document", "label": "Aim",
            "role": "application", "on": {"plane": {"y": 0}}, "targets": ["card"]}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "cam", "order": "a0",
                "params": {"projection": "orthographic", "target": [0, 0, 0],
                    "orbit": {"azimuth": 0, "elevation": 0, "distance": 5}, "near": 0.05, "far": 50,
                    "view_width": 3.5, "exposure": 0}},
            "sky": {"id": "sky", "kind": "sky@1", "name": "sky", "order": "a1",
                "params": {"top": [0, 0, 0, 1], "low": [0, 0, 0, 1],
                    "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0]}},
            "gray": {"id": "gray", "kind": "material@1", "name": "gray", "order": "a2",
                "params": {"base_color": [0.18, 0.18, 0.18, 1], "unlit": true}},
            "card": {"id": "card", "kind": "mark.box@1", "name": "card", "order": "a3",
                "params": {"size": [1, 1, 0.05]}, "at": {"pos": [0, 0, 0]}, "material": "gray"}}})
}

fn toothed_page(evidence: &Path) -> Value {
    let mut look = deep_canvas_marks::look::shipped("clean").expect("the clean look");
    look["id"] = json!("toothed");
    look["ground"] = json!({"kind": "paper", "params": {"role": "ground", "seed": "document",
        "tooth": {"kind": "cold_press", "scale": 4, "depth": 0.8, "seed": 3}}});
    let look = evidence::put(evidence, look.to_string().as_bytes()).expect("the look is kept");
    let license = json!({"id": "Apache-2.0", "terms": "Apache License, version 2.0.",
        "shareable": true, "credit": "Made by deep-show's tests."});
    json!({
        "format": 1, "profile": "figure", "title": "A pond on paper",
        "description": "A filled pond on a toothed paper.", "size": [320, 180], "seed": 7,
        "look": {"asset": "toothed@1", "theme": "light"},
        "assets": {"toothed": {"sha256": look, "license": license}},
        "items": {"pond": {"id": "pond", "kind": "rect@1", "name": "pond", "order": "b0",
            "params": {"box": [40, 90, 240, 60], "paint": {"fill": {"role": "accent"}}}}}})
}

fn film() -> Value {
    let mut film = card();
    film["profile"] = json!("film");
    film["requires"]["modules"] = json!({"scene3d": "^1", "motion": "^1"});
    film["transport"] = json!({"span": "0.25s", "frame_rate": [24, 1]});
    film.as_object_mut().expect("an object").remove("controls");
    film
}

fn asks(checks: &[Value]) -> Value {
    let asked = |(i, check): (usize, &Value)| json!({"id": format!("req:{i}"), "check": check});
    json!({"requirements": checks.iter().enumerate().map(asked).collect::<Vec<_>>()})
}

fn the_cards_light() -> Value {
    json!({"kind": exposure::KIND, "subject": ["card"]})
}

fn on_a_hub(name: &str, play: impl FnOnce(&mut Hub<'_>, &Path)) {
    on_a_hub_that_judges((shipped(), asks(&[the_cards_light()])), name, play);
}

fn on_a_hub_that_judges(
    (sealed, mut claim): (Sealed, Value),
    name: &str,
    play: impl FnOnce(&mut Hub<'_>, &Path),
) {
    let dir = std::env::temp_dir().join(format!("deep-show-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("a folder");
    let mut startup = startup_of(sealed);
    startup.cache = Some(dir.join("kept"));
    claim["session"] = json!("s");
    claim["deliverables"] = json!([DOC]);
    let world = json!({
        "evidence": dir, "window": [320, 180], "calls": [],
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 4100, "ppid": 1, "start": 1000}],
        "sessions": {"s": {"thread": "t", "name": "A", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 320, 180]}}, "docs": {DOC: {"panel": "main"}},
        "claims": {CLAIM: claim},
    });
    let world = scenario(world.as_object().expect("an object")).expect("a scenario");
    play(&mut Hub::new(&world, &startup), &dir);
    let _ = std::fs::remove_dir_all(&dir);
}

fn said(hub: &mut Hub<'_>, line: &Value) -> Value {
    hub.call(&call(line.as_object().expect("an object")).expect("a call this build reads"))
}

fn shown(hub: &mut Hub<'_>, document: Value) {
    let show = json!({"call": "deep_show", "session": "s", "doc": DOC, "document": document,
        "include": ["issues"]});
    let reply = said(hub, &show);
    assert_eq!(reply["outcome"], "presented", "{reply}");
}

fn judged(hub: &mut Hub<'_>) -> Vec<Value> {
    let verdict = said(hub, &json!({"call": "verdict", "claim": CLAIM}));
    let rows = verdict["requirements"].as_array();
    rows.unwrap_or_else(|| panic!("rows: {verdict}")).clone()
}

fn blocked_by_the_failure(row: &Value) {
    assert_eq!(row["result"], "BLOCKED", "{row}");
    let why = &row["blocked"][0];
    let named = [&why["reason"], &why["path"]];
    assert_eq!(named, ["gpu_failed", CUT_SHORT], "{row}");
}

fn read(row: &Value) {
    let result = row["result"].as_str();
    assert!(matches!(result, Some("PASS" | "FAIL")), "{row}");
}

fn fail_the_next_work(hub: &mut Hub<'_>) {
    fail_next(hub.gpu3().expect("this Mac's GPU").device());
}

fn fail_next(device: &Device) {
    let buffer = PlantedBuffer {
        label: CUT_SHORT.into(),
        statuses: vec![Status::Error],
    };
    plant_next_submission(device, &[buffer]);
}

fn pictures(reply: &Value) -> Vec<String> {
    match reply {
        Value::Array(all) => all.iter().flat_map(pictures).collect(),
        Value::Object(all) => all
            .iter()
            .flat_map(|(k, v)| match v.as_str() {
                Some(sha) if ["sha256", "raw", "pixel_hash"].contains(&k.as_str()) => {
                    vec![sha.to_string()]
                }
                _ => pictures(v),
            })
            .collect(),
        _ => Vec::new(),
    }
}

fn files(dir: &Path) -> Vec<std::path::PathBuf> {
    let read = std::fs::read_dir(dir).expect("a folder");
    let mut all: Vec<_> = read
        .flat_map(|entry| {
            let path = entry.expect("an entry").path();
            if path.is_dir() {
                files(&path)
            } else {
                vec![path]
            }
        })
        .collect();
    all.sort();
    all
}

fn refused_once_then_drawn(hub: &mut Hub<'_>, evidence: &Path, still: &Value) {
    let drawn = pictures(&said(hub, still));
    assert!(!drawn.is_empty(), "{still} draws a picture");
    let kept = files(evidence);
    fail_the_next_work(hub);
    let failed = said(hub, still);
    let said_so = failed.to_string();
    assert!(
        said_so.contains("gpu_failed") && said_so.contains(CUT_SHORT),
        "{still} names the failed work: {failed}"
    );
    assert_eq!(pictures(&failed), Vec::<String>::new(), "{still}: {failed}");
    assert_eq!(files(evidence), kept, "{still} keeps nothing it drew");
    assert_eq!(
        pictures(&said(hub, still)),
        drawn,
        "{still}, asked again, is the picture it was"
    );
}

#[test]
fn a_still_whose_gpu_work_failed_is_refused_by_name_and_drawn_right_when_asked_again() {
    on_a_hub("failed-stills", |hub, evidence| {
        shown(hub, card());
        let back = json!({"call": "render_back", "session": "s", "doc": DOC, "rev": 1, "size": [320, 180]});
        let sheet = with(back.clone(), json!({"sheet": {"views": ["front", "top"]}}));
        let bounds =
            json!({"call": "deep_show", "session": "s", "doc": DOC, "mode": "bounds", "t": "0s"});
        let eval = json!({"call": "eval", "doc": DOC, "t": 0, "pixels": true, "size": [320, 180]});
        for still in [back, sheet, bounds, eval] {
            refused_once_then_drawn(hub, evidence, &still);
        }
    });
}

#[test]
fn a_flat_page_whose_paper_failed_on_the_gpu_is_refused_by_name() {
    on_a_hub("failed-paper", |hub, evidence| {
        let mut page = toothed_page(evidence);
        page["transport"] = json!({"span": "2s", "frame_rate": [24, 1]});
        page["requires"] = json!({"modules": {"marks2d": "^1", "motion": "^1"}});
        page["markers"] = json!({"one": {"kind": "stage", "name": "One", "t": "0s"}});
        shown(hub, page);
        hub.start_present("main", "beside");
        let eval = json!({"call": "eval", "doc": DOC, "t": 0, "pixels": true, "size": [320, 180]});
        let frames = json!({"call": "frames", "doc": DOC, "count": 1, "pixels": true});
        let record = json!({"call": "determinism", "doc": DOC, "display_hz": 60, "at_times": [0],
            "compare": "cross_machine"});
        let presented =
            json!({"call": "present", "panel": "main", "pixels": true, "size": [320, 180]});
        for still in [eval, frames, record, presented] {
            refused_once_then_drawn(hub, evidence, &still);
        }
        let keep = json!({"call": "draw", "doc": DOC, "t": 0, "output": "frame"});
        fail_the_next_work(hub);
        let failed = said(hub, &keep);
        let named = [&failed["code"], &failed["path"]];
        assert_eq!(named, ["gpu_failed", CUT_SHORT], "{failed}");
        let kept = said(hub, &keep);
        assert_eq!(kept["read"], false, "nothing of it was kept: {kept}");
    });
}

#[test]
fn a_still_whose_print_failed_on_the_gpu_is_shown_without_it_and_says_so() {
    on_a_hub("failed-print", |hub, evidence| {
        let mut look = deep_canvas_marks::look::shipped("clean").expect("the clean look");
        look["id"] = json!("printed");
        look["separations"] = json!([{"role": "accent", "offset": [2, 0], "order": 0,
            "anchor": "plate", "overprint": "multiply",
            "halftone": {"angle": 20, "pitch": 6, "spot": "round"}}]);
        let mut page = toothed_page(evidence);
        let look = evidence::put(evidence, look.to_string().as_bytes()).expect("the look is kept");
        page["assets"]["toothed"]["sha256"] = json!(look);
        page["look"]["asset"] = json!("printed@1");
        page["assets"]["printed"] = page["assets"]["toothed"].take();
        page["assets"]
            .as_object_mut()
            .expect("assets")
            .remove("toothed");
        let still = json!({"call": "deep_show", "session": "s", "doc": DOC, "document": page,
            "include": ["pixels"]});
        let whole = said(hub, &still);
        fail_the_next_work(hub);
        let failed = said(hub, &still);
        assert_eq!(pictures(&whole["snapshots"]).len(), 2, "{whole}");
        assert_eq!(failed["outcome"], "presented", "{failed}");
        assert_eq!(
            pictures(&failed["snapshots"]),
            pictures(&whole["snapshots"])[..1]
        );
        let told = failed["notices"].as_array().into_iter().flatten();
        let told: Vec<_> = told.map(|n| [&n["code"], &n["actual"]["buffer"]]).collect();
        assert_eq!(told, [["gpu_failed", CUT_SHORT]], "{failed}");
    });
}

#[test]
fn a_pixel_check_on_a_frame_whose_gpu_work_failed_is_blocked_by_name() {
    on_a_hub("failed-check", |hub, _| {
        shown(hub, card());
        fail_the_next_work(hub);
        blocked_by_the_failure(&judged(hub)[0]);
        read(&judged(hub)[0]);
    });
}

#[test]
fn a_count_whose_gpu_work_failed_blocks_the_check_that_asked_for_it_alone() {
    let mut sealed = shipped();
    let checks = (sealed.modules.iter_mut()).flat_map(|m| &mut m.shapes.checks);
    for check in checks.filter(|check| check.kind == exposure::KIND) {
        check.frames = Some((1, |lowered, input, frames| {
            if let Some(device) = FAILS_ITS_COUNT.take() {
                fail_next(&device);
            }
            exposure::report(lowered, input, frames)
        }));
    }
    let twice = asks(&[the_cards_light(), the_cards_light()]);
    on_a_hub_that_judges((sealed, twice), "failed-count", |hub, _| {
        shown(hub, card());
        let device = hub.gpu3().expect("this Mac's GPU").device().clone();
        FAILS_ITS_COUNT.set(Some(device));
        let rows = judged(hub);
        blocked_by_the_failure(&rows[0]);
        read(&rows[1]);
        let back = json!({"call": "render_back", "session": "s", "doc": DOC, "rev": 1});
        assert!(!pictures(&said(hub, &back)).is_empty());
    });
}

#[test]
fn a_flash_check_on_a_3d_film_whose_gpu_work_failed_is_blocked_by_name() {
    let flicker = asks(&[json!({"kind": "film.flicker"})]);
    on_a_hub_that_judges((shipped(), flicker), "failed-film", |hub, _| {
        shown(hub, film());
        fail_the_next_work(hub);
        blocked_by_the_failure(&judged(hub)[0]);
        assert_eq!(judged(hub)[0]["result"], "PASS");
    });
}

#[test]
fn a_frame_drawn_again_cold_whose_gpu_work_failed_doesnt_pass_for_the_same() {
    on_a_hub("failed-redraw", |hub, _| {
        shown(hub, film());
        let (_, held) = hub.query_doc(DOC, None).expect("the film is held");
        let reel = hub.reel(held, [192, 108]).expect("a reel");
        fail_the_next_work(hub);
        let read = hub.reseeded(&reel, false, &[Vec::new()], &[0]);
        let refused = read.expect_err("the frame's work failed");
        assert_eq!([refused.code, &refused.path], ["gpu_failed", CUT_SHORT]);
    });
}

#[test]
fn a_briefs_hold_on_a_film_whose_gpu_work_failed_is_blocked_and_not_called_missing() {
    let brief = json!({"goal": "Show the card.", "holds": ["disclosure"]});
    let claim = json!({"requirements": [], "brief": brief});
    on_a_hub_that_judges((shipped(), claim), "failed-hold", |hub, _| {
        let mut film = film();
        film["depicts"] = json!("real");
        film["items"]["card"]["certainty"] = json!({"kind": "inferred"});
        shown(hub, film);
        fail_the_next_work(hub);
        blocked_by_the_failure(&judged(hub)[0]);
        let row = &judged(hub)[0];
        read(row);
        assert_ne!(row["issues"][0]["held"], 0.0, "the line is shown: {row}");
    });
}

#[test]
fn a_determinism_check_on_a_page_whose_gpu_work_failed_is_blocked_by_name() {
    let same = asks(&[json!({"kind": "document.determinism"})]);
    on_a_hub_that_judges((shipped(), same), "failed-determinism", |hub, evidence| {
        shown(hub, toothed_page(evidence));
        fail_the_next_work(hub);
        blocked_by_the_failure(&judged(hub)[0]);
        assert_eq!(judged(hub)[0]["result"], "PASS");
    });
}

#[test]
fn a_press_whose_targets_failed_on_the_gpu_enters_nothing() {
    on_a_hub("failed-press", |hub, _| {
        shown(hub, card());
        let press = json!({"call": "input", "panel": "main",
            "event": {"type": "down", "pos": [160, 90], "button": "primary"}});
        fail_the_next_work(hub);
        let failed = said(hub, &press);
        assert_eq!(
            [&failed["code"], &failed["path"]],
            ["gpu_failed", CUT_SHORT],
            "{failed}"
        );
        assert!(failed.get("appended").is_none(), "{failed}");
        let pressed = said(hub, &press);
        assert_eq!(
            pressed["appended"][0]["value"]["hit"]["set"], 0,
            "pressed again, it finds the card: {pressed}"
        );
    });
}

#[test]
fn a_window_whose_gpu_work_failed_is_not_written() {
    on_a_hub("failed-window", |hub, evidence| {
        let mut page = card();
        page["items"] = json!({"pond": {"id": "pond", "kind": "rect@1", "name": "pond",
            "order": "b0", "params": {"box": [40, 90, 240, 60], "paint": {"fill": {"role": "accent"}}}}});
        for key in ["camera", "requires", "controls"] {
            page.as_object_mut().expect("an object").remove(key);
        }
        shown(hub, page);
        let out = evidence.join("window.png");
        let to = out.to_str().expect("a UTF-8 path");
        let drawn = crate::window::draw(hub, Vec::new(), to, 0, 1.0);
        assert_eq!(drawn["ok"], true, "{drawn}");
        std::fs::remove_file(&out).expect("the window's picture");
        fail_the_next_work(hub);
        let failed = crate::window::draw(hub, Vec::new(), to, 0, 1.0);
        assert_eq!(
            [&failed["ok"], &failed["code"], &failed["path"]],
            [&json!(false), &json!("gpu_failed"), &json!(CUT_SHORT)],
            "{failed}"
        );
        assert!(!out.exists());
    });
}
