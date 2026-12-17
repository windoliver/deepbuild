use deep_canvas::ops;

use super::{bucket, Light, LightKind};
use crate::scene::Sun;

pub const BINDS_FIRST_SUN: &str = "shadow_binds_first_sun";
pub const SWAPS_SHADOW_IDS: &str = "notice_swaps_shadow_ids";
pub const PLANTED_SUNS: [&str; 2] = [BINDS_FIRST_SUN, SWAPS_SHADOW_IDS];

pub fn key_sun(lights: &[Light]) -> Option<usize> {
    lights
        .iter()
        .enumerate()
        .filter(|(_, l)| l.kind == LightKind::Sun && l.shadow && l.intensity > 0.0)
        .min_by_key(|(_, l)| (bucket(l.intensity * ops::pow(2.0, l.priority)), &l.id))
        .map(|(i, _)| i)
}

pub fn key_sun_of(suns: &[Sun], lights: &[Light], planted: Option<&str>) -> Option<Sun> {
    let key = key_sun(lights)
        .filter(|_| planted != Some(BINDS_FIRST_SUN))
        .map(|i| &lights[i].id);
    suns.iter()
        .find(|s| Some(&s.id) == key)
        .or(suns.first())
        .cloned()
}
