use bytemuck::{Pod, Zeroable};
use deep_canvas_scene3d::light;

pub(crate) const LOBE_ENTRIES: usize = 512;

deep_gpu::paired! { lobe_entry: "scene3d.wgsl", LobeEntry;
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub(crate) struct LobeEntry {
    pub(crate) v: [[f32; 4]; 8],
}
}

pub(crate) fn lobe_entry(l: &light::Lobes, seed: u32, scale: f64, apart: bool) -> LobeEntry {
    let c = |v: [f64; 3], w: f64| [v[0] as f32, v[1] as f32, v[2] as f32, w as f32];
    LobeEntry {
        v: [
            c(
                if apart { l.sheen_color } else { l.sheen },
                l.sheen_roughness,
            ),
            [
                l.anisotropy as f32,
                l.anisotropy_rotation as f32,
                l.diffuse_roughness as f32,
                l.retroreflection as f32,
            ],
            c(l.translucency, l.wrap.unwrap_or(-1.0)),
            [
                l.transmission as f32,
                l.ior as f32,
                l.dispersion as f32,
                (l.thickness * scale) as f32,
            ],
            c(l.attenuation, l.iridescence),
            [
                l.film_ior as f32,
                l.film_nm as f32,
                l.flake_weight as f32,
                l.flake_size as f32,
            ],
            c(l.flakes, l.flake_cos_tilt),
            [
                f32::from_bits(seed),
                l.amount as f32,
                l.subsurface as f32,
                l.sheen_weight as f32,
            ],
        ],
    }
}

pub(crate) fn subsurface_entry(l: &light::Lobes) -> Option<LobeEntry> {
    let c = |v: [f64; 3], w: f32| [v[0] as f32, v[1] as f32, v[2] as f32, w];
    (l.subsurface > 0.0).then(|| {
        let mut v = [[0.0; 4]; 8];
        v[0] = c(
            l.subsurface_color.unwrap_or([0.0; 3]),
            f32::from(u8::from(l.subsurface_color.is_some())),
        );
        v[1] = c(l.subsurface_radius, f32::from(u8::from(l.subsurface_thin)));
        LobeEntry { v }
    })
}

pub(crate) fn lobes_at(
    table: &[LobeEntry],
    e: &LobeEntry,
    sub: Option<&LobeEntry>,
) -> Option<usize> {
    let same = |a: &LobeEntry, b: &LobeEntry| bytemuck::bytes_of(a) == bytemuck::bytes_of(b);
    (0..table.len()).find(|&k| {
        same(&table[k], e) && sub.is_none_or(|s| table.get(k + 1).is_some_and(|t| same(t, s)))
    })
}
