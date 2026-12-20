use deep_canvas::grammar::FLICKS_PER_SECOND;
use deep_canvas::ops;
use deep_canvas::registry::{Raised, Report};
use deep_canvas_scene3d::gltf::skinned::{rotation_of, Skeleton, IDENTITY, M34};
use deep_canvas_scene3d::scene::{placed_at, program_any};
use deep_canvas_scene3d::skinning::{self, tracks};
use serde_json::{json, Value};

use crate::animation::{item_of, placements, read};
use crate::scene::blocked;

pub const KIND: &str = "animation.limits";
pub const PLANTED_KEYS_ONLY: &str = "limits_keys_only";

type M3 = [[f64; 3]; 3];

struct Limit {
    bone: String,
    node: usize,
    swing: [f64; 2],
    twist: [f64; 2],
}

struct BoneMap {
    profile: String,
    key: String,
    asset: String,
    limits: Vec<Limit>,
}

struct Past {
    bone: String,
    part: &'static str,
    deg: f64,
    range: [f64; 2],
    by: f64,
    t: i64,
    clip_s: f64,
}

fn range(v: &Value) -> Option<[f64; 2]> {
    Some([v.get(0)?.as_f64()?, v.get(1)?.as_f64()?])
}

fn bone_map(bytes: &[u8]) -> Option<BoneMap> {
    let v: Value = serde_json::from_slice(bytes).ok()?;
    let limits: Vec<Limit> = (v.get("limits")?.as_object()?.iter())
        .filter_map(|(bone, l)| {
            Some(Limit {
                bone: bone.clone(),
                node: v["bones"][bone]["node"].as_u64()? as usize,
                swing: range(l.get("swing")?)?,
                twist: range(l.get("twist")?)?,
            })
        })
        .collect();
    if limits.is_empty() {
        return None;
    }
    Some(BoneMap {
        profile: v.get("profile")?.as_str()?.to_string(),
        key: v.get("profile_key")?.as_str()?.to_string(),
        asset: v.get("asset")?.as_str()?.to_string(),
        limits,
    })
}

fn transpose(m: &M3) -> M3 {
    [0, 1, 2].map(|r| [0, 1, 2].map(|c| m[c][r]))
}

fn mul(a: &M3, b: &M3) -> M3 {
    [0, 1, 2].map(|r| [0, 1, 2].map(|c| (0..3).map(|k| a[r][k] * b[k][c]).sum()))
}

fn apply(m: &M3, v: [f64; 3]) -> [f64; 3] {
    [0, 1, 2].map(|r| (0..3).map(|k| m[r][k] * v[k]).sum())
}

fn unit(v: [f64; 3]) -> Option<[f64; 3]> {
    let n = ops::sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
    (n > 1e-12).then(|| v.map(|x| x / n))
}

fn quat_of(m: &M3) -> [f64; 4] {
    let trace = m[0][0] + m[1][1] + m[2][2];
    let q = if trace > 0.0 {
        let s = ops::sqrt(trace + 1.0) * 2.0;
        [
            (m[2][1] - m[1][2]) / s,
            (m[0][2] - m[2][0]) / s,
            (m[1][0] - m[0][1]) / s,
            0.25 * s,
        ]
    } else if m[0][0] > m[1][1] && m[0][0] > m[2][2] {
        let s = ops::sqrt(1.0 + m[0][0] - m[1][1] - m[2][2]) * 2.0;
        [
            0.25 * s,
            (m[0][1] + m[1][0]) / s,
            (m[0][2] + m[2][0]) / s,
            (m[2][1] - m[1][2]) / s,
        ]
    } else if m[1][1] > m[2][2] {
        let s = ops::sqrt(1.0 + m[1][1] - m[0][0] - m[2][2]) * 2.0;
        [
            (m[0][1] + m[1][0]) / s,
            0.25 * s,
            (m[1][2] + m[2][1]) / s,
            (m[0][2] - m[2][0]) / s,
        ]
    } else {
        let s = ops::sqrt(1.0 + m[2][2] - m[0][0] - m[1][1]) * 2.0;
        [
            (m[0][2] + m[2][0]) / s,
            (m[1][2] + m[2][1]) / s,
            0.25 * s,
            (m[1][0] - m[0][1]) / s,
        ]
    };
    match q[3] < 0.0 {
        true => q.map(|x| -x),
        false => q,
    }
}

