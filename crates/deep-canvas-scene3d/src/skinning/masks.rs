use super::placed::Placed;
use crate::gltf::skinned::Skeleton;

pub const CHAINS: [(&str, &[&str]); 6] = [
    ("arm_l", &["upper_arm_l", "lower_arm_l", "hand_l"]),
    ("arm_r", &["upper_arm_r", "lower_arm_r", "hand_r"]),
    ("leg_l", &["upper_leg_l", "lower_leg_l", "foot_l"]),
    ("leg_r", &["upper_leg_r", "lower_leg_r", "foot_r"]),
    ("spine", &["spine", "chest", "upper_chest"]),
    ("head", &["neck", "head"]),
];

pub fn chain(skeleton: &Skeleton, name: &str) -> Option<Vec<usize>> {
    let (_, bones) = CHAINS.iter().find(|(c, _)| *c == name)?;
    let found: Vec<usize> = bones.iter().filter_map(|b| skeleton.bone(b)).collect();
    (!found.is_empty()).then_some(found)
}

pub fn bare(name: &str) -> &str {
    name.rsplit_once('#').map_or(name, |(_, bone)| bone)
}

fn named(skeleton: &Skeleton, name: &str) -> Result<Vec<usize>, String> {
    let bone = bare(name);
    match skeleton.bone(bone) {
        Some(n) => Ok(vec![n]),
        None => chain(skeleton, bone).ok_or_else(|| bone.to_string()),
    }
}

fn with_below(skeleton: &Skeleton, bits: &mut [bool], roots: &[usize], below: bool) {
    for &r in roots {
        bits[r] = true;
    }
    if !below {
        return;
    }
    for &n in &skeleton.order {
        if let Some(p) = skeleton.parent[n] {
            if bits[p] && roots.iter().any(|r| is_below(skeleton, n, *r)) {
                bits[n] = true;
            }
        }
    }
}

pub fn is_below(skeleton: &Skeleton, mut n: usize, root: usize) -> bool {
    let mut steps = 0;
    while let Some(p) = skeleton.parent[n] {
        if p == root {
            return true;
        }
        n = p;
        steps += 1;
        if steps > skeleton.parent.len() {
            return false;
        }
    }
    false
}

pub fn compiled(skeleton: &Skeleton, placed: &Placed) -> Result<Option<Vec<bool>>, String> {
    if placed.only.is_none() && placed.mask.is_none() && placed.except.is_empty() {
        return Ok(None);
    }
    let n = skeleton.bones.len();
    let within = |list: &[String], below: bool| {
        let mut bits = vec![false; n];
        let bones = |name: &&String| !super::faces::morph_name(skeleton, bare(name));
        for name in list.iter().filter(bones) {
            with_below(skeleton, &mut bits, &named(skeleton, name)?, below);
        }
        Ok::<_, String>(bits)
    };
    let kept = |list: &Option<Vec<String>>, below: bool| match list {
        Some(list) => within(list, below),
        None => Ok(vec![true; n]),
    };
    let only = kept(&placed.only, placed.with_descendants)?;
    let mask = kept(&placed.mask, false)?;
    let except = within(&placed.except, placed.with_descendants)?;
    let on = |k: usize| only[k] && mask[k] && !except[k];
    Ok(Some((0..n).map(on).collect()))
}
