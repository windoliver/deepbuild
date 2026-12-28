use std::sync::Arc;

use crate::gltf::planted;
use crate::gltf::skinned::{angle_between, trs_matrix, Borrowed, Local, Skeleton, M34};
use deep_canvas::ops;

pub const REST_METRES: f64 = 1e-4;
pub const REST_DEGREES: f64 = 0.01;
pub const REST_SCALE: f64 = 1e-4;

fn matrix(l: &Local) -> M34 {
    match l {
        Local::Matrix(m) => *m,
        Local::Trs(t) => trs_matrix(t),
    }
}

fn rests_agree(a: &Local, b: &Local) -> bool {
    let (a, b) = (matrix(a), matrix(b));
    let moved = ops::sqrt((0..3).map(|r| ops::powi(a[r][3] - b[r][3], 2)).sum::<f64>());
    let scale = |m: &M34, c: usize| ops::sqrt((0..3).map(|r| m[r][c] * m[r][c]).sum::<f64>());
    let scaled = (0..3).all(|c| (scale(&a, c) - scale(&b, c)).abs() <= REST_SCALE);
    moved <= REST_METRES && scaled && angle_between(&a, &b) <= REST_DEGREES
}

fn parent_joint(sk: &Skeleton, n: usize) -> Option<&str> {
    let mut at = sk.parent[n];
    while let Some(p) = at {
        if sk.bones[p].joint {
            return Some(sk.bones[p].id.as_str());
        }
        at = sk.parent[p];
    }
    None
}

fn joint_named(sk: &Skeleton, id: &str) -> Option<usize> {
    sk.bones.iter().position(|b| b.joint && b.id == id)
}

fn first_differing(target: &Skeleton, source: &Skeleton) -> Option<String> {
    for &n in &target.order {
        let bone = &target.bones[n];
        if !bone.joint {
            continue;
        }
        match joint_named(source, &bone.id) {
            Some(m)
                if rests_agree(&target.rest[n], &source.rest[m])
                    && parent_joint(target, n) == parent_joint(source, m) => {}
            Some(m) if planted("skeleton_mismatch_names_by_position") => {
                return Some(target.bones.get(m).unwrap_or(bone).id.clone())
            }
            _ => return Some(bone.id.clone()),
        }
    }
    source
        .order
        .iter()
        .map(|&m| &source.bones[m])
        .find(|b| b.joint && joint_named(target, &b.id).is_none())
        .map(|b| b.id.clone())
}

pub fn borrowed(target: &Skeleton, source: Arc<Skeleton>) -> Result<Borrowed, String> {
    if !planted("skeleton_mismatch_unchecked") {
        if let Some(bone) = first_differing(target, &source) {
            return Err(bone);
        }
    }
    let nodes = match planted("from_asset_by_position") {
        true => (0..source.bones.len())
            .map(|n| (n < target.bones.len()).then_some(n))
            .collect(),
        false => source.bones.iter().map(|b| target.bone(&b.id)).collect(),
    };
    Ok(Borrowed {
        skeleton: source,
        nodes,
    })
}

#[cfg(test)]
mod tests;
