use deep_canvas::grammar::{Time, TimeContext, FLICKS_PER_SECOND};
use serde_json::{json, Map, Value};

use crate::gltf::skinned::{angle_between, trs_matrix, Local, Play, Skeleton};
use crate::scene::{Assets, Scene};

#[derive(Clone, Debug)]
pub struct Rule {
    pub bones: Vec<String>,
    pub height: f64,
    pub speed: f64,
    pub min_gap: i64,
}

pub fn rate(doc: &Value) -> (i64, i64) {
    let r = doc
        .pointer("/transport/frame_rate")
        .and_then(Value::as_array);
    let at = |k: usize| r.and_then(|r| r.get(k)).and_then(Value::as_i64);
    match (at(0), at(1)) {
        (Some(n), Some(d)) if n > 0 && d > 0 => (n, d),
        _ => (30, 1),
    }
}

pub fn flicks(v: &Value, doc: &Value) -> Option<i64> {
    v.as_i64().or_else(|| {
        let (n, d) = rate(doc);
        let ctx = TimeContext {
            frame_rate: (n as u32, d as u32),
            ..TimeContext::default()
        };
        Time::parse(v.as_str()?).ok()?.resolve(&ctx).ok()
    })
}

impl Rule {
    pub fn of(v: &Value, doc: &Value) -> Rule {
        let bones = v.get("bones").and_then(Value::as_array).map(|b| {
            b.iter()
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect()
        });
        Rule {
            bones: bones.unwrap_or_else(|| vec!["foot_l".into(), "foot_r".into()]),
            height: v.get("height").and_then(Value::as_f64).unwrap_or(0.03),
            speed: v.get("speed").and_then(Value::as_f64).unwrap_or(0.05),
            min_gap: v
                .get("min_gap")
                .and_then(|g| flicks(g, doc))
                .unwrap_or(FLICKS_PER_SECOND / 10),
        }
    }
}

pub fn placements_of<'a>(doc: &'a Value, item: &str) -> Vec<(&'a String, &'a Value)> {
    (doc.get("placements")
        .and_then(Value::as_object)
        .into_iter()
        .flatten())
    .filter(|(_, p)| p.pointer("/slots/item").and_then(Value::as_str) == Some(item))
    .collect()
}

pub fn active(lowered: &Value, placement: &str) -> Vec<i64> {
    let Ok(program) = crate::scene::program_any(lowered, None) else {
        return Vec::new();
    };
    let (n, d) = rate(lowered);
    let step = FLICKS_PER_SECOND * d / n;
    let end = lowered
        .pointer("/transport/span")
        .and_then(|s| flicks(s, lowered))
        .unwrap_or_else(|| span_end(lowered, placement));
    (0..)
        .map(|k| k * step)
        .take_while(|&t| t < end)
        .filter(|&t| {
            program
                .asset_plays(t)
                .iter()
                .any(|p| p.placement == placement)
        })
        .collect()
}

pub fn span_frames(lowered: &Value) -> Vec<i64> {
    let (n, d) = rate(lowered);
    let step = FLICKS_PER_SECOND * d / n;
    let end = (lowered.pointer("/transport/span"))
        .and_then(|s| flicks(s, lowered))
        .unwrap_or(0);
    (0..).map(|k| k * step).take_while(|&t| t < end).collect()
}

fn span_end(lowered: &Value, placement: &str) -> i64 {
    let p = &lowered["placements"][placement];
    let start = p.get("start").and_then(|s| flicks(s, lowered)).unwrap_or(0);
    let clip = p["clip"].as_str().unwrap_or_default();
    let span = (lowered["clips"][clip].get("span"))
        .and_then(|s| flicks(s, lowered))
        .unwrap_or(0);
    start + span
}

pub type Points = Vec<Vec<Option<[f64; 3]>>>;

pub fn points<E>(
    evaluate: &mut dyn FnMut(i64) -> Result<Scene, E>,
    item: &str,
    bones: &[String],
    times: &[i64],
) -> Result<Points, E> {
    let mut out = vec![Vec::with_capacity(times.len()); bones.len()];
    for &t in times {
        let scene = evaluate(t)?;
        let posed = scene.posed.iter().find(|p| p.item == item);
        for (b, bone) in bones.iter().enumerate() {
            let at = posed
                .and_then(|p| p.world_of(bone))
                .map(|m| [m[0][3], m[1][3], m[2][3]]);
            out[b].push(at);
        }
    }
    Ok(out)
}

fn speeds(p: &[[f64; 3]], step: f64) -> Vec<f64> {
    let d = |a: usize, b: usize| {
        let v = [0, 1, 2].map(|k| p[b][k] - p[a][k]);
        deep_canvas::ops::sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) / step
    };
    (0..p.len())
        .map(|k| match k {
            _ if p.len() < 2 => 0.0,
            0 => d(0, 1),
            k => d(k - 1, k),
        })
        .collect()
}

pub struct Reading {
    pub bone: String,
    pub t: i64,
    pub point: [f64; 3],
    pub speed: f64,
    pub height: f64,
}

