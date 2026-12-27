use bytemuck::{Pod, Zeroable};
use deep_canvas_scene3d::{light, scene::Solid};

pub(crate) const LOBE_ENTRIES: usize = 512;

deep_gpu::paired! { lobe_entry: "scene3d.wgsl", LobeEntry; "hair_table.wgsl", Fiber;
#[repr(C)]
#[derive(Clone, Copy, PartialEq, Pod, Zeroable)]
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
                match (&l.slabs, &l.hair) {
                    (Some(_), _) => -2.0,
                    (_, Some(_)) => -1.0,
                    _ => l.subsurface as f32,
                },
                l.slabs
                    .map_or(l.sheen_weight as f32, |s| s.bottom_up().len() as f32),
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
    let own = scene.layers.iter().flat_map(|l| &l.solids).filter(|_| off);
    let held = scene.held.iter().flat_map(|h| &h.layer.solids);
    for s in own.chain(held.filter(|s| off || crate::spreads(s))) {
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

fn subsurface_entry(l: &light::Lobes, hairs: &[LobeEntry]) -> Option<LobeEntry> {
    if let Some(s) = &l.slabs {
        return Some(slab_entry(s, 0.0));
    }
    if let Some(h) = &l.hair {
        let fiber = hair_entry(h);
        return Some(crate::hair::laid_among(hairs, &fiber).unwrap_or(fiber));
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

pub(crate) fn lobe_entries(
    s: &Solid,
    m: &light::Material,
    l: &light::Lobes,
    hairs: &[LobeEntry],
) -> (LobeEntry, Option<LobeEntry>) {
    let scale = match s.mesh {
        Some(_) => crate::det::det(&s.model).abs().cbrt(),
        None => 1.0,
    };
    let apart = crate::op_writes(s, crate::gpu::SHEEN);
    (
        lobe_entry(l, m.pattern_seed, scale, apart),
        subsurface_entry(l, hairs),
    )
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

pub(crate) fn reads_sheen(s: &Solid) -> bool {
    s.material().is_some_and(|m| {
        m.lobes.sheen.iter().any(|c| *c > 0.0)
            || (m.lobes.slabs).is_some_and(|s| s.holds(light::Layer::Sheen))
    })
}

pub(crate) fn flake_spread(l: &light::Lobes) -> f64 {
    let c = l.flake_cos_tilt;
    2.0 * (1.0 - (1.0 + c + c * c) / 3.0)
}

pub(crate) fn slab_entry(s: &light::Slabs, flakes_spread: f64) -> LobeEntry {
    let part = |x: f64| (x * 8191.0).round() as u32;
    let mut v = [[0.0; 4]; 8];
    for (row, c) in v.as_chunks_mut::<2>().0.iter_mut().zip(s.bottom_up()) {
        let rough = match c.layer {
            light::Layer::Flake => (c.roughness.powi(4) + flakes_spread).min(1.0).powf(0.25),
            _ => c.roughness,
        };
        let bits = 1 << 29 | (c.layer as u32) << 26 | part(c.coverage) << 13 | part(rough);
        let [r, g, b] = c.color.map(|x| x as f32);
        let [dr, dg, db] = c.absorption.map(|a| (a * c.thickness) as f32);
        row[0] = [r, g, b, c.ior as f32];
        row[1] = [dr, dg, db, f32::from_bits(bits)];
    }
    LobeEntry { v }
}

pub(crate) fn hair_entry(h: &light::Hair) -> LobeEntry {
    let m = h.roughness;
    let n = h.azimuthal_roughness;
    let v = (0.726 * m + 0.812 * m * m + 3.7 * m.powi(20)).powi(2);
    let s = (std::f64::consts::PI / 8.0).sqrt() * (0.265 * n + 1.194 * n * n + 5.372 * n.powi(22));
    let a = h.tilt;
    let sigma = h.absorption();
    let f = |x: f64| x as f32;
    let whole = |v: f64| f(1.0 / v + v.ln() + (1.0 - (-2.0 / v).exp()).ln());
    LobeEntry {
        v: [
            [f(sigma[0]), f(sigma[1]), f(sigma[2]), f(h.ior)],
            [f(v), f(v / 4.0), f(4.0 * v), f(s)],
            [f(a.sin()), f((2.0 * a).sin()), f((4.0 * a).sin()), 0.0],
            [f(a.cos()), f((2.0 * a).cos()), f((4.0 * a).cos()), 0.0],
            [0.0; 4],
            [whole(v), whole(v / 4.0), whole(4.0 * v), 0.0],
            [0.0; 4],
            [0.0; 4],
        ],
    }
}
