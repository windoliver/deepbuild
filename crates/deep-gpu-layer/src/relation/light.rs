use std::collections::{BTreeMap, BTreeSet};

use serde_json::{json, Map, Value};

use super::{floats, item_at, Side};

pub(super) struct Reading {
    pub result: &'static str,
    pub fields: Map<String, Value>,
    pub reason: Option<String>,
    pub first: Option<Value>,
}

pub(super) fn read(
    name: &str,
    drawn: &BTreeMap<&str, Side>,
    size: [u32; 2],
    given: &Map<String, Value>,
) -> Option<Reading> {
    let red = |side: &str| -> Vec<f64> {
        floats(&drawn[side].bytes["linear"])
            .iter()
            .step_by(4)
            .map(|v| f64::from(*v))
            .collect()
    };
    match name {
        "penumbra" => Some(penumbra(&red("ground"), size, softened(&given["ground"]))),
        "surface-back" => Some(surface_back(drawn, size)),
        "blur-ramp" => Some(blur_ramp(&red("pane"), size)),
        _ => None,
    }
}

fn softened(side: &Value) -> bool {
    side["doc"]
        .as_str()
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|t| serde_json::from_str::<Value>(&t).ok())
        .is_some_and(|d| d["light_policy"]["soft"].is_object())
}

fn reading(result: &'static str, fields: Map<String, Value>) -> Reading {
    Reading {
        result,
        fields,
        reason: None,
        first: None,
    }
}

fn distinct(values: impl Iterator<Item = f64>) -> usize {
    values
        .map(|v| (v + 0.0).to_bits())
        .collect::<BTreeSet<_>>()
        .len()
}

fn penumbra(red: &[f64], [w, h]: [u32; 2], soft: bool) -> Reading {
    let row = h / 2;
    let line = &red[(row * w) as usize..((row + 1) * w) as usize];
    let n = line.len();
    let end = n.min(32);
    let mean = |s: &[f64]| s.iter().sum::<f64>() / s.len().max(1) as f64;
    let (head, tail) = (mean(&line[..end]), mean(&line[n - end..]));
    let rising = tail >= head;
    let x_of = |i: usize| if rising { i } else { n - 1 - i };
    let walk: Vec<f64> = (0..n).map(|i| line[x_of(i)]).collect();
    let lit = head.max(tail);
    let band = |v: f64| v > 0.1 * lit && v < 0.9 * lit;
    let values = distinct(line.iter().copied());
    let between = distinct(line.iter().copied().filter(|v| band(*v)));
    let fields: Map<String, Value> = [
        ("row", json!(row)),
        ("lit", json!(lit)),
        ("values", json!(values)),
        ("between", json!(between)),
    ]
    .into_iter()
    .map(|(k, v)| (k.to_string(), v))
    .collect();
    if !soft {
        return Reading {
            reason: Some(format!(
                "penumbra: the document's sun casts no soft shadow (no light_policy.soft), so the criterion doesn't apply; the row takes {values} values"
            )),
            ..reading("BLOCKED", fields)
        };
    }
    let mut darkens = None;
    let mut most = f64::NEG_INFINITY;
    for c in 4..n.saturating_sub(4) {
        let m = mean(&walk[c - 4..=c + 4]);
        if most - m > 0.02 * lit {
            darkens = Some((c, most - m));
            break;
        }
        most = most.max(m);
    }
    if between >= 16 && darkens.is_none() {
        return reading("PASS", fields);
    }
    let counted = format!(
        "penumbra: the row takes {values} values, {between} of them between 10% and 90% of the lit value {lit}"
    );
    let (x, reason) = match darkens {
        Some((c, by)) if between >= 16 => (
            x_of(c),
            format!(
                "{counted}, and its 9-pixel running mean darkens toward the lit side by {by} at pixel ({}, {row}), more than 2% of the lit value",
                x_of(c)
            ),
        ),
        _ => (
            (0..n).find(|i| band(walk[*i])).map_or(0, x_of),
            format!("{counted}, fewer than 16"),
        ),
    };
    Reading {
        reason: Some(reason),
        first: Some(json!({"target": "linear", "pixel": [x, row]})),
        ..reading("FAIL", fields)
    }
}