fn runs(
    rule: &Rule,
    times: &[i64],
    points: &Points,
    step: f64,
    hit: impl Fn(f64, f64) -> bool,
    gap: i64,
) -> Vec<Reading> {
    let mut out = Vec::new();
    for (bone, track) in rule.bones.iter().zip(points) {
        let Some(p) = track.iter().copied().collect::<Option<Vec<[f64; 3]>>>() else {
            continue;
        };
        let speed = speeds(&p, step);
        let on = |k: usize| hit(p[k][1], speed[k]);
        let mut last: Option<i64> = None;
        for k in 0..p.len() {
            let rising = on(k) && (k == 0 || !on(k - 1));
            if rising && last.is_none_or(|l| times[k] - l >= gap) {
                out.push(Reading {
                    bone: bone.clone(),
                    t: times[k],
                    point: p[k],
                    speed: speed[k],
                    height: p[k][1],
                });
                last = Some(times[k]);
            }
        }
    }
    out.sort_by(|a, b| a.t.cmp(&b.t).then_with(|| a.bone.cmp(&b.bone)));
    out
}

pub fn plants(rule: &Rule, times: &[i64], points: &Points, step: f64) -> Vec<Reading> {
    let (h, s) = (rule.height, rule.speed);
    runs(
        rule,
        times,
        points,
        step,
        |y, v| y < h && v < s,
        rule.min_gap,
    )
}

pub fn slides(rule: &Rule, times: &[i64], points: &Points, step: f64) -> Vec<Reading> {
    let (h, s) = (rule.height, rule.speed);
    runs(rule, times, points, step, |y, v| y < h && v > s, 0)
}

pub fn step_seconds(doc: &Value) -> f64 {
    let (n, d) = rate(doc);
    d as f64 / n as f64
}

pub fn plant_lists<E>(
    doc: &Value,
    read: Assets<'_>,
    evaluate: &mut dyn FnMut(i64) -> Result<Scene, E>,
) -> Result<Map<String, Value>, E> {
    let lowered = super::with_spans(doc, read);
    let lowered = lowered.as_ref().unwrap_or(doc);
    let mut lists: Map<String, Value> = Map::new();
    let placed = lowered.get("placements").and_then(Value::as_object);
    for (id, p) in placed.into_iter().flatten() {
        let (Some(plants), Some(item)) = (
            p.get("plants"),
            p.pointer("/slots/item").and_then(Value::as_str),
        ) else {
            continue;
        };
        let rule = Rule::of(plants, lowered);
        let times = active(lowered, id);
        let tracks = points(evaluate, item, &rule.bones, &times)?;
        let rows = plants_rows(&rule, &times, &tracks, step_seconds(lowered));
        let list = lists
            .entry(format!("{item}.plants"))
            .or_insert_with(|| json!([]));
        if let Value::Array(all) = list {
            all.extend(rows);
            all.sort_by(|a, b| {
                (a["t"].as_i64().cmp(&b["t"].as_i64()))
                    .then_with(|| a["bone"].as_str().cmp(&b["bone"].as_str()))
            });
        }
    }
    Ok(lists)
}

fn plants_rows(rule: &Rule, times: &[i64], tracks: &Points, step: f64) -> Vec<Value> {
    plants(rule, times, tracks, step)
        .into_iter()
        .map(|r| json!({"t": r.t, "bone": r.bone, "point": r.point}))
        .collect()
}

pub struct LoopReading {
    pub pose_deg: f64,
    pub root_m: f64,
    pub bone: String,
    pub bone_deg: f64,
}

pub fn quat_angle(a: [f64; 4], b: [f64; 4]) -> f64 {
    let norm = |v: [f64; 4]| deep_canvas::ops::sqrt(v.iter().map(|x| x * x).sum::<f64>());
    let unit = |v: [f64; 4]| match norm(v) {
        n if n > 0.0 => v.map(|x| x / n),
        _ => [0.0, 0.0, 0.0, 1.0],
    };
    let (a, b) = (unit(a), unit(b));
    let dot: f64 = (0..4).map(|k| a[k] * b[k]).sum();
    let s = if dot < 0.0 { -1.0 } else { 1.0 };
    let diff = norm([0, 1, 2, 3].map(|k| a[k] - s * b[k]));
    let sum = norm([0, 1, 2, 3].map(|k| a[k] + s * b[k]));
    deep_canvas::ops::deg(4.0 * deep_canvas::ops::atan2(diff, sum))
}

pub fn loop_reading(sk: &Skeleton, clip: usize) -> LoopReading {
    let play = |seconds: f64| Play {
        clip,
        seconds,
        weight: 1.0,
        add: false,
        from: None,
        mask: None,
        mirror: None,
        lap: None,
        mix: false,
    };
    let first = sk.locals(&[play(0.0)]);
    let last = sk.locals(&[play(sk.clips[clip].seconds)]);
    let mut out = LoopReading {
        pose_deg: 0.0,
        root_m: 0.0,
        bone: String::new(),
        bone_deg: 0.0,
    };
    for (b, (a, z)) in first.iter().zip(&last).enumerate() {
        let deg = match (a, z) {
            (Local::Trs(a), Local::Trs(z)) => quat_angle(a.r, z.r),
            (a, z) => angle_between(&matrix(a), &matrix(z)),
        };
        if deg > out.pose_deg {
            out.pose_deg = deg;
            out.bone_deg = deg;
            out.bone = sk.bones[b].id.clone();
        }
    }
    if let Some(root) = sk.root_joint(0) {
        let (a, z) = (matrix(&first[root]), matrix(&last[root]));
        let d = [0, 1, 2].map(|k| z[k][3] - a[k][3]);
        out.root_m = deep_canvas::ops::sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
    }
    out
}

fn matrix(l: &Local) -> [[f64; 4]; 3] {
    match l {
        Local::Matrix(m) => *m,
        Local::Trs(t) => trs_matrix(t),
    }
}
