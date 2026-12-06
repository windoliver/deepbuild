use deep_canvas_effects::interp::Image;
use deep_effects_render::reference::f32_to_f16;
use deep_gpu::counted::CountedView as _;
use deep_gpu::device::Device;

use super::gpu::{self, Draw, Out};
use super::Ran;

const PANEL: [u32; 2] = [16, 8];
const PANELS: u32 = 9;
const COVERED_ROWS: i64 = 6;
const GROUND: [f64; 3] = [0.8, 0.64, 0.32];
const COLOR: [f64; 3] = [0.96, 0.64, 0.32];
const LIT: [f64; 3] = [0.48, 0.32, 0.16];
const STOPS: [[f64; 3]; 2] = [[0.32, 0.64, 0.96], [0.96, 0.32, 0.64]];
const TOOTH_DEPTH: f64 = 1.0;
const PITS: f64 = 0.5;
const FOLD_X: f64 = 14.5;
const FOLD_DARK: f64 = 0.5;
const FOLD_WIDTH: f64 = 1.0;
const GAP: f64 = 8.0;
const LINE: f64 = 2.0;
const HATCH_OFFSET: f64 = -3.0;
const LIGHT: [f64; 3] = [-1.0, 0.0, 0.6];
const SOFT: [u32; 2] = [8, 4];
const SOFT_TONES: [f64; 2] = [40.0, 200.0];
const PRESSURE: f64 = 0.6;
const ITEM: u32 = 7;
const OTHER_ITEM: u32 = 3;
const SURFACE: [f64; 2] = [8.0, 4.0];
const U_PER_METER: f64 = 300.0;
const BAYER4: [u32; 16] = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

const M: usize = 0;
const TOOTH: usize = 8;
const GROUND_AT: usize = 12;
const COLOR_AT: usize = 16;
const BOX: usize = 20;
const A: usize = 24;
const B: usize = 28;
const LIGHT_AT: usize = 40;
const PRESS: usize = 44;
const KIND: usize = 48;
const LIST: usize = 52;
const WORDS: usize = LIST + 64 * 4;

const HATCH_KIND: u32 = 4;
const DITHER_KIND: u32 = 9;
const SURFACE_FLAG: u32 = 2;

fn words(fields: &[(usize, &[f64])], kind: [u32; 4]) -> Vec<u8> {
    let mut w = vec![0f32; WORDS];
    let page = [1.0, 0.0, 0.0, 1.0, 16.0, 8.0, 16.0, 1.0];
    let tooth = [1.0, TOOTH_DEPTH, 1.0, 0.0];
    for (at, values) in [(M, &page[..]), (TOOTH, &tooth[..])].iter().chain(fields) {
        for (k, v) in values.iter().enumerate() {
            w[at + k] = *v as f32;
        }
    }
    for (k, word) in kind.into_iter().enumerate() {
        w[KIND + k] = f32::from_bits(word);
    }
    gpu::bytes_of_f32(&w)
}

fn sheet_words() -> Vec<u8> {
    let fold = [FOLD_X, -8.0, FOLD_X, 24.0, FOLD_DARK, FOLD_WIDTH];
    words(
        &[(GROUND_AT, &GROUND), (A, &[PITS]), (LIST, &fold)],
        [1, 0, 0, 0],
    )
}

fn hatch_words(offset: f64, flags: u32) -> Vec<u8> {
    words(
        &[
            (M, &[1.0, 0.0, offset, 1.0]),
            (GROUND_AT, &GROUND),
            (COLOR_AT, &COLOR),
            (A, &[0.0, GAP, LINE, 0.0]),
        ],
        [HATCH_KIND, 0, 0, flags],
    )
}

fn dither_words() -> Vec<u8> {
    let [s0, s1] = STOPS;
    let stops = [s0[0], s0[1], s0[2], 0.0, s1[0], s1[1], s1[2]];
    words(
        &[
            (BOX, &[0.0, 0.0, 16.0, 8.0]),
            (A, &[1.0]),
            (B, &[4.0, 2.0, 0.0, 1.0]),
            (LIST, &stops),
        ],
        [DITHER_KIND, 0, 0, 0],
    )
}

fn view_words(target_per_px: f64) -> Vec<u8> {
    let mut v = [0f32; 32];
    v[0] = (SURFACE[0] / U_PER_METER) as f32;
    v[5] = (SURFACE[1] / U_PER_METER) as f32;
    v[15] = 1.0;
    v[18] = 1.0;
    v[19] = target_per_px as f32;
    v[20] = f32::from_bits(ITEM);
    gpu::bytes_of_f32(&v)
}

fn cover(x: i64, y: i64) -> [f64; 4] {
    let (x, y) = (x.clamp(0, 15), y.clamp(0, 7));
    if y >= COVERED_ROWS {
        return [0.0; 4];
    }
    [LIT[0], LIT[1], LIT[2], if x < 8 { 0.625 } else { 1.0 }]
}

fn tile(x: u32) -> f64 {
    if x < 8 {
        0.5
    } else {
        1.0
    }
}