fn swing_twist(q: [f64; 4], axis: [f64; 3]) -> (f64, f64) {
    let p = q[0] * axis[0] + q[1] * axis[1] + q[2] * axis[2];
    let half = ops::sqrt(q[3] * q[3] + p * p).min(1.0);
    (
        ops::deg(2.0 * ops::acos(half)),
        ops::deg(2.0 * ops::atan2(p, q[3])),
    )
}

fn local(sk: &Skeleton, worlds: &[M34], n: usize) -> M3 {
    let own = rotation_of(&worlds[n]);
    match sk.parent[n] {
        Some(p) => mul(&transpose(&rotation_of(&worlds[p])), &own),
        None => own,
    }
}

fn at(m: &M34) -> [f64; 3] {
    [m[0][3], m[1][3], m[2][3]]
}

fn axis(sk: &Skeleton, rest: &[M34], n: usize) -> [f64; 3] {
    let children: Vec<usize> = (0..sk.parent.len())
        .filter(|&c| sk.parent[c] == Some(n))
        .collect();
    let child = (children.iter().copied())
        .find(|&c| sk.bones[c].joint)
        .or(children.first().copied());
    let offset = match (child, sk.parent[n]) {
        (Some(c), _) => Some((at(&rest[c]), at(&rest[n]))),
        (None, Some(p)) => Some((at(&rest[n]), at(&rest[p]))),
        _ => None,
    };
    offset
        .and_then(|(to, from)| {
            let d = [0, 1, 2].map(|k| to[k] - from[k]);
            unit(apply(&transpose(&rotation_of(&rest[n])), d))
        })
        .unwrap_or([0.0, 1.0, 0.0])
}

fn past(deg: f64, r: [f64; 2]) -> f64 {
    (deg - r[1]).max(r[0] - deg).max(0.0)
}

fn key_times(sk: &Skeleton, animation: &str) -> Vec<f64> {
    let Some(clip) = sk.clip_named(animation).and_then(|c| sk.clips.get(c)) else {
        return Vec::new();
    };
    clip.samplers
        .iter()
        .flat_map(|s| s.input.iter().copied())
        .collect()
}

fn worst(sk: &Skeleton, map: &BoneMap, frames: &[(i64, f64, Vec<M34>)]) -> Vec<Past> {
    let rest = sk.worlds(&[]);
    let mut out = Vec::new();
    for l in map.limits.iter().filter(|l| l.node < sk.parent.len()) {
        let a = axis(sk, &rest, l.node);
        let still = transpose(&local(sk, &rest, l.node));
        let mut found: Option<Past> = None;
        for (t, clip_s, worlds) in frames {
            let q = quat_of(&mul(&still, &local(sk, worlds, l.node)));
            let (swing, twist) = swing_twist(q, a);
            for (part, deg, range) in [("swing", swing, l.swing), ("twist", twist, l.twist)] {
                let by = past(deg, range);
                if by > 1e-9 && found.as_ref().is_none_or(|f| by > f.by) {
                    found = Some(Past {
                        bone: l.bone.clone(),
                        part,
                        deg,
                        range,
                        by,
                        t: *t,
                        clip_s: *clip_s,
                    });
                }
            }
        }
        out.extend(found);
    }
    out
}

