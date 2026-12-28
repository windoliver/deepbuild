use deep_gpu::counted::CountedView as _;
use deep_gpu::device::Device;

use super::gpu::{self, Draw, Out};
use super::Ran;

const SIZE: [u32; 2] = [4, 4];
const PICTURE: [u32; 2] = [2, 2];
const TEXELS: [[u8; 4]; 4] = [
    [0, 0, 0, 255],
    [200, 0, 0, 255],
    [0, 100, 0, 255],
    [200, 100, 0, 255],
];
const SEEN: [f32; 4] = [0.25, 0.25, -0.25, 0.25];

pub fn run(device: &Device, twin: bool) -> Result<Ran, String> {
    let source = gpu::twin(
        include_str!("../flat/ahead.wgsl"),
        twin,
        "at.xy * seen.xy + seen.zw",
        "at.xy * seen.xy - seen.zw",
    )?;
    let bytes: Vec<u8> = TEXELS.iter().flatten().copied().collect();
    let picture = gpu::input(device, PICTURE, wgpu::TextureFormat::Rgba8Unorm, &bytes);
    let view = picture.counted_view(&Default::default());
    let seen = gpu::uniform(device, &gpu::bytes_of_f32(&SEEN));
    let between = device.device.create_sampler(&wgpu::SamplerDescriptor {
        mag_filter: wgpu::FilterMode::Linear,
        min_filter: wgpu::FilterMode::Linear,
        ..Default::default()
    });
    let mut d = Draw::full_screen(&source, "vs", "fs", SIZE);
    d.groups = vec![vec![
        (0, seen.as_entire_binding()),
        (1, wgpu::BindingResource::TextureView(&view)),
        (2, wgpu::BindingResource::Sampler(&between)),
    ]];
    gpu::ran(device, d, Out::from_unit(SIZE, 4, &cpu()))
}

fn cpu() -> Vec<f64> {
    let seen = SEEN.map(f64::from);
    let mut px = Vec::new();
    for y in 0..SIZE[1] {
        for x in 0..SIZE[0] {
            let u = (f64::from(x) + 0.5) * seen[0] + seen[2];
            let v = (f64::from(y) + 0.5) * seen[1] + seen[3];
            let inside = (0.0..=1.0).contains(&u) && (0.0..=1.0).contains(&v);
            px.extend(if inside {
                gpu::bilinear(&TEXELS, PICTURE, u, v)
            } else {
                [0.0; 4]
            });
        }
    }
    px
}