fn soft(x: i64) -> [f64; 4] {
    let v = SOFT_TONES[usize::from(x >= 4)] / 255.0;
    [v, v / 2.0, 0.0, 1.0]
}

fn object(x: u32) -> u32 {
    match x {
        0..6 => ITEM,
        6..12 => 0,
        _ => OTHER_ITEM,
    }
}

fn float_texture(
    device: &Device,
    size: [u32; 2],
    at: impl Fn(u32, u32) -> [f64; 4],
) -> wgpu::TextureView {
    let mut bytes = Vec::new();
    for y in 0..size[1] {
        for x in 0..size[0] {
            for c in at(x, y) {
                bytes.extend(f32_to_f16(c as f32).to_le_bytes());
            }
        }
    }
    gpu::input(device, size, wgpu::TextureFormat::Rgba16Float, &bytes)
        .counted_view(&Default::default())
}

struct Panel {
    fs: &'static str,
    words: Vec<u8>,
    bound: &'static [u32],
    view: Option<(Vec<u8>, &'static [u32])>,
}

fn panels() -> Vec<Panel> {
    let flat = |fs, words, bound| Panel {
        fs,
        words,
        bound,
        view: None,
    };
    let deep = |fs, words, bound, view| Panel {
        fs,
        words,
        bound,
        view: Some(view),
    };
    const ALL: &[u32] = &[0, 1, 2, 3, 4, 5, 6, 7];
    const SHEET: &[u32] = &[0, 1, 2, 3];
    vec![
        flat("paper", sheet_words(), SHEET),
        flat("medium", hatch_words(HATCH_OFFSET, 0), ALL),
        flat("medium", dither_words(), ALL),
        flat(
            "relief",
            words(&[(LIGHT_AT, &LIGHT), (PRESS, &[0.0, 1.0])], [1, 0, 0, 0]),
            &[0, 1, 2, 4],
        ),
        flat(
            "blit",
            words(&[(M, &[0.0, 16.0, 8.0, 0.0])], [0; 4]),
            &[0, 5, 6],
        ),
        flat("copy3", Vec::new(), &[4]),
        deep("paper3", sheet_words(), SHEET, (view_words(1.0), &[0, 1])),
        deep(
            "medium3",
            hatch_words(0.0, SURFACE_FLAG),
            ALL,
            (view_words(1.0), &[0, 1, 2]),
        ),
        deep(
            "target3",
            words(&[(PRESS, &[PRESSURE])], [0; 4]),
            &[0],
            (view_words(0.5), &[0, 1]),
        ),
    ]
}

pub fn run(device: &Device, twin: bool) -> Result<Ran, String> {
    let source = gpu::twin(
        include_str!("../../../deep-effects-render/src/drawn.wgsl"),
        twin,
        "return px * u.m.x + u.m.yz;",
        "return px * u.m.x - u.m.yz;",
    )?;
    let sampler = |address_mode| {
        device.device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("pass fixture drawn"),
            address_mode_u: address_mode,
            address_mode_v: address_mode,
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            ..Default::default()
        })
    };
    let wrap = sampler(wgpu::AddressMode::Repeat);
    let clamped = sampler(wgpu::AddressMode::ClampToEdge);
    let tile_view = float_texture(device, [16, 1], |x, _| [tile(x); 4]);
    let grain_view = float_texture(device, [1, 1], |_, _| [0.5; 4]);
    let cover_view = float_texture(device, PANEL, |x, y| cover(i64::from(x), i64::from(y)));
    let soft_view = float_texture(device, SOFT, |x, _| soft(i64::from(x)));
    let ids: Vec<u32> = (0..PANEL[1])
        .flat_map(|_| (0..PANEL[0]).map(object))
        .collect();
    let ids_view = gpu::input(
        device,
        PANEL,
        wgpu::TextureFormat::R32Uint,
        &gpu::bytes_of_u32(&ids),
    )
    .counted_view(&Default::default());
    let mut depth = Image::new(PANEL[0], PANEL[1]);
    for px in depth.px.iter_mut() {
        px[0] = 0.5;
    }
    let depth_view = deep_effects_render::reference::depth_texture(device, &depth)
        .counted_view(&Default::default());

    let mut bytes = Vec::new();
    for p in panels() {
        let uniform = gpu::uniform(device, &p.words);
        let view = p.view.as_ref().map(|(v, _)| gpu::uniform(device, v));
        let group0 = p
            .bound
            .iter()
            .map(|&binding| {
                let resource = match binding {
                    0 => uniform.as_entire_binding(),
                    1 => wgpu::BindingResource::TextureView(&tile_view),
                    2 => wgpu::BindingResource::Sampler(&wrap),
                    3 => wgpu::BindingResource::TextureView(&grain_view),
                    5 => wgpu::BindingResource::TextureView(&soft_view),
                    6 => wgpu::BindingResource::Sampler(&clamped),
                    _ => wgpu::BindingResource::TextureView(&cover_view),
                };
                (binding, resource)
            })
            .collect();
        let mut d = Draw::full_screen(&source, "vs", p.fs, PANEL);
        d.groups = vec![group0];
        if let (Some(view), Some((_, bound))) = (&view, &p.view) {
            d.groups.push(
                bound
                    .iter()
                    .map(|&binding| {
                        let resource = match binding {
                            0 => view.as_entire_binding(),
                            1 => wgpu::BindingResource::TextureView(&ids_view),
                            _ => wgpu::BindingResource::TextureView(&depth_view),
                        };
                        (binding, resource)
                    })
                    .collect(),
            );
        }
        let tex = gpu::draw(device, d)?;
        bytes.extend(gpu::read_texture(device, &tex, 4));
    }
    let out = [PANEL[0], PANEL[1] * PANELS];
    Ok(Ran {
        gpu: Out::from_bytes(out, 4, &bytes),
        cpu: Out::from_unit(out, 4, &cpu()),
    })
}

