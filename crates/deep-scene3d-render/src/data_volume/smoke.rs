use bytemuck::{Pod, Zeroable};
use deep_canvas_scene3d::geom::{dot, sub};
use deep_canvas_scene3d::scene::Scene;
use deep_canvas_scene3d::volume::{Kind, Smoke, Volume};

use crate::data_volume::{March, Marched};
use crate::path::v4;
use crate::volumes::lit_by;

pub(crate) const SMOKE: March = March {
    name: crate::volumes::SMOKE_MARCH,
    entry: "smoke_volume_fs",
    uniform: 35,
    grid: 36,
    bytes: std::mem::size_of::<SmokeUniform>() as u64,
};

deep_gpu::paired! { smoke_volume_uniform: "smoke_volume.wgsl", SmokeVolume;
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub struct SmokeUniform {
    center: [f32; 4],
    ax: [f32; 4],
    ay: [f32; 4],
    az: [f32; 4],
    dims: [f32; 4],
    albedo: [f32; 4],
    phase: [f32; 4],
}
}

fn marched<'a>(v: &'a Volume, s: &'a Smoke) -> Option<Marched<'a, SmokeUniform>> {
    let (m, dims) = (v.record()?, s.dims?);
    let (albedo, mean) = lit_by(&m);
    Some(Marched {
        uniform: SmokeUniform {
            center: v4(m.center, f64::from(s.steps)),
            ax: v4(m.axes[0], m.half[0]),
            ay: v4(m.axes[1], m.half[1]),
            az: v4(m.axes[2], m.half[2]),
            dims: v4(dims.map(f64::from), 0.0),
            albedo: v4(albedo, mean),
            phase: [m.g as f32, 0.0, 0.0, 0.0],
        },
        grid: s.values.as_ref()?,
        dims,
    })
}

pub(crate) fn drawn(scene: &Scene) -> Vec<Marched<'_, SmokeUniform>> {
    let away = |v: &Volume| {
        let r = sub(v.center, scene.camera.eye);
        dot(r, r)
    };
    let mut smokes: Vec<(&Volume, &Smoke)> = (scene.media.items.iter())
        .filter(|v| scene.camera.draws(&v.id))
        .filter_map(|v| match &v.kind {
            Kind::Smoke(s) => Some((v, s)),
            _ => None,
        })
        .collect();
    smokes.sort_by(|(a, _), (b, _)| away(b).total_cmp(&away(a)));
    smokes
        .into_iter()
        .filter_map(|(v, s)| marched(v, s))
        .collect()
}
