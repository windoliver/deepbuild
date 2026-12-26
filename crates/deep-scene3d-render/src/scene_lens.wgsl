fn px_per_m(c: vec4<f32>) -> f32 {
    if frame.right.w > 0.5 {
        return frame.viewport.z / c.w / lens_stretch(lens_slope(to_px(c)), frame.right.w).y;
    }
    if frame.viewport.w > 0.5 {
        return frame.viewport.z / c.w;
    }
    return frame.viewport.z;
}

fn lens_slope(p: vec2<f32>) -> vec2<f32> {
    return (p - frame.viewport.xy * 0.5) / frame.viewport.z;
}

fn onto_frame(p: vec2<f32>) -> vec2<f32> {
    return lens_onto(p, frame.viewport.xy, frame.viewport.z, frame.right.w);
}

fn off_frame(p: vec2<f32>) -> vec2<f32> {
    return lens_off(p, frame.viewport.xy, frame.viewport.z, frame.right.w);
}

const WIDEST_STRETCH: f32 = 6.0;

fn widest_stretch(a: vec2<f32>, b: vec2<f32>) -> f32 {
    if frame.right.w < 0.5 {
        return 1.0;
    }
    let ends = max(lens_stretch(lens_slope(a), frame.right.w).x, lens_stretch(lens_slope(b), frame.right.w).x);
    return min(ends, WIDEST_STRETCH);
}
