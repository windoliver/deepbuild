use super::*;

pub fn spline_input(points: &Value) -> String {
    let h = points.to_string().bytes().fold(0x811c_9dc5u32, |h, b| {
        (h ^ u32::from(b)).wrapping_mul(0x0100_0193)
    });
    format!("spline__{h:08x}")
}

pub fn spline_slots(points: &Value) -> Option<Vec<[f64; 4]>> {
    let pts = deep_canvas::steps::spline_points(points).ok()?;
    let mut slots = vec![[0.0; 4]; SPLINE_SLOTS as usize];
    for (k, c) in deep_canvas::steps::spline_table(&pts)
        .into_iter()
        .enumerate()
    {
        slots[k] = c;
    }
    for (k, p) in pts.iter().enumerate() {
        slots[16 + k / 4][k % 4] = p[0];
    }
    Some(slots)
}
