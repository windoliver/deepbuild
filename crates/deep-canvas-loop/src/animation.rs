use deep_canvas::grammar::FLICKS_PER_SECOND;
use deep_canvas::registry::{Raised, Report};
use deep_canvas_scene3d::skinning::{self, tracks};
use serde_json::{json, Value};

use crate::scene::{self, blocked};

pub const LOOP: &str = "animation.loop";
pub const CONTACTS: &str = "animation.contacts";
pub const AGREE: &str = "anim.agree";
const FACTS: &str = "clip.facts@1";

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
    let planted = input.get("planted").and_then(Value::as_str);
    if let Some(p) = planted.filter(|p| skinning::CONTACTS_PLANTED.contains(p)) {
        deep_canvas_scene3d::gltf::plant(p);
    }
    let rule = tracks::Rule::of(input, lowered);
    let read = read(input);
    let spanned = skinning::with_spans(lowered, &read);
    let doc = spanned.as_ref().unwrap_or(lowered);
    let posed = lowered["items"][&item]["params"]
        .get("pose")
        .is_some_and(|p| !p.is_null());
    let ids = match placements(doc, input, &item, CONTACTS) {
        Ok(ids) => ids,
        Err(_) if posed && input.get("placement").is_none() => Vec::new(),
        Err(b) => {
            out.blocked.push(b);
            return out;
        }
    };
    let step = tracks::step_seconds(doc);
    let pose = posed.then(|| "pose".to_string()).filter(|_| ids.is_empty());
    for id in ids.into_iter().chain(pose) {
        let (times, points) = match drawn(doc, input, &item, &id, &rule, CONTACTS) {
            Ok(d) => d,
            Err(b) => {
                out.blocked.push(b);
                return out;
            }
        };
        let slides = tracks::slides(&rule, &times, &points, step);
        let (placement, path) = match doc["placements"].get(&id) {
            Some(_) => (json!(id), format!("placements/{id}")),
            None => (Value::Null, format!("items/{item}/params/pose")),
        };
        out.results.push(json!({
            "item": item, "placement": placement, "frames": times.len(), "slides": slides.len(),
            "pass": slides.is_empty(),
        }));
        for s in slides {
            let actual = json!({"bone": s.bone, "t": s.t, "speed": s.speed, "height": s.height});
            let raised = Raised {
                actual: Some(actual.clone()),
                code: CONTACTS,
                severity: "error",
                path: path.clone(),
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

fn drawn(
    doc: &Value,
    input: &Value,
    item: &str,
    id: &str,
    rule: &tracks::Rule,
    kind: &str,
) -> Result<(Vec<i64>, tracks::Points), Value> {
    let times = match doc["placements"].get(id) {
        Some(_) => tracks::active(doc, id),
        None => tracks::span_frames(doc),
    };
    let mut evaluate = |t: i64| scene::evaluate(doc, input, t, kind);
    let points = tracks::points(&mut evaluate, item, &rule.bones, &times)?;
    let unread =
        (rule.bones.iter().zip(&points)).find(|(_, track)| track.iter().any(Option::is_none));
    match unread {
        Some((bone, _)) => Err(blocked(
            "not_found",
            kind,
            &[item.to_string()],
            &format!("items/{item}#{bone}"),
        )),
        None => Ok((times, points)),
    }
}

struct Marker {
    name: String,
    bone: String,
    t: i64,
}

fn facts_of(input: &Value) -> Option<Value> {
    let sha = input.get("facts")?.as_str()?;
    let facts: Value = serde_json::from_slice(&read(input)(sha)?).ok()?;
    (facts["layout"] == FACTS).then_some(facts)
}

fn markers(facts: &Value, bones: &[String], start: i64, rate: f64) -> Vec<Marker> {
    (facts["markers"].as_array().into_iter().flatten())
        .filter_map(|m| {
            let bone = m["bone"]
                .as_str()
                .filter(|b| bones.iter().any(|x| x == b))?;
            Some(Marker {
                name: m["name"].as_str()?.to_string(),
                bone: bone.to_string(),
                t: start + (m["t"].as_i64()? as f64 / rate).round() as i64,
            })
        })
        .collect()
}

fn disagrees(out: &mut Report, item: &str, id: &str, actual: Value, what: String) {
    let raised = Raised {
        actual: Some(actual.clone()),
        code: AGREE,
        severity: "error",
        path: format!("placements/{id}"),
        what,
        fix_ops: None,
    };
    out.raised.push((item.to_string(), raised, actual));
}

fn listed(names: &[String], none: &str) -> String {
    match names.is_empty() {
        true => none.to_string(),
        false => names.join(", "),
    }
}

pub fn agree_report(lowered: &Value, input: &Value) -> Report {
    let mut out = Report::default();
    let item = match item_of(input, AGREE) {
        Ok(i) => i,
        Err(b) => {
            out.blocked.push(b);
            return out;
        }
    };
    let ids = match placements(lowered, input, &item, AGREE) {
        Ok(ids) => ids,
        Err(b) => {
            out.blocked.push(b);
            return out;
        }
    };
    let Some(facts) = facts_of(input) else {
        out.blocked.push(blocked(
            "not_found",
            AGREE,
            std::slice::from_ref(&item),
            "facts",
        ));
        return out;
    };
    let read = read(input);
    let spanned = skinning::with_spans(lowered, &read);
    let doc = spanned.as_ref().unwrap_or(lowered);
    let step = tracks::step_seconds(doc);
    let (n, d) = tracks::rate(doc);
    let frame = FLICKS_PER_SECOND * d / n;
    for id in ids {
        let placed = &doc["placements"][&id];
        let rule = tracks::Rule::of(&placed["plants"], doc);
        let (times, points) = match drawn(doc, input, &item, &id, &rule, AGREE) {
            Ok(d) => d,
            Err(b) => {
                out.blocked.push(b);
                return out;
            }
        };
        let plants = tracks::plants(&rule, &times, &points, step);
        let start = (placed.get("start").and_then(|s| tracks::flicks(s, doc))).unwrap_or(0);
        let rate = (placed["rate"].as_f64().filter(|r| *r > 0.0)).unwrap_or(1.0);
        let marked = markers(&facts, &rule.bones, start, rate);
        let near = |a: i64, b: i64| (a - b).abs() <= frame;
        let unmet: Vec<&Marker> = (marked.iter())
            .filter(|m| !plants.iter().any(|p| p.bone == m.bone && near(p.t, m.t)))
            .collect();
        let unmarked: Vec<&tracks::Reading> = (plants.iter())
            .filter(|p| !marked.iter().any(|m| m.bone == p.bone && near(p.t, m.t)))
            .collect();
        out.results.push(json!({
            "item": item, "placement": id, "markers": marked.len(), "plants": plants.len(),
            "pass": unmet.is_empty() && unmarked.is_empty(),
        }));
        for m in unmet {
            let there: Vec<String> = (plants.iter())
                .filter(|p| near(p.t, m.t))
                .map(|p| p.bone.clone())
                .collect();
            let what = format!(
                "the facts' marker {} plants {} at t {}, and the drawing plants {} within a frame of it",
                m.name,
                m.bone,
                m.t,
                listed(&there, "nothing")
            );
            let actual = json!({"marker": m.name, "bone": m.bone, "t": m.t, "drawn": there});
            disagrees(&mut out, &item, &id, actual, what);
        }
        for p in unmarked {
            let there: Vec<String> = (marked.iter())
                .filter(|m| near(p.t, m.t))
                .map(|m| format!("{} on {}", m.name, m.bone))
                .collect();
            let what = format!(
                "the drawing plants {} at t {}, and the facts list {} within a frame of it",
                p.bone,
                p.t,
                listed(&there, "no marker")
            );
            let actual = json!({"bone": p.bone, "t": p.t, "markers": there});
            disagrees(&mut out, &item, &id, actual, what);
        }
    }
    out
}
