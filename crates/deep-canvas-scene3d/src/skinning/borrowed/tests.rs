use std::sync::Arc;

use super::borrowed;
use crate::gltf::skinned::{Bone, Local, Skeleton, Trs};

struct Joint {
    id: &'static str,
    parent: Option<usize>,
    t: [f64; 3],
    s: [f64; 3],
}

fn joint(id: &'static str, parent: Option<usize>, t: [f64; 3]) -> Joint {
    Joint {
        id,
        parent,
        t,
        s: [1.0; 3],
    }
}

fn skeleton(joints: &[Joint]) -> Skeleton {
    Skeleton {
        bones: (joints.iter().enumerate())
            .map(|(n, j)| Bone {
                id: j.id.into(),
                node: n,
                name: Some(j.id.into()),
                joint: true,
            })
            .collect(),
        parent: joints.iter().map(|j| j.parent).collect(),
        rest: (joints.iter())
            .map(|j| {
                Local::Trs(Trs {
                    t: j.t,
                    r: [0.0, 0.0, 0.0, 1.0],
                    s: j.s,
                })
            })
            .collect(),
        order: (0..joints.len()).collect(),
        skins: Vec::new(),
        skinned: Vec::new(),
        clips: Vec::new(),
        boxes: Vec::new(),
        materials: Vec::new(),
    }
}

fn legs() -> Vec<Joint> {
    vec![
        joint("hips", None, [0.0, 1.0, 0.0]),
        joint("leg_l", Some(0), [0.12, -0.1, 0.0]),
        joint("leg_r", Some(0), [-0.12, -0.1, 0.0]),
    ]
}

fn refusal(target: Vec<Joint>, source: Vec<Joint>) -> Option<String> {
    borrowed(&skeleton(&target), Arc::new(skeleton(&source))).err()
}

#[test]
fn a_source_whose_joints_and_rests_agree_by_id_is_lent_by_id_whatever_its_table_order() {
    let mut swapped = legs();
    swapped.swap(1, 2);
    let lent = borrowed(&skeleton(&legs()), Arc::new(skeleton(&swapped))).expect("lent");
    assert_eq!(lent.nodes, [Some(0), Some(2), Some(1)]);
}

#[test]
fn a_rest_translation_off_by_0_2_mm_is_refused_naming_that_bone() {
    let mut drifted = legs();
    drifted[1].t[0] += 0.0002;
    assert_eq!(refusal(legs(), drifted).as_deref(), Some("leg_l"));
}

#[test]
fn a_joint_under_another_parent_is_refused_though_its_local_rest_agrees() {
    let mut rehung = legs();
    rehung[2].parent = Some(1);
    assert_eq!(refusal(legs(), rehung).as_deref(), Some("leg_r"));
}

#[test]
fn a_joint_rest_at_another_scale_is_refused() {
    let mut scaled = legs();
    scaled[1].s = [2.0; 3];
    assert_eq!(refusal(legs(), scaled).as_deref(), Some("leg_l"));
}
