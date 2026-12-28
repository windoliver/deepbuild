use nv_flip::{FlipImageFloat, FlipImageRgb8, FlipPool};

pub const SOURCE: &str = "crates/deep-oracle/src/flip.rs";
const MONITOR_DISTANCE: f32 = 0.7;
const MONITOR_WIDTH: f32 = 0.7;
const MONITOR_RESOLUTION_X: f32 = 3840.0;

pub fn flip(reference: &[u8], test: &[u8], width: u32, height: u32) -> Vec<f32> {
    let reference = FlipImageRgb8::with_data(width, height, reference);
    let test = FlipImageRgb8::with_data(width, height, test);
    nv_flip::flip(reference, test, ppd()).to_vec()
}

pub fn pooled_mean(map: &[f32], width: u32, height: u32) -> f32 {
    FlipPool::from_image(&FlipImageFloat::with_data(width, height, map)).mean()
}

pub fn magma(map: &[f32], width: u32, height: u32) -> Vec<u8> {
    FlipImageFloat::with_data(width, height, map)
        .apply_color_lut(&nv_flip::magma_lut())
        .to_vec()
}

pub fn little_endian(map: &[f32]) -> Vec<u8> {
    map.iter().flat_map(|v| v.to_le_bytes()).collect()
}

pub fn ppd() -> f32 {
    MONITOR_DISTANCE * (MONITOR_RESOLUTION_X / MONITOR_WIDTH) * (std::f32::consts::PI / 180.0)
}
