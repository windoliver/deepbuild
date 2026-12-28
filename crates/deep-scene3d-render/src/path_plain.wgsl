fn hit_alpha(row: Inst, c: RayIntersection, arrived: Arrived, alpha: f32) -> f32 {
    return alpha;
}

fn hit_through(row: Inst, c: RayIntersection, arrived: Arrived, base: vec4<f32>, through: f32, open: f32, blends: bool) -> vec3<f32> {
    return transmits(base, through, open, blends);
}

fn hit_surface(row: Inst, hit: Hit, arrived: Arrived, wo: vec3<f32>, m: ptr<function, Mat>, g: ptr<function, Geo>) {
    if USES_PATTERN {
        draw_pattern(hit, footprint(arrived, hit.t), m, g);
    }
}

fn hit_mapped(row: Inst) -> bool {
    return false;
}

fn hit_starts(pixel: vec2<f32>) {}
