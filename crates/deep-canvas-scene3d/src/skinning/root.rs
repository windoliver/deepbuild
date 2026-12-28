use deep_canvas_motion::program::Program;
use serde_json::{json, Map, Value};

use super::placed::{placed, Placed, Root};
use super::solve::{linear, point, unit, V3};
use super::Around;
use crate::gltf::skinned::{Local, Play, Skeleton, M34};

const FLICKS: f64 = deep_canvas::grammar::FLICKS_PER_SECOND as f64;

pub fn root_bone(skeleton: &Skeleton) -> Option<usize> {
    let joint = |n: &usize| skeleton.bones[*n].joint;
    skeleton
        .root_joint(0)
        .or_else(|| skeleton.order.iter().copied().find(joint))
}

pub fn root_at(skeleton: &Skeleton, play: &Play, seconds: f64, root: usize) -> V3 {
    let at = Play {
        seconds,
        weight: 1.0,
        add: false,
        mask: None,
        lap: None,
        mix: false,
        ..play.clone()
    };
    match skeleton.locals(std::slice::from_ref(&at))[root] {
        Local::Trs(l) => l.t,
        Local::Matrix(m) => [m[0][3], m[1][3], m[2][3]],
    }
}

pub fn travel(skeleton: &Skeleton, play: &Play, seconds: f64, root: usize) -> f64 {
    let (a, b) = (
        root_at(skeleton, play, 0.0, root),
        root_at(skeleton, play, seconds, root),
    );
    deep_canvas::ops::hypot(b[0] - a[0], b[2] - a[2])
}

pub fn held_in_place(skeleton: &Skeleton, plays: &[(Placed, Play)], locals: &mut [Local]) {
    let Some(root) = root_bone(skeleton) else {
        return;
    };
    let moving = plays.iter().rev().find(|(p, _)| p.root != Root::Keep);
    let (Some((_, play)), Local::Trs(l)) = (moving, &mut locals[root]) else {
        return;
    };
    let base = root_at(skeleton, play, 0.0, root);
    (l.t[0], l.t[2]) = (base[0], base[2]);
}

pub fn clip_speed(skeleton: &Skeleton, animation: &str) -> Option<f64> {
    let clip = skeleton.clips.iter().position(|c| c.name == animation)?;
    let seconds = skeleton.clips[clip].seconds;
    let play = Play {
        clip,
        seconds: 0.0,
        weight: 1.0,
        add: false,
        from: None,
        mask: None,
        mirror: None,
        lap: None,
        mix: false,
    };
    let cycle = travel(skeleton, &play, seconds, root_bone(skeleton)?);
    (seconds > 0.0 && cycle > 0.0).then(|| cycle / seconds)
}

struct Leg {
    start: i64,
    from: f64,
    total: f64,
    at: f64,
}

pub struct Moved {
    pub model: M34,
    pub at: V3,
}