fn surface_back(drawn: &BTreeMap<&str, Side>, size: [u32; 2]) -> Reading {
    let plates = ["away", "toward"];
    let mut read: BTreeMap<&str, BTreeMap<&str, (f64, [u32; 2])>> = BTreeMap::new();
    for side in ["look", "raised"] {
        let s = &drawn[side];
        let exposed = floats(&s.bytes["exposed"]);
        let at = read.entry(side).or_default();
        for y in 0..size[1] {
            for x in 0..size[0] {
                let Some(item) = item_at(s, size, [x, y]) else {
                    continue;
                };
                let Some(plate) = plates.iter().find(|p| **p == item.as_str()) else {
                    continue;
                };
                let o = ((y * size[0] + x) * 4) as usize;
                let v = exposed[o..o + 3]
                    .iter()
                    .map(|c| f64::from(*c))
                    .fold(f64::NEG_INFINITY, f64::max);
                let e = at.entry(plate).or_insert((v, [x, y]));
                if v > e.0 {
                    *e = (v, [x, y]);
                }
            }
        }
    }
    let mut fields = Map::new();
    fields.insert(
        "picks".into(),
        json!({"look": drawn["look"].picks, "raised": drawn["raised"].picks}),
    );
    let plates_at = |at: &BTreeMap<&str, (f64, [u32; 2])>| -> Value {
        at.iter()
            .map(|(p, (v, _))| (p.to_string(), json!(v)))
            .collect()
    };
    fields.insert(
        "plates".into(),
        read.iter()
            .map(|(side, at)| (side.to_string(), plates_at(at)))
            .collect(),
    );
    for side in ["raised", "look"] {
        if let Some((value, pixel)) = read[side].get("away").filter(|(v, _)| *v > 0.0) {
            return Reading {
                reason: Some(format!(
                    "surface-back: the plate away, which faces away from its light, reads {value} at {side}, its largest pixel ({}, {})",
                    pixel[0], pixel[1]
                )),
                first: Some(json!({
                    "target": "exposed", "side": side, "pixel": pixel, "item": "away", "value": value,
                })),
                ..reading("FAIL", fields)
            };
        }
    }
    for side in ["look", "raised"] {
        for plate in plates {
            let what = match read[side].get(plate) {
                None => "shows no pixel of it".to_string(),
                Some((v, _)) if plate == "toward" && *v <= 0.0 => {
                    format!("reads {v}, so no light reaches the fixture")
                }
                Some(_) => continue,
            };
            return Reading {
                reason: Some(format!("surface-back: the plate {plate} {what} at {side}")),
                ..reading("BLOCKED", fields)
            };
        }
    }
    reading("PASS", fields)
}

fn crossing(profile: &[f64], level: f64) -> Option<f64> {
    profile.windows(2).enumerate().find_map(|(i, p)| {
        (p[0] < level && p[1] >= level).then(|| i as f64 + (level - p[0]) / (p[1] - p[0]))
    })
}

fn blur_ramp(red: &[f64], [w, h]: [u32; 2]) -> Reading {
    let mut widths = Vec::new();
    let mut halves = Vec::new();
    let mut sharp = None;
    for x in 0..w {
        let mut profile: Vec<f64> = (0..h).map(|y| red[(y * w + x) as usize]).collect();
        let flipped = profile[(h - 1) as usize] < profile[0];
        if flipped {
            profile.reverse();
        }
        let low = profile.iter().copied().fold(f64::INFINITY, f64::min);
        let step = profile.iter().copied().fold(f64::NEG_INFINITY, f64::max) - low;
        let first = *sharp.get_or_insert(step);
        if step.is_nan() || step <= 0.0 || step < first / 4.0 {
            break;
        }
        let at = |k: f64| crossing(&profile, low + k * step);
        let (Some(a), Some(b), Some(half)) = (at(0.1), at(0.9), at(0.5)) else {
            break;
        };
        let row = half.floor() as u32;
        widths.push(b - a);
        halves.push(if flipped { h - 1 - row } else { row });
    }
    let mut fields = Map::new();
    fields.insert("columns".into(), json!(widths.len()));
    fields.insert("widths".into(), json!(widths));
    if widths.len() < 2 {
        return Reading {
            reason: Some(format!(
                "blur-ramp: the frame shows an edge in {} columns, too few to measure",
                widths.len()
            )),
            ..reading("BLOCKED", fields)
        };
    }
    let jump = (1..widths.len()).find_map(|x| {
        let (before, now) = (widths[x - 1], widths[x]);
        if now < before * (1.0 - 1.0 / 512.0) {
            return Some((x, format!("its width {now} is narrower than column {}'s {before}", x - 1)));
        }
        let larger = before.max(now);
        ((now - before).abs() > 0.15 * larger).then(|| {
            (x, format!("its width {now} differs from column {}'s {before} by more than 15% of the larger", x - 1))
        })
    });
    match jump {
        None => reading("PASS", fields),
        Some((x, what)) => Reading {
            reason: Some(format!("blur-ramp: column {x}: {what}")),
            first: Some(json!({"target": "linear", "pixel": [x, halves[x]], "column": x})),
            ..reading("FAIL", fields)
        },
    }
}
