use deep_canvas_scene3d::light::AlphaMode;
use deep_canvas_scene3d::lod::{largest_scale, Mask};
use deep_canvas_scene3d::scene::Solid;

use crate::half_bits;

const IN_BLEND: u32 = 1 << 31;
const LESS_DETAILED: u32 = 1 << 30;
const LEVEL_SHIFT: u32 = 23;
const PATTERN_SHIFT: u32 = 14;
const PATTERNS: u32 = 1 << (LEVEL_SHIFT - PATTERN_SHIFT);
const RANKS: u32 = 1 << 20;

const ALPHA_CUTS_NOTHING: u32 = 1 << 9;
const BESIDE_ANOTHER_LEVEL: u32 = 1 << 20;
pub(crate) const LOBES_SHIFT: u32 = 10;
const OFF_THE_FINEST_SHIFT: u32 = 21;
const HALF_BITS_DROPPED: u32 = 4;
const OFF_UNITS_PER_M: f64 = 512.0;

pub(crate) fn mask_code(mask: Option<Mask>, id: &str) -> u32 {
    mask.map_or(0, |m| {
        let half = if m.lower { LESS_DETAILED } else { 0 };
        let pattern = match m.pair {
            true => 0,
            false => deep_canvas_effects::surface::item_seed(0, id) % PATTERNS,
        };
        IN_BLEND | half | m.level.min(127) << LEVEL_SHIFT | pattern << PATTERN_SHIFT
    })
}

pub(crate) fn over_rank(rank: u32, s: &Solid) -> u32 {
    match mask_code(s.mask, &s.id) {
        0 => rank.min(RANKS - 1),
        blend => blend | rank.min((1 << PATTERN_SHIFT) - 1),
    }
}

pub(crate) fn off_the_finest(s: &Solid) -> f64 {
    s.inset.m * largest_scale(&s.model)
}

pub(crate) fn beside_the_tables(s: &Solid) -> u32 {
    let see_through = s.material().is_some_and(|m| {
        let glass = m.lobes.transmission > 0.0 && m.alpha_mode != AlphaMode::Mask;
        glass || m.alpha_mode.see_through() || m.catch.is_some()
    });
    let off = half_bits(OFF_UNITS_PER_M * off_the_finest(s)) >> HALF_BITS_DROPPED;
    let cuts = if see_through { ALPHA_CUTS_NOTHING } else { 0 };
    let beside = if s.inset.beside_another_level {
        BESIDE_ANOTHER_LEVEL
    } else {
        0
    };
    off << OFF_THE_FINEST_SHIFT | beside | cuts
}
