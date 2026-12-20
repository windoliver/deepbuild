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
                if l.hair.is_some() {
                    -1.0
                } else {
                    l.subsurface as f32
                },
                l.sheen_weight as f32,
            ],
        ],
    }
}

pub(crate) const WRAP: f64 = 0.5;
pub(crate) const HIGHLIGHT: f64 = -0.8;

pub(crate) fn fallen(mut l: light::Lobes) -> light::Lobes {
    if l.subsurface > 0.0 {
        l.translucency = l.subsurface_color.unwrap_or([1.0; 3]);
        l.amount = l.amount.max(l.subsurface);
        l.wrap = Some(WRAP);
        l.subsurface = 0.0;
    }
    if l.hair.take().is_some() && l.anisotropy == 0.0 {
        l.anisotropy = HIGHLIGHT;
        l.anisotropy_rotation = 0.0;
    }
    l
}

pub(crate) fn fallbacks_of(
    scene: &deep_canvas_scene3d::scene::Scene,
    off: bool,
) -> Vec<(String, &'static str)> {
    let mut out: Vec<(String, &'static str)> = Vec::new();
    for s in scene.layers.iter().flat_map(|l| &l.solids).filter(|_| off) {
        let Some(m) = s.material.as_ref() else {
            continue;
        };
        let item = s.id.split('#').next().unwrap_or(&s.id);
        let l = &m.lobes;
        for (what, on) in [
            ("hair", l.hair.is_some()),
            ("subsurface", l.subsurface > 0.0),
        ] {
            if on {
                out.push((item.to_string(), what));
            }
        }
    }
    out.sort();
    out.dedup();
    out
}

pub(crate) fn subsurface_entry(l: &light::Lobes) -> Option<LobeEntry> {
    if let Some(h) = &l.hair {
        return Some(hair_entry(h));
    }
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

pub(crate) fn hair_entry(h: &light::Hair) -> LobeEntry {
    let m = h.roughness;
    let n = h.azimuthal_roughness;
    let v = (0.726 * m + 0.812 * m * m + 3.7 * m.powi(20)).powi(2);
    let s = (std::f64::consts::PI / 8.0).sqrt() * (0.265 * n + 1.194 * n * n + 5.372 * n.powi(22));
    let a = h.tilt;
    let sigma = h.absorption();
    let f = |x: f64| x as f32;
    LobeEntry {
        v: [
            [f(sigma[0]), f(sigma[1]), f(sigma[2]), f(h.ior)],
            [f(v), f(v / 4.0), f(4.0 * v), f(s)],
            [f(a.sin()), f((2.0 * a).sin()), f((4.0 * a).sin()), 0.0],
            [f(a.cos()), f((2.0 * a).cos()), f((4.0 * a).cos()), 0.0],
            [0.0; 4],
            [0.0; 4],
            [0.0; 4],
            [0.0; 4],
        ],
    }
}
