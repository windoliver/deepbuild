use std::collections::BTreeMap;

use deep_canvas_scene3d::scene::Scene;

use crate::set::Set;
use crate::{Batch, Planted, SetKey, NO_CAST};

pub(crate) const KIND: u8 = 6;

pub(crate) fn kind(drawn: bool, own: u8) -> u8 {
    if drawn {
        own
    } else {
        KIND
    }
}

pub(crate) fn flags(drawn: bool, planted: &Planted) -> u32 {
    if !drawn && planted.left_out_casts_nothing {
        NO_CAST
    } else {
        0
    }
}

pub(crate) fn backed_by_sky(scene: &Scene) -> bool {
    scene.sky.as_ref().is_some_and(|s| s.draws_background())
}

pub(crate) fn shows_sky(scene: &Scene) -> bool {
    let drawn = scene.sky.iter().any(|s| scene.camera.draws(&s.id));
    drawn && backed_by_sky(scene)
}

impl Batch {
    pub(crate) fn sets(&mut self, drawn: bool) -> &mut BTreeMap<SetKey, Set> {
        if drawn {
            &mut self.solids
        } else {
            &mut self.casters
        }
    }
}
