use deep_canvas::document::Issue;
use deep_canvas::table::Table;
use serde_json::{json, Value};

pub(crate) const FOLLOWER_CONTACT: &str = "mech.follower_contact";
const CAM: &str = "mech.cam@1";
const TOUCHES_WITHIN_M: f64 = 0.000_01;
const ANGLES: usize = 720;

fn lobe(built: &[Value], cam: &str) -> Option<Vec<[f64; 2]>> {
    let step = format!("{cam}.");
    let row = built.iter().find(|r| {
        r["item"].as_str().is_some_and(|i| i.starts_with(&step)) && r["out"]["mesh"].is_object()
    })?;
    let points = row["out"]["mesh"]["positions"].as_array()?;
    Some(
        points
            .iter()
            .map(|p| [p[0].as_f64().unwrap_or(0.0), p[1].as_f64().unwrap_or(0.0)])
            .collect(),
    )
}

fn off_at(points: &[[f64; 2]], table: &Table, base: f64, roller: f64) -> Option<f64> {
    (0..ANGLES)
        .map(|k| 360.0 * k as f64 / ANGLES as f64)
        .find(|degrees| {
            let (sine, cosine) = degrees.to_radians().sin_cos();
            let stands = (base + roller + table.at(*degrees)) / 1000.0;
            let gap = if roller > 0.0 {
                let centre = [stands * sine, stands * cosine];
                let nearest = points
                    .iter()
                    .map(|p| (p[0] - centre[0]).hypot(p[1] - centre[1]))
                    .fold(f64::INFINITY, f64::min);
                nearest - roller / 1000.0
            } else {
                let reach = points
                    .iter()
                    .map(|p| p[0] * sine + p[1] * cosine)
                    .fold(f64::NEG_INFINITY, f64::max);
                stands - reach
            };
            gap.is_nan() || gap.abs() > TOUCHES_WITHIN_M
        })
}

pub(crate) fn follower_contact(doc: &Value, built: &[Value], found: &[Issue]) -> Vec<Issue> {
    let broke_a_rule = |id: &String| {
        let rule = deep_canvas::document::packs::KIND_RULE;
        found.iter().any(|i| i.code == rule && i.ids.contains(id))
    };
    let pack = doc["packs"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .find(|p| p.contains("/mech@"))
        .unwrap_or_default();
    let cams = doc["items"].as_object().into_iter().flatten();
    let mut raised = Vec::new();
    for (id, item) in cams.filter(|(id, i)| i["kind"] == CAM && !broke_a_rule(id)) {
        let params = &item["params"];
        let (Some(points), Ok(table), Some(base)) = (
            lobe(built, id),
            Table::parse(&params["lift"]),
            params["base_radius"].as_f64(),
        ) else {
            continue;
        };
        let roller = params["follower"]["roller"]["radius"]
            .as_f64()
            .unwrap_or(0.0);
        let Some(angle) = off_at(&points, &table, base, roller) else {
            continue;
        };
        let mut issue = Issue::error(
            deep_canvas::document::packs::KIND_RULE,
            id,
            format!("items/{id}/params/lift"),
            json!({"rule": FOLLOWER_CONTACT, "pack": pack, "angle": angle}),
            &format!("at {angle}° the follower stands off the lobe `{id}` was built with"),
        );
        issue.severity = "warning";
        issue.fix = "Build the lobe from the item's own lift table.".into();
        raised.push(issue);
    }
    raised
}
