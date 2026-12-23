use deep_canvas_scene3d::light::Material;
use deep_gpu::device::Device;

use super::{material_row, probe_run, unpacked, ProbeArgs};

pub fn view_of(degrees: f64) -> [f32; 4] {
    let t = degrees.to_radians();
    [t.sin() as f32, 0.0, t.cos() as f32, 0.0]
}

pub fn material_values(
    device: &Device,
    m: &Material,
    view: [f32; 4],
    toward: &[[f32; 4]],
    planted: u32,
) -> Vec<[f32; 4]> {
    let args = ProbeArgs {
        count: [0, toward.len() as u32, 0, planted],
        view,
    };
    let row = material_row([255; 3], [0.0; 3], 1.0, 1.0, Some(m));
    let (n, seed) = (toward.len() as u32, (0, 0, planted));
    let (entry, bytes) = ("bsdf_eval_cs", u64::from(n) * 16);
    unpacked(&probe_run(device, entry, seed, args, row, toward, bytes, n))
}
