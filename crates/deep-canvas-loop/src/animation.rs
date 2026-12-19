use deep_canvas::registry::{Raised, Report};
use deep_canvas_scene3d::skinning::{self, tracks};
use serde_json::{json, Value};

use crate::scene::{self, blocked};

pub const LOOP: &str = "animation.loop";
pub const CONTACTS: &str = "animation.contacts";

pub(crate) fn read(input: &Value) -> impl Fn(&str) -> Option<Vec<u8>> + '_ {
    move |sha: &str| {
        input
            .pointer(&format!("/assets/{sha}"))
            .and_then(Value::as_str)
            .and_then(deep_canvas::base64::decode)
    }
}

pub(crate) fn item_of(input: &Value, kind: &str) -> Result<String, Value> {
    match input.get("item").and_then(Value::as_str) {
        Some(id) => Ok(id.to_string()),
        None => Err(blocked("out_of_range", kind, &[], "item")),
    }
}

pub(crate) fn placements(
    doc: &Value,
    input: &Value,
    item: &str,
    kind: &str,
) -> Result<Vec<String>, Value> {
    let named = input.get("placement").and_then(Value::as_str);
    let ids: Vec<String> = tracks::placements_of(doc, item)
        .into_iter()
        .map(|(id, _)| id.clone())
        .filter(|id| named.is_none_or(|n| n == id))
        .collect();
    match ids.is_empty() {
        true => Err(blocked(
            "not_found",
            kind,
            &[item.to_string()],
            &format!("items/{item}"),
        )),
        false => Ok(ids),
    }
}

pub fn loop_report(lowered: &Value, input: &Value) -> Report {
    let mut out = Report::default();
    let item = match item_of(input, LOOP) {
        Ok(i) => i,
        Err(b) => {
            out.blocked.push(b);
            return out;
        }
    };
    let ids = match placements(lowered, input, &item, LOOP) {
        Ok(ids) => ids,
        Err(b) => {
            out.blocked.push(b);
            return out;
        }
    };
    let pose = crate::number(input, "/pose", 2.0);
    let root = crate::number(input, "/root", 0.01);
    let read = read(input);
    for id in ids {
        let clip_id = lowered["placements"][&id]["clip"]
            .as_str()
            .unwrap_or_default();
        let from = &lowered["clips"][clip_id]["from_asset"];
        let sha = from["asset"]
            .as_str()
            .and_then(|a| lowered["assets"][a]["sha256"].as_str());
        let path = format!("placements/{id}/clip");
        let skeleton = sha.and_then(|sha| skinning::skeleton(&read, sha).ok());
        let clip = skeleton.as_ref().and_then(|sk| {
            let name = from["animation"].as_str()?;
            sk.clip_named(name)
        });
        let (Some(sk), Some(clip)) = (skeleton, clip) else {
            out.blocked.push(blocked(
                "not_found",
                LOOP,
                std::slice::from_ref(&item),
                &path,
            ));
            continue;
        };
        let r = tracks::loop_reading(&sk, clip);
        let pass = r.pose_deg <= pose && r.root_m <= root;
        out.results.push(json!({
            "item": item, "placement": id, "pose_deg": r.pose_deg, "root_m": r.root_m,
            "pass": pass,
        }));
        if pass {
            continue;
        }
        let actual = json!({"bone": r.bone, "deg": r.bone_deg, "m": r.root_m});
        let raised = Raised {
            actual: Some(actual.clone()),
            code: LOOP,
            severity: "error",
            path,
            what: format!(
                "the clip's last pose is {:.3} degrees from its first at {} and its root {:.4} m from where it started; a loop holds them within {pose} degrees and {root} m",
                r.bone_deg, r.bone, r.root_m
            ),
            fix_ops: None,
        };
        out.raised.push((item.clone(), raised, actual));
    }
    out
}

pub fn contacts_report(lowered: &Value, input: &Value) -> Report {
    let mut out = Report::default();
    let item = match item_of(input, CONTACTS) {
        Ok(i) => i,
        Err(b) => {
            out.blocked.push(b);
            return out;
        }
    };
    let ids = match placements(lowered, input, &item, CONTACTS) {
        Ok(ids) => ids,
        Err(b) => {
            out.blocked.push(b);
            return out;
        }
    };
    let rule = tracks::Rule::of(input, lowered);
    let read = read(input);
    let spanned = skinning::with_spans(lowered, &read);
    let doc = spanned.as_ref().unwrap_or(lowered);
    let step = tracks::step_seconds(doc);
    for id in ids {
        let times = tracks::active(doc, &id);
        let mut evaluate = |t: i64| scene::evaluate(doc, input, t, CONTACTS);
        let points = match tracks::points(&mut evaluate, &item, &rule.bones, &times) {
            Ok(p) => p,
            Err(b) => {
                out.blocked.push(b);
                return out;
            }
        };
        let unread = rule
            .bones
            .iter()
            .zip(&points)
            .find(|(_, track)| track.iter().any(Option::is_none));
        if let Some((bone, _)) = unread {
            out.blocked.push(blocked(
                "not_found",
                CONTACTS,
                std::slice::from_ref(&item),
                &format!("items/{item}#{bone}"),
            ));
            return out;
        }
        let slides = tracks::slides(&rule, &times, &points, step);
        out.results.push(json!({
            "item": item, "placement": id, "frames": times.len(), "slides": slides.len(),
            "pass": slides.is_empty(),
        }));
        for s in slides {
            let actual = json!({"bone": s.bone, "t": s.t, "speed": s.speed, "height": s.height});
            let raised = Raised {
                actual: Some(actual.clone()),
                code: CONTACTS,
                severity: "error",
                path: format!("placements/{id}"),
                what: format!(
                    "{} slides at {:.3} m/s while {:.4} m above the ground, from t {}; a planted foot moves under {} m/s",
                    s.bone, s.speed, s.height, s.t, rule.speed
                ),
                fix_ops: None,
            };
            out.raised.push((item.clone(), raised, actual));
        }
    }
    out
}
