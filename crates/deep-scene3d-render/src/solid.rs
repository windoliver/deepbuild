use deep_canvas_scene3d::light::AlphaMode;
use deep_canvas_scene3d::scene::Solid;

use crate::{
    colored, faded, mask_code, pack, v4, SolidRecord, CATCH, CUT, DOUBLE_SIDED, MAPS, MATERIAL,
    MIRRORED, NO_CAST, NO_RECEIVE, UNLIT,
};

const INSET: u32 = 1 << 15;

pub(crate) fn solid_record(
    s: &Solid,
    pick: u32,
    tie: u32,
    winding: bool,
    maps: bool,
    adjust: u32,
) -> SolidRecord {
    let m = &s.model;
    let det = m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
        - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
        + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    let mut flags = if s.cast_shadow && !colored::colors(s) {
        0
    } else {
        NO_CAST
    } | if s.receive_shadow { 0 } else { NO_RECEIVE }
        | if s.cut { CUT } else { 0 };
    let f = |v: [f64; 3], w: f64| [v[0] as f32, v[1] as f32, v[2] as f32, w as f32];
    let (mut base, mut surface, mut specular) = ([0.0; 4], [0.0; 4], [0.0; 4]);
    if let Some(mat) = &s.material {
        let mode = match mat.alpha_mode {
            AlphaMode::Opaque if faded(s) => 2,
            AlphaMode::Opaque => 0,
            AlphaMode::Mask => 1,
            AlphaMode::Blend => 2,
            AlphaMode::Add => 3,
        };
        flags |= MATERIAL
            | if winding && det < 0.0 { MIRRORED } else { 0 }
            | if mat.unlit { UNLIT } else { 0 }
            | if mat.double_sided { DOUBLE_SIDED } else { 0 }
            | if mat.catch.is_some() { CATCH } else { 0 }
            | if maps { MAPS } else { 0 }
            | mode << 7
            | mat.pattern << 9
            | (mat.pattern_seed & 0xffff) << 16;
        let b = [mat.base[0], mat.base[1], mat.base[2]];
        base = f(b, mat.catch.unwrap_or(mat.pattern_scale));
        surface = f([mat.metallic, mat.roughness, mat.specular_level], mat.coat);
        specular = f(mat.specular_color, mat.coat_roughness);
    }
    if s.cast_only {
        flags |= INSET;
        surface[3] = s.inset as f32;
    }
    let mut op = s.op.as_ref().map_or([0; 4], |o| {
        let alpha = s.material().map_or(1.0, |m| m.base[3]);
        let opacity = if alpha > 0.0 {
            (s.alpha / alpha).min(1.0)
        } else {
            1.0
        };
        [
            (o.t as f32).to_bits(),
            deep_canvas_effects::surface::item_seed(o.doc_seed, &s.id),
            (opacity as f32).to_bits(),
            0,
        ]
    });
    op[3] = adjust;
    let [r0, r1, r2] = m.map(|r| [r[0] as f32, r[1] as f32, r[2] as f32, r[3] as f32]);
    SolidRecord {
        r0,
        r1,
        r2,
        color: if s.material.is_some() {
            s.receiver_sets
        } else {
            pack(s.color)
        },
        pick,
        flags,
        tie: tie | mask_code(s.mask) << 20,
        emission: v4(s.emission, s.alpha),
        base,
        surface,
        specular,
        op,
    }
}
