use std::hash::{Hash, Hasher};

use deep_canvas_scene3d::atmosphere::{self, Tables, AERIAL, SKY_VIEW};
use deep_canvas_scene3d::sky::Sky;
use deep_gpu::device::Device;

use crate::env::{f32_to_f16, Prefilter, FORMAT};

pub const PLANTED: [&str; 2] = ["atmosphere_tables_every_frame", "prefilter_fast_always"];

pub const ATLAS: [u32; 2] = [
    (AERIAL[0] * AERIAL[2]) as u32,
    (SKY_VIEW[1] + AERIAL[1]) as u32,
];

pub struct Air {
    pub tables: Option<Tables>,
    atlas: Option<(wgpu::Texture, wgpu::TextureView, [u32; 2])>,
    keys: [Option<u64>; 2],
    stub: wgpu::TextureView,
    pub report: Option<[(u64, bool); 4]>,
}

fn hashed(parts: &[f64], salt: u64) -> u64 {
    let mut h = std::collections::hash_map::DefaultHasher::new();
    salt.hash(&mut h);
    for v in parts {
        v.to_bits().hash(&mut h);
    }
    h.finish()
}

fn at(inv: &[f64; 16], ndc: [f64; 2], eye: [f64; 3]) -> [f64; 3] {
    let v = [ndc[0], ndc[1], 0.5, 1.0];
    let p: [f64; 4] = [0, 1, 2, 3].map(|r| (0..4).map(|c| inv[c * 4 + r] * v[c]).sum());
    let d = [0, 1, 2].map(|k| p[k] / p[3] - eye[k]);
    let n = (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]).sqrt().max(1e-12);
    d.map(|v| v / n)
}

fn write(device: &Device, texture: &wgpu::Texture, at: [u32; 2], size: [u32; 2], bytes: &[u8]) {
    device.queue.write_texture(
        wgpu::TexelCopyTextureInfo {
            texture,
            mip_level: 0,
            origin: wgpu::Origin3d {
                x: at[0],
                y: at[1],
                z: 0,
            },
            aspect: wgpu::TextureAspect::All,
        },
        bytes,
        wgpu::TexelCopyBufferLayout {
            offset: 0,
            bytes_per_row: Some(size[0] * 8),
            rows_per_image: Some(size[1]),
        },
        crate::extent(size),
    );
}

fn half(texels: impl Iterator<Item = [f64; 4]>) -> Vec<u8> {
    texels
        .flat_map(|c| c.map(|v| f32_to_f16(v as f32).to_le_bytes()))
        .flatten()
        .collect()
}

impl Air {
    pub fn new(d: &deep_gpu::counted::Wgpu) -> Air {
        Air {
            tables: None,
            atlas: None,
            keys: [None; 2],
            stub: Prefilter::stub_of(d, wgpu::TextureViewDimension::D2),
            report: None,
        }
    }

    pub fn view(&self) -> &wgpu::TextureView {
        self.atlas.as_ref().map_or(&self.stub, |(_, v, _)| v)
    }

    pub fn view_made(&self) -> Option<wgpu::TextureView> {
        self.atlas.as_ref().map(|(_, v, _)| v.clone())
    }

    pub fn forward_azimuth(inv: &[f64; 16], eye: [f64; 3]) -> f64 {
        atmosphere::azimuth(at(inv, [0.0, 0.0], eye))
    }

    pub fn prepare(
        &mut self,
        device: &Device,
        sky: Option<&Sky>,
        (inv, eye): (&[f64; 16], [f64; 3]),
        every_frame: bool,
        froxels: Option<[u32; 2]>,
    ) -> bool {
        let air = sky.and_then(|k| k.atmosphere.as_ref().zip(k.air_sun.as_ref()));
        if air.is_none() {
            self.report = None;
            self.keys = [None; 2];
        }
        if air.is_none() && froxels.is_none() {
            return self.atlas.take().is_some();
        }
        let size = froxels.map_or(ATLAS, |f| [ATLAS[0].max(f[0]), ATLAS[1] + 2 * f[1]]);
        let rebind = self.atlas.as_ref().is_none_or(|a| a.2 != size);
        if rebind {
            let t = device.device.create_texture(&wgpu::TextureDescriptor {
                label: Some("scene3d air"),
                size: crate::extent(size),
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: FORMAT,
                usage: wgpu::TextureUsages::TEXTURE_BINDING
                    | wgpu::TextureUsages::COPY_DST
                    | wgpu::TextureUsages::RENDER_ATTACHMENT,
                view_formats: &[],
            });
            let v = t.create_view(&Default::default());
            self.atlas = Some((t, v, size));
            self.keys = [None; 2];
        }
        let Some((a, s)) = air else {
            return rebind;
        };
        let mut built = [false; 4];
        if every_frame || self.tables.as_ref().map(|t| t.key) != Some(a.key()) {
            self.tables = Some(Tables::build(a));
            built[0] = true;
            built[1] = true;
        }
        let t = self.tables.as_ref().expect("built above");
        let azimuth = Self::forward_azimuth(inv, eye);
        let sun = [s.toward[0], s.toward[1], s.toward[2], s.height, azimuth];
        let view_key = hashed(&sun, t.key);
        let mut camera = inv.to_vec();
        camera.extend(eye);
        camera.extend(s.toward);
        let aerial_key = hashed(&camera, t.key);
        let (texture, _, _) = self.atlas.as_ref().expect("made above");
        if every_frame || self.keys[0] != Some(view_key) {
            let table = atmosphere::sky_view(t, s.height, s.toward, azimuth);
            let bytes = half(table.iter().map(|c| [c[0], c[1], c[2], 1.0]));
            let size = [SKY_VIEW[0] as u32, SKY_VIEW[1] as u32];
            write(device, texture, [0, 0], size, &bytes);
            self.keys[0] = Some(view_key);
            built[2] = true;
        }
        if every_frame || self.keys[1] != Some(aerial_key) {
            let dirs = |u: f64, v: f64| at(inv, [2.0 * u - 1.0, 1.0 - 2.0 * v], eye);
            let made = atmosphere::aerial(t, eye, &dirs, s.toward);
            let slice = AERIAL[0] * AERIAL[1];
            for k in 0..AERIAL[2] {
                let range = k * slice..(k + 1) * slice;
                let bytes = half(
                    made.inscatter[range.clone()]
                        .iter()
                        .zip(&made.transmittance[range])
                        .map(|(l, tr)| [l[0], l[1], l[2], (tr[0] + tr[1] + tr[2]) / 3.0]),
                );
                let at = [(k * AERIAL[0]) as u32, SKY_VIEW[1] as u32];
                write(
                    device,
                    texture,
                    at,
                    [AERIAL[0] as u32, AERIAL[1] as u32],
                    &bytes,
                );
            }
            self.keys[1] = Some(aerial_key);
            built[3] = true;
        }
        self.report = Some([
            (t.key, built[0]),
            (t.key, built[1]),
            (view_key, built[2]),
            (aerial_key, built[3]),
        ]);
        rebind
    }
}
