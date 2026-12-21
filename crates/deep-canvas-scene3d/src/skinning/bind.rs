use serde_json::Value;

use super::{solve, Posed};
use crate::geom::Mesh;
use crate::gltf::skinned::{mul, trs_matrix, Local, M34};
use crate::scene::{Refused, SolidOp};

pub fn in_bind_space(op: &SolidOp) -> bool {
    params(op).get("vertex_space").and_then(Value::as_str) == Some("bind")
}

pub fn reach(op: &SolidOp) -> f64 {
    match crate::gltf::planted("bone_boxes_ungrown") {
        true => 0.0,
        false => (params(op).get("offset_max").and_then(Value::as_f64)).unwrap_or(0.0),
    }
}

fn params(op: &SolidOp) -> &Value {
    op.item.get("params").unwrap_or(&Value::Null)
}

fn inputs_from<'a>(op: &'a SolidOp, key: &str) -> Vec<(&'a str, &'a Value)> {
    let mut out: Vec<(&str, &Value)> = (params(op).get("inputs").and_then(Value::as_object))
        .into_iter()
        .flatten()
        .filter_map(|(name, i)| Some((name.as_str(), i.get("from")?.get(key)?)))
        .collect();
    out.sort_by_key(|(name, _)| *name);
    out
}

fn input_path(op: &SolidOp, name: &str) -> String {
    format!("items/{}/params/inputs/{name}", op.id)
}

pub fn admitted(op: &SolidOp, id: &str, skinned: bool, mesh: &Mesh) -> Result<(), Refused> {
    if !in_bind_space(op) {
        return Ok(());
    }
    if !skinned {
        let first = inputs_from(op, "bone").into_iter().next();
        let first = first.or_else(|| inputs_from(op, "attribute").into_iter().next());
        if let Some((name, _)) = first {
            return Err(Refused {
                code: "ref_unresolved",
                path: input_path(op, name),
            });
        }
        return Ok(());
    }
    for (_, a) in inputs_from(op, "attribute") {
        let name = a.get("name").and_then(Value::as_str).unwrap_or("");
        let held = [name.to_string(), format!("{name}.x")];
        if !held.iter().any(|k| mesh.attributes.contains_key(k)) {
            return Err(Refused {
                code: "ref_unresolved",
                path: format!("items/{id}/attributes/{name}"),
            });
        }
    }
    for (name, b) in inputs_from(op, "bone") {
        let of = b.get("of").and_then(Value::as_str).unwrap_or("");
        if of.split_once('#').map(|(item, _)| item) != Some(id) {
            return Err(Refused {
                code: "ref_unresolved",
                path: input_path(op, name),
            });
        }
    }
    Ok(())
}

pub fn bones(op: &SolidOp, posed: &Posed, skin: usize) -> Result<Vec<M34>, Refused> {
    let sk = &posed.skeleton;
    let mut out = Vec::new();
    for (name, b) in inputs_from(op, "bone") {
        let refused = || Refused {
            code: "ref_unresolved",
            path: input_path(op, name),
        };
        let of = b.get("of").and_then(Value::as_str).unwrap_or("");
        let bone = of.split_once('#').map_or("", |(_, bone)| bone);
        let n = sk.bone(bone).ok_or_else(refused)?;
        let m = match b.get("what").and_then(Value::as_str) {
            Some("palette") => {
                let held = sk.skins.get(skin).and_then(|s| {
                    let slot = s.joints.iter().position(|j| *j == n)?;
                    Some(s.inverse_bind[slot])
                });
                let inverse_bind = match held {
                    Some(m) => m,
                    None => {
                        solve::inverse(&sk.worlds_of(&sk.locals(&[]))[n]).ok_or_else(refused)?
                    }
                };
                mul(&posed.worlds[n], &inverse_bind)
            }
            _ => {
                let parent =
                    sk.parent[n].map_or(crate::gltf::skinned::IDENTITY, |p| posed.worlds[p]);
                let local = mul(
                    &solve::inverse(&parent).ok_or_else(refused)?,
                    &posed.worlds[n],
                );
                let rest = match &sk.rest[n] {
                    Local::Matrix(m) => *m,
                    Local::Trs(l) => trs_matrix(l),
                };
                mul(&local, &solve::inverse(&rest).ok_or_else(refused)?)
            }
        };
        out.push(m);
    }
    Ok(out)
}
