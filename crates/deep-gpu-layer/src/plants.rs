use deep_scene3d_render::lens_resample;

use crate::session3::PLANTED;
use crate::Planted;

pub(crate) fn previous_pose(p: Option<Planted>) -> bool {
    [19, 24, 25]
        .map(|i| Some(Planted::Named(PLANTED[i])))
        .contains(&p)
}

pub(crate) fn lens_planted(p: Option<Planted>) -> lens_resample::Planted {
    match p {
        Some(Planted::Named(name)) => lens_resample::Planted::named(name),
        _ => lens_resample::Planted::None,
    }
}
