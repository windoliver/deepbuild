@group(2) @binding(5) var ray_t: texture_2d<f32>;

fn ray_seen(pos: vec4<f32>, slot: u32) -> f32 {
    let dims = vec2<i32>(textureDimensions(ray_t));
    let px = vec2<i32>(pos.xy);
    if any(px >= dims) {
        return -1.0;
    }
    let d = textureLoad(ao_depth, px, 0);
    if abs(d - pos.z) > 1e-6 + 1e-5 * d {
        return -1.0;
    }
    return textureLoad(ray_t, px, 0)[slot];
}

fn ray_lit(lit: ptr<function, f32>, tint: ptr<function, vec3<f32>>, pos: vec4<f32>, ray: u32, receives: bool) {
    if ray == 0u || !receives {
        return;
    }
    let seen = ray_seen(pos, ray - 1u);
    if seen >= 0.0 {
        *lit = seen;
        *tint = vec3<f32>(1.0);
    }
}
