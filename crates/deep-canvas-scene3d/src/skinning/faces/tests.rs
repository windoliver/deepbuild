use super::super::placed::{Placed, Root};
use super::clip_weights;
use crate::gltf::skinned::{
    Clip, Interpolation, Play, Sampler, Skeleton, SkinnedNode, WeightChannel,
};

fn smiling(value: f64) -> Clip {
    Clip {
        name: "smiling".into(),
        samplers: vec![Sampler {
            input: vec![0.0, 1.0],
            output: vec![value, value],
            interpolation: Interpolation::Linear,
        }],
        channels: Vec::new(),
        pointed: Vec::new(),
        weights: vec![WeightChannel {
            node: 0,
            sampler: 0,
        }],
        seconds: 1.0,
    }
}

fn face(clips: Vec<Clip>) -> Skeleton {
    Skeleton {
        bones: Vec::new(),
        parent: Vec::new(),
        rest: Vec::new(),
        order: Vec::new(),
        skins: Vec::new(),
        skinned: vec![SkinnedNode {
            node: 0,
            skin: 0,
            primitives: Vec::new(),
            names: vec!["smile".into()],
            rest_weights: vec![0.2],
        }],
        clips,
        boxes: Vec::new(),
        materials: Vec::new(),
    }
}

fn mixed(clip: usize, weight: f64) -> Play {
    Play {
        clip,
        seconds: 0.5,
        weight,
        add: false,
        from: None,
        mask: None,
        mirror: None,
        lap: None,
        mix: true,
    }
}

#[test]
fn mixed_clips_weigh_a_morph_target_by_their_influences_in_either_order() {
    let placed = Placed {
        only: None,
        mask: None,
        except: Vec::new(),
        with_descendants: true,
        root: Root::Keep,
        mirror: false,
    };
    let skeleton = face(vec![smiling(0.8), smiling(0.4)]);
    for order in [[0, 1], [1, 0]] {
        let plays = order.map(|clip| mixed(clip, 0.5));
        let listed: Vec<(&Placed, &Play)> = plays.iter().map(|p| (&placed, p)).collect();
        let smile = clip_weights(&skeleton, &listed, (&[], None))[0][0];
        assert!((smile - 0.6).abs() < 1e-9, "{order:?} weighs {smile}");
    }
}
