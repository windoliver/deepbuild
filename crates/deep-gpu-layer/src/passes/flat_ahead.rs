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
    let tex = gpu::draw(device, d)?;
    Ok(Ran {
        gpu: Out::from_bytes(SIZE, 4, &gpu::read_texture(device, &tex, 4)),
        cpu: Out::from_unit(SIZE, 4, &cpu()),
    })
}

fn texel(x: i64, y: i64) -> [f64; 4] {
    let [w, h] = PICTURE.map(i64::from);
    let t = TEXELS[(y.clamp(0, h - 1) * w + x.clamp(0, w - 1)) as usize];
    t.map(|c| f64::from(c) / 255.0)
}

fn bilinear(u: f64, v: f64) -> [f64; 4] {
    let fx = u * f64::from(PICTURE[0]) - 0.5;
    let fy = v * f64::from(PICTURE[1]) - 0.5;
    let (x0, y0) = (fx.floor(), fy.floor());
    let (tx, ty) = (fx - x0, fy - y0);
    let (x0, y0) = (x0 as i64, y0 as i64);
    let mut out = [0.0; 4];
    for (dx, dy, wt) in [
        (0, 0, (1.0 - tx) * (1.0 - ty)),
        (1, 0, tx * (1.0 - ty)),
        (0, 1, (1.0 - tx) * ty),
        (1, 1, tx * ty),
    ] {
        let t = texel(x0 + dx, y0 + dy);
        for c in 0..4 {
            out[c] += wt * t[c];
        }
    }
    out
}

fn cpu() -> Vec<f64> {
    let seen = SEEN.map(f64::from);
    let mut px = Vec::new();
    for y in 0..SIZE[1] {
        for x in 0..SIZE[0] {
            let u = (f64::from(x) + 0.5) * seen[0] + seen[2];
            let v = (f64::from(y) + 0.5) * seen[1] + seen[3];
            let inside = (0.0..=1.0).contains(&u) && (0.0..=1.0).contains(&v);
            px.extend(if inside { bilinear(u, v) } else { [0.0; 4] });
        }
    }
    px
}