fn smoothstep(e0: f64, e1: f64, x: f64) -> f64 {
    let t = ((x - e0) / (e1 - e0)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

fn tinted(c: [f64; 3], k: f64, a: f64) -> [f64; 4] {
    [c[0] * k, c[1] * k, c[2] * k, a]
}

fn sheet(p: [f64; 2]) -> [f64; 4] {
    let x = p[0].rem_euclid(16.0);
    let tooth = 1.0 - TOOTH_DEPTH * (1.0 - tile(x as u32));
    let fold = FOLD_DARK * smoothstep(FOLD_WIDTH, 0.0, (x - FOLD_X).abs());
    tinted(GROUND, (1.0 - PITS * (1.0 - tooth)) * (1.0 - fold), 1.0)
}

fn stripe(s: f64) -> f64 {
    let d = ((s / GAP + 0.5).rem_euclid(1.0) - 0.5).abs() * GAP;
    smoothstep(LINE * 0.5 + 0.5, LINE * 0.5 - 0.5, d)
}

fn dither(x: i64, y: i64) -> [f64; 4] {
    let step = (x as f64 + 0.5).floor() as u32;
    let entry = BAYER4[(y % 4 * 4 + x % 4) as usize];
    let a = cover(x, y)[3];
    tinted(STOPS[usize::from(entry < step)], a, a)
}

fn relief(x: i64, y: i64) -> [f64; 4] {
    let c = cover(x, y);
    if c[3] <= 0.0 {
        return c;
    }
    let dx = cover(x + 1, y)[3] - cover(x - 1, y)[3];
    let dy = cover(x, y + 1)[3] - cover(x, y - 1)[3];
    let len = (dx * dx + dy * dy + 0.25).sqrt();
    let flat = (1.0 - LIGHT[2] * LIGHT[2]).sqrt();
    let toward = (-dx * LIGHT[0] * flat - dy * LIGHT[1] * flat + 0.5 * LIGHT[2]) / len;
    tinted(LIT, (toward / LIGHT[2]).clamp(0.0, 2.0), c[3])
}

fn blit(x: i64) -> [f64; 4] {
    let at = (x as f64 + 0.5) * f64::from(SOFT[0]) / f64::from(PANEL[0]) - 0.5;
    let f = at - at.floor();
    let pick = |i: f64| soft(i.clamp(0.0, f64::from(SOFT[0] - 1)) as i64);
    let (a, b) = (pick(at.floor()), pick(at.floor() + 1.0));
    [0, 1, 2, 3].map(|k| a[k] * (1.0 - f) + b[k] * f)
}

fn medium3(x: i64, y: i64, cy: f64) -> [f64; 4] {
    let luma = |c: [f64; 3]| 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    let lit = cover(x, y);
    let light = (luma([lit[0], lit[1], lit[2]]) / luma(COLOR)).min(1.5);
    let ink = stripe(SURFACE[1] - cy);
    let rgb = [0, 1, 2].map(|k| GROUND[k] * (1.0 - ink) + COLOR[k] * ink);
    tinted(rgb, light, 1.0)
}

fn cpu() -> Vec<f64> {
    let mut out = Vec::new();
    for panel in 0..PANELS {
        for y in 0..i64::from(PANEL[1]) {
            for x in 0..i64::from(PANEL[0]) {
                let (cx, cy) = (x as f64 + 0.5, y as f64 + 0.5);
                let id = object(x as u32);
                let ink = stripe(cy + HATCH_OFFSET) * cover(x, y)[3];
                out.extend(match panel {
                    0 => sheet([cx, cy]),
                    1 => tinted(COLOR, ink, ink),
                    2 => dither(x, y),
                    3 => relief(x, y),
                    4 => blit(x),
                    5 => cover(x, y),
                    6 if id == 0 => sheet([cx - SURFACE[0], cy - SURFACE[1]]),
                    7 if id == ITEM => medium3(x, y, cy),
                    8 if object(x as u32 / 2) == ITEM => [PRESSURE, PRESSURE, PRESSURE, 1.0],
                    _ => [0.0; 4],
                });
            }
        }
    }
    out
}