pub fn report(lowered: &Value, input: &Value) -> Report {
    let mut out = Report::default();
    let item = match item_of(input, KIND) {
        Ok(i) => i,
        Err(b) => {
            out.blocked.push(b);
            return out;
        }
    };
    let ids = match placements(lowered, input, &item, KIND) {
        Ok(ids) => ids,
        Err(b) => {
            out.blocked.push(b);
            return out;
        }
    };
    let read = read(input);
    let sha = lowered["items"][&item]["params"]["sha256"].as_str();
    let from = input.get("from").and_then(Value::as_str);
    let map = from.and_then(&read).and_then(|b| bone_map(&b));
    let skeleton = sha.and_then(|s| skinning::skeleton(&read, s).ok());
    let spanned = skinning::with_spans(lowered, &read);
    let doc = spanned.as_ref().unwrap_or(lowered);
    let program = program_any(doc, None).ok();
    let found = (map, skeleton, sha, program, doc.as_object());
    let (Some(map), Some(sk), Some(sha), Some(program), Some(fields)) = found else {
        out.blocked.push(blocked(
            "not_found",
            KIND,
            std::slice::from_ref(&item),
            "from",
        ));
        return out;
    };
    if map.asset != sha {
        out.blocked.push(blocked(
            "out_of_range",
            KIND,
            std::slice::from_ref(&item),
            "from",
        ));
        return out;
    }
    let keys_only = input.get("planted").and_then(Value::as_str) == Some(PLANTED_KEYS_ONLY);
    let (n, d) = tracks::rate(doc);
    let half = FLICKS_PER_SECOND as f64 * d as f64 / n as f64 / 2.0;
    for id in ids {
        let clip = lowered["placements"][&id]["clip"]
            .as_str()
            .unwrap_or_default();
        let animation = lowered["clips"][clip]["from_asset"]["animation"]
            .as_str()
            .unwrap_or_default();
        let keys = key_times(&sk, animation);
        let mut frames = Vec::new();
        for t in tracks::active(doc, &id) {
            let local = program
                .asset_plays(t)
                .into_iter()
                .find(|p| p.placement == id)
                .map(|p| p.local as f64);
            let Some(local) = local else { continue };
            let clip_s = local / FLICKS_PER_SECOND as f64;
            if keys_only
                && !keys
                    .iter()
                    .any(|k| (k * FLICKS_PER_SECOND as f64 - local).abs() <= half)
            {
                continue;
            }
            let placed = placed_at(doc, t).unwrap_or_default();
            let near = |o: &str| placed.iter().find(|p| p.0 == o).map(|(_, v, m)| (*m, v));
            let around = skinning::Around::new(fields, &near, Default::default());
            let listed = (sha, &around, &doc["items"][&item]["params"]);
            match skinning::posed(&read, listed, &item, &IDENTITY, (&*program, t)) {
                Ok(Some(p)) => frames.push((t, clip_s, p.worlds)),
                _ => {
                    let path = format!("items/{item}");
                    out.blocked.push(blocked(
                        "not_found",
                        KIND,
                        std::slice::from_ref(&item),
                        &path,
                    ));
                    return out;
                }
            }
        }
        let found = worst(&sk, &map, &frames);
        out.results.push(json!({
            "item": item, "placement": id, "clip": clip, "frames": frames.len(),
            "profile": {"name": map.profile, "key": map.key}, "pass": found.is_empty(),
        }));
        for f in found {
            let t_s = f.t as f64 / FLICKS_PER_SECOND as f64;
            let actual = json!({
                "clip": clip, "animation": animation, "bone": f.bone, "part": f.part,
                "deg": f.deg, "range": f.range, "t": t_s, "clip_s": f.clip_s,
            });
            let raised = Raised {
                actual: Some(actual.clone()),
                code: KIND,
                severity: "error",
                path: format!("placements/{id}/clip"),
                what: format!(
                    "the clip {clip} ({animation}) turns {} {:.1} degrees in {} at {t_s:.3} s ({:.3} s into the clip); the profile {} holds its {} within [{}, {}] degrees",
                    f.bone, f.deg, f.part, f.clip_s, map.profile, f.part, f.range[0], f.range[1]
                ),
                fix_ops: None,
            };
            out.raised.push((item.clone(), raised, actual));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::walk_fixtures::{rig, walker};

    #[test]
    fn a_walk_whose_bones_cant_be_posed_is_blocked_not_passed() {
        let bytes = rig([0.0, 0.0, 0.0, 1.0]);
        let sha = deep_canvas::canon::sha256_hex(&bytes);
        let map = json!({"profile": "humanoid", "profile_key": "k", "asset": sha,
            "bones": {"hips": {"node": 0}}, "limits": {"hips": {"swing": [0, 30], "twist": [-30, 30]}}});
        let map = serde_json::to_vec(&map).expect("a bone map");
        let from = deep_canvas::canon::sha256_hex(&map);
        let mut doc = walker("unposed", &sha, false);
        doc["assets"]["rig"]["bone_map"] = json!("0".repeat(64));
        let mut input = json!({"kind": KIND, "item": "walker", "from": from, "assets": {}});
        input["assets"][&sha] = json!(deep_canvas::base64::encode(&bytes));
        input["assets"][&from] = json!(deep_canvas::base64::encode(&map));
        let read = report(&doc, &input);
        let unposed =
            json!({"code": "not_found", "kind": KIND, "ids": ["walker"], "path": "items/walker"});
        assert_eq!(read.blocked, vec![unposed]);
        assert!(
            read.results.iter().all(|r| r["pass"] != json!(true)),
            "{:?}",
            read.results
        );
    }
}
