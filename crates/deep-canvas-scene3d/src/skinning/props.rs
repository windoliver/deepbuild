use std::collections::BTreeMap;

use deep_canvas_motion::program::Program;
use serde_json::Value;

use super::solve::{add, from_euler_degrees, origin, point, scaled, sub, IDENTITY_Q, V3};
use super::Around;
use crate::gltf::planted;
use crate::gltf::skinned::{mul, trs_matrix, Local, Skeleton, Trs, M34};
use crate::scene::Assets;

fn vec3(v: Option<&Value>, default: f64) -> V3 {
    match v {
        Some(Value::Array(l)) => {
            [0, 1, 2].map(|k| l.get(k).and_then(Value::as_f64).unwrap_or(default))
        }
        Some(n) => [n.as_f64().unwrap_or(default); 3],
        None => [default; 3],
    }
}

fn scaled_after_rotating(
    skeleton: &Skeleton,
    locals: &[Local],
    worlds: &[M34],
    model: &M34,
    n: usize,
) -> M34 {
    let parent = skeleton.parent[n].map_or(*model, |p| mul(model, &worlds[p]));
    let Local::Trs(l) = locals[n] else {
        return mul(model, &worlds[n]);
    };
    let turn = trs_matrix(&Trs {
        t: [0.0; 3],
        r: l.r,
        s: [1.0; 3],
    });
    let stretch = trs_matrix(&Trs {
        t: l.t,
        r: IDENTITY_Q,
        s: l.s,
    });
    mul(&parent, &mul(&stretch, &turn))
}

fn kind(c: &Value) -> &str {
    c.get("kind").and_then(Value::as_str).unwrap_or_default()
}

pub fn held(
    around: &Around<'_, '_>,
    (item, skeleton): (&str, &Skeleton),
    (locals, worlds, model): (&[Local], &[M34], &M34),
) -> Result<Vec<(String, M34)>, String> {
    let list: Vec<(&String, &Value)> = (around.doc.get("constraints").and_then(Value::as_object))
        .into_iter()
        .flatten()
        .collect();
    let prefix = format!("{item}#");
    let mut out = Vec::new();
    for (_, c) in list.iter().filter(|(_, c)| kind(c) == "child_of") {
        let parent = c.get("parent").and_then(Value::as_str);
        let (Some(bone), Some(owner)) = (
            parent.and_then(|p| p.strip_prefix(&prefix)),
            c.get("owner").and_then(Value::as_str),
        ) else {
            continue;
        };
        let n = skeleton
            .bone(bone)
            .ok_or(format!("ref_unresolved: {bone}"))?;
        let holder = match planted("prop_scales_after_rotating") {
            true => scaled_after_rotating(skeleton, locals, worlds, model, n),
            false => mul(model, &worlds[n]),
        };
        let (_, prop) = (around.items)(owner).ok_or(format!("ref_unresolved: {owner}"))?;
        let at = prop.get("at");
        let own = Trs {
            t: vec3(at.and_then(|a| a.get("pos")), 0.0),
            r: from_euler_degrees(vec3(at.and_then(|a| a.get("rot")), 0.0)),
            s: vec3(at.and_then(|a| a.get("scale")), 1.0),
        };
        let mut world = mul(&holder, &trs_matrix(&own));
        let mut rest: Vec<(&String, &Value)> = (list.iter().copied())
            .filter(|(_, o)| {
                o.get("owner").and_then(Value::as_str) == Some(owner) && kind(o) != "child_of"
            })
            .collect();
        if planted("constraints_sorted_by_kind") {
            rest.sort_by_key(|(_, o)| kind(o));
        }
        for (id, o) in rest {
            let bad = || format!("out_of_range: constraints/{id}");
            let located = o.get("what").and_then(Value::as_str) == Some("location");
            let world_space = o
                .get("space")
                .and_then(Value::as_str)
                .is_none_or(|s| s == "world");
            if !located || !world_space {
                return Err(bad());
            }
            let mut p = origin(&world);
            match kind(o) {
                "copy" => {
                    let target = o.get("target").and_then(Value::as_str).ok_or_else(bad)?;
                    let (m, _) =
                        (around.items)(target).ok_or(format!("ref_unresolved: {target}"))?;
                    let goal = match planted("copy_target_in_bone_space") {
                        true => point(&holder, origin(&m)),
                        false => origin(&m),
                    };
                    let w = o.get("influence").and_then(Value::as_f64).unwrap_or(1.0);
                    p = add(p, scaled(sub(goal, p), w));
                }
                "limit" => {
                    let bounds = o.get("bounds").and_then(Value::as_array).ok_or_else(bad)?;
                    for (k, b) in bounds.iter().enumerate().take(3) {
                        let pair = b.as_array().map(|r| {
                            (
                                r.first().and_then(Value::as_f64),
                                r.get(1).and_then(Value::as_f64),
                            )
                        });
                        if let Some((lo, hi)) = pair {
                            p[k] = p[k].max(lo.unwrap_or(f64::MIN)).min(hi.unwrap_or(f64::MAX));
                        }
                    }
                }
                _ => return Err(bad()),
            }
            (0..3).for_each(|r| world[r][3] = p[r]);
        }
        out.push((owner.to_string(), world));
    }
    Ok(out)
}

pub fn drawn(
    read: Option<Assets<'_>>,
    around: &Around<'_, '_>,
    (program, t): (&Program, i64),
) -> BTreeMap<String, M34> {
    let mut out = BTreeMap::new();
    let Some(read) = read else {
        return out;
    };
    let all = around.doc.get("constraints").and_then(Value::as_object);
    let mut holders: Vec<&str> = (all.into_iter().flatten())
        .filter(|(_, c)| kind(c) == "child_of")
        .filter_map(|(_, c)| c.get("parent")?.as_str()?.split_once('#').map(|(h, _)| h))
        .collect();
    holders.dedup();
    for holder in holders {
        let Some((model, item)) = (around.items)(holder) else {
            continue;
        };
        let params = item.get("params").unwrap_or(&Value::Null);
        let Some(sha) = params.get("sha256").and_then(Value::as_str) else {
            continue;
        };
        if let Ok(Some(p)) = super::posed(read, (sha, around, params), holder, &model, (program, t))
        {
            out.extend(p.held);
        }
    }
    out
}
