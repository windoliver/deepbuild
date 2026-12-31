use bytemuck::{Pod, Zeroable};
use deep_canvas_scene3d::geom::{dot, sub};
use deep_canvas_scene3d::scene::Scene;
use deep_canvas_scene3d::volume::{Kind, Smoke, Volume};

use crate::data_volume::{March, Marched, Sparse, Voxels};
use crate::path::v4;
use crate::volumes::lit_by;

pub(crate) const SMOKE: March = March {
    name: crate::volumes::SMOKE_MARCH,
    entry: "smoke_volume_fs",
    uniform: 35,
    grid: 36,
    sparse: Some(Sparse {
        bricks: 37,
        steps: 38,
    }),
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

fn voxels(kind: &Kind) -> Option<(&Smoke, Voxels<'_>, [u32; 3])> {
    match kind {
        Kind::Smoke(s) => Some((s, Voxels::Dense(s.values.as_ref()?), s.dims?)),
        Kind::Sparse(s, b) => Some((s, Voxels::Bricks(b), b.dims)),
        _ => None,
    }
}

fn marched(v: &Volume, counted: bool) -> Option<Marched<'_, SmokeUniform>> {
    let (s, voxels, dims) = voxels(&v.kind)?;
    let m = v.record()?;
    let sparse = matches!(voxels, Voxels::Bricks(_));
    let (albedo, mean) = lit_by(&m);
    Some(Marched {
        uniform: SmokeUniform {
            center: v4(m.center, f64::from(s.steps)),
            ax: v4(m.axes[0], m.half[0]),
            ay: v4(m.axes[1], m.half[1]),
            az: v4(m.axes[2], m.half[2]),
            dims: v4(dims.map(f64::from), f64::from(u8::from(sparse))),
            albedo: v4(albedo, mean),
            phase: [m.g as f32, f32::from(u8::from(counted)), 0.0, 0.0],
        },
        voxels,
        dims,
    })
}

pub(crate) fn drawn(scene: &Scene, counted: bool) -> Vec<Marched<'_, SmokeUniform>> {
    let away = |v: &Volume| {
        let r = sub(v.center, scene.camera.eye);
        dot(r, r)
    };
    let mut smokes: Vec<&Volume> = (scene.media.items.iter())
        .filter(|v| scene.camera.draws(&v.id))
        .collect();
    smokes.sort_by(|a, b| away(b).total_cmp(&away(a)));
    (smokes.into_iter())
        .filter_map(|v| marched(v, counted))
        .collect()
}
