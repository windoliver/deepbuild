use deep_gpu::counted::CountedView as _;
use deep_gpu::device::Device;

use super::gpu::{self, Draw, Out};
use super::Ran;

const SIZE: [u32; 2] = [4, 2];
const TEXELS: [[u8; 4]; 8] = [
    [255, 0, 0, 255],
    [0, 255, 0, 255],
    [0, 0, 255, 255],
    [255, 255, 255, 255],
    [10, 20, 30, 40],
    [50, 60, 70, 80],
    [90, 100, 110, 120],
    [130, 140, 150, 160],
];

pub fn run(device: &Device, twin: bool) -> Result<Ran, String> {
    let blit = gpu::literal(include_str!("../../../deep-player/src/gpu.rs"), "BLIT")?;
    let source = gpu::twin(
        &blit,
        twin,
        "o.uv = uv;",
        "o.uv = vec2<f32>(uv.x, 1.0 - uv.y);",
    )?;
    let bytes: Vec<u8> = TEXELS.iter().flatten().copied().collect();
    let frame = gpu::input(device, SIZE, wgpu::TextureFormat::Rgba8Unorm, &bytes);
    let view = frame.counted_view(&Default::default());
    let pick = device.device.create_sampler(&wgpu::SamplerDescriptor {
        mag_filter: wgpu::FilterMode::Linear,
        min_filter: wgpu::FilterMode::Linear,
        ..Default::default()
    });
    let mut d = Draw::full_screen(&source, "vs", "fs", SIZE);
    d.groups = vec![vec![
        (0, wgpu::BindingResource::TextureView(&view)),
        (1, wgpu::BindingResource::Sampler(&pick)),
    ]];
    gpu::ran(device, d, Out::from_unit(SIZE, 4, &cpu()))
}

fn cpu() -> Vec<f64> {
    let mut px = Vec::new();
    for y in 0..SIZE[1] {
        for x in 0..SIZE[0] {
            let u = (f64::from(x) + 0.5) / f64::from(SIZE[0]);
            let v = (f64::from(y) + 0.5) / f64::from(SIZE[1]);
            px.extend(gpu::bilinear(&TEXELS, SIZE, u, v));
        }
    }
    px
}
