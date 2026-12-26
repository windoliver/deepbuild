fn lens_bent(straight: vec2<f32>, mapping: f32) -> vec2<f32> {
    let squared = dot(straight, straight);
    if mapping < 0.5 || squared < 1e-12 {
        return straight;
    }
    if mapping < 1.5 {
        return straight * (2.0 / (1.0 + sqrt(1.0 + squared)));
    }
    let slope = sqrt(squared);
    return straight * (atan(slope) / slope);
}

fn lens_straight(bent: vec2<f32>, mapping: f32) -> vec2<f32> {
    let squared = dot(bent, bent);
    if mapping < 0.5 || squared < 1e-12 {
        return bent;
    }
    if mapping < 1.5 {
        return bent / max(1.0 - 0.25 * squared, 1e-3);
    }
    let angle = min(sqrt(squared), 1.5);
    return bent * (tan(angle) / angle);
}

fn lens_stretch(straight: vec2<f32>, mapping: f32) -> vec2<f32> {
    let squared = dot(straight, straight);
    let bent = lens_bent(straight, mapping);
    if mapping < 0.5 || squared < 1e-12 {
        return vec2<f32>(1.0);
    }
    let growth = select(1.0, 1.0 + 0.25 * dot(bent, bent), mapping < 1.5);
    return vec2<f32>((1.0 + squared) / growth, sqrt(squared / dot(bent, bent)));
}

fn lens_onto(px: vec2<f32>, size: vec2<f32>, focal: f32, mapping: f32) -> vec2<f32> {
    let centre = size * 0.5;
    return centre + lens_bent((px - centre) / focal, mapping) * focal;
}

fn lens_off(px: vec2<f32>, size: vec2<f32>, focal: f32, mapping: f32) -> vec2<f32> {
    let centre = size * 0.5;
    return centre + lens_straight((px - centre) / focal, mapping) * focal;
}

fn lens_nearest(p: vec2<f32>, a: vec2<f32>, b: vec2<f32>, size: vec2<f32>, focal: f32, mapping: f32) -> vec2<f32> {
    let d = b - a;
    let long = length(d);
    let seen = lens_onto(p, size, focal, mapping);
    if long < 1e-6 {
        return vec2<f32>(0.0, distance(seen, lens_onto(a, size, focal, mapping)));
    }
    let dir = d / long;
    var along = clamp(dot(p - a, dir), 0.0, long);
    for (var i = 0; i < 2; i++) {
        let foot = lens_onto(a + dir * along, size, focal, mapping);
        let onward = lens_onto(a + dir * (along + 1.0), size, focal, mapping) - foot;
        along = clamp(along + dot(seen - foot, onward) / max(dot(onward, onward), 1e-9), 0.0, long);
    }
    return vec2<f32>(along / long, distance(seen, lens_onto(a + dir * along, size, focal, mapping)));
}

fn lens_clip(c: vec4<f32>, half_view: vec2<f32>, mapping: f32) -> vec4<f32> {
    if mapping < 0.5 || c.w <= 0.0 {
        return c;
    }
    return vec4<f32>(lens_bent(c.xy / c.w * half_view, mapping) / half_view * c.w, c.zw);
}

fn lens_unclip(ndc: vec4<f32>, half_view: vec2<f32>, mapping: f32) -> vec4<f32> {
    if mapping < 0.5 {
        return ndc;
    }
    return vec4<f32>(lens_straight(ndc.xy / ndc.w * half_view, mapping) / half_view * ndc.w, ndc.zw);
}