pub fn moved(
    (program, t): (&Program, i64),
    around: &Around<'_, '_>,
    item: &str,
    skeleton: &Skeleton,
    notices: &mut Vec<Value>,
) -> Result<Option<Moved>, String> {
    let motion = &program.motion;
    let p = program.timeline(program.position(t).0);
    let Some(root) = root_bone(skeleton) else {
        return Ok(None);
    };
    let mut along: Vec<(
        &deep_canvas_motion::doc::Placement,
        String,
        Option<f64>,
        Option<f64>,
    )> = Vec::new();
    for mp in &motion.placements {
        if !mp.bindings.iter().any(|b| b.item == item) {
            continue;
        }
        if let Root::Along { curve, speed, from } = placed(around.doc, &mp.id, item)?.root {
            along.push((mp, curve, speed, from));
        }
    }
    along.sort_by_key(|(mp, ..)| mp.start);
    let Some(curve_id) = along.first().map(|(_, c, ..)| c.clone()) else {
        return Ok(None);
    };
    let (curve_world, curve_item) =
        (around.items)(&curve_id).ok_or_else(|| format!("ref_unresolved: {curve_id}"))?;
    let params = curve_item.get("params").unwrap_or(&Value::Null);
    let curve =
        crate::curve::Curve::new(params).map_err(|_| format!("ref_unresolved: {curve_id}"))?;
    let mut legs: Vec<Leg> = Vec::new();
    for (mp, _, speed, from) in &along {
        let active = mp.active_span(motion);
        let clip = motion.clip(&mp.clip).and_then(|c| c.asset.as_ref());
        let index = clip.and_then(|(_, a)| skeleton.clips.iter().position(|c| c.name == *a));
        let mirrored = placed(around.doc, &mp.id, item)?.mirror;
        let play = Play {
            clip: index.unwrap_or(0),
            seconds: 0.0,
            weight: 1.0,
            add: false,
            from: None,
            mask: None,
            mirror: mirrored
                .then(|| super::mirror::pairs(skeleton))
                .transpose()?
                .map(std::sync::Arc::new),
            lap: None,
            mix: false,
        };
        let span = index.map_or(0.0, |k| skeleton.clips[k].seconds);
        let cycle = index.map_or(0.0, |_| travel(skeleton, &play, span, root));
        let total = match speed {
            Some(v) => v * active as f64 / FLICKS,
            None => f64::from(mp.count) * cycle,
        };
        let begin = match from {
            Some(u) => u * curve.length,
            None => legs.last().map_or(0.0, |l| l.from + l.total),
        };
        let at = match (speed, mp.local(motion, p)) {
            _ if p < mp.start => 0.0,
            _ if p >= mp.start + active => total,
            (Some(v), _) => v * (p - mp.start) as f64 / FLICKS,
            (None, Some(l)) => {
                let tau = l.local as f64 / FLICKS;
                f64::from(l.iteration) * cycle + travel(skeleton, &play, tau, root)
            }
            (None, None) => 0.0,
        };
        legs.push(Leg {
            start: mp.start,
            from: begin,
            total,
            at,
        });
    }
    let leg = legs.iter().rev().find(|l| l.start <= p).unwrap_or(&legs[0]);
    let s = leg.from + if leg.start <= p { leg.at } else { 0.0 };
    if s > curve.length + 1e-6 {
        notices.push(json!({
            "code": "path_end",
            "text": format!("items/{item} holds at the end of {curve_id}, {:.4} m along a curve {:.4} m long, at t = {t} flicks", s, curve.length),
        }));
    }
    let frame = curve.frame((s / curve.length.max(1e-12)).clamp(0.0, 1.0));
    let at = point(&curve_world, frame.point);
    let tangent = linear(&curve_world, frame.tangent);
    let [hx, _, hz] = unit([tangent[0], 0.0, tangent[2]]).unwrap_or([0.0, 0.0, 1.0]);
    let model = [
        [hz, 0.0, hx, at[0]],
        [0.0, 1.0, 0.0, at[1]],
        [-hx, 0.0, hz, at[2]],
    ];
    Ok(Some(Moved { model, at }))
}

pub fn rated(
    doc: &Map<String, Value>,
    speed_of: &dyn Fn(&str, &str) -> Option<f64>,
) -> Vec<(String, Value)> {
    let placements = doc.get("placements").and_then(Value::as_object);
    let mut out = Vec::new();
    for (id, p) in placements.into_iter().flatten() {
        let Some(speed) = p.pointer("/root/along/speed").and_then(Value::as_f64) else {
            continue;
        };
        let from = (p.get("clip").and_then(Value::as_str))
            .and_then(|c| doc.get("clips")?.get(c)?.get("from_asset"));
        let asset = from.and_then(|f| f.get("asset")?.as_str());
        let animation = from.and_then(|f| f.get("animation")?.as_str());
        let sha = asset.and_then(|a| doc.get("assets")?.get(a)?.get("sha256")?.as_str());
        if let Some(clip) = sha.zip(animation).and_then(|(s, a)| speed_of(s, a)) {
            out.push((
                id.clone(),
                json!([((speed / clip) * 1e6).round() as i64, 1_000_000]),
            ));
        }
    }
    out
}
