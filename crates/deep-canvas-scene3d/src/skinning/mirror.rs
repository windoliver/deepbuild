use super::solve::{length, origin, sub, V3};
use crate::gltf::skinned::Skeleton;

fn other_side(id: &str) -> Option<String> {
    match (id.strip_suffix("_l"), id.strip_suffix("_r")) {
        (Some(b), _) => Some(format!("{b}_r")),
        (_, Some(b)) => Some(format!("{b}_l")),
        _ => None,
    }
}

pub fn pairs(skeleton: &Skeleton) -> Result<Vec<usize>, String> {
    let rest = skeleton.worlds_of(&skeleton.rest);
    let at = |n: usize| origin(&rest[n]);
    let bones = &skeleton.bones;
    let joints: Vec<usize> = (0..bones.len()).filter(|n| bones[*n].joint).collect();
    let ys = || joints.iter().map(|n| at(*n)[1]);
    let height = ys().fold(f64::MIN, f64::max) - ys().fold(f64::MAX, f64::min);
    let plane = joints.first().map_or(0.0, |n| at(*n)[0]);
    let reach = |n: usize| {
        let child = skeleton
            .order
            .iter()
            .find(|c| skeleton.parent[**c] == Some(n));
        child.map_or(0.0, |c| length(sub(at(*c), at(n))))
    };
    let mut map: Vec<usize> = (0..bones.len()).collect();
    for &n in &joints {
        let id = &bones[n].id;
        let Some(other) = other_side(id) else {
            continue;
        };
        let Some(m) = skeleton.bone(&other) else {
            return Err(format!("skeleton_mismatch: {id}"));
        };
        map[n] = m;
        let (here, there) = (reach(n), reach(m));
        let p = at(n);
        let reflected: V3 = [2.0 * plane - p[0], p[1], p[2]];
        let uneven = (here - there).abs() > 0.01 * here.max(there);
        if uneven || length(sub(reflected, at(m))) > 0.01 * height {
            return Err(format!(
                "skeleton_mismatch: {id} {here:.4} m, {other} {there:.4} m"
            ));
        }
    }
    Ok(map)
}
