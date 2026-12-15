fn filter_at(li: Light, table: u32, w: vec3<f32>) -> vec3<f32> {
    let layer = table >> 5u;
    if layer == 0u {
        return vec3<f32>(1.0);
    }
    var top = PI;
    if li.pos.w > 2.5 {
        top = 0.5 * PI;
    } else if li.pos.w > 1.5 {
        top = acos(clamp(li.cone.x, -1.0, 1.0));
    }
    let v = min(acos(clamp(dot(w, li.dir.xyz), -1.0, 1.0)) / max(top, 1e-4), 1.0);
    let u = fract(atan2(dot(w, normalize(li.up.xyz)), dot(w, normalize(li.right.xyz))) / TAU + 1.0);
    return textureSampleLevel(ies_tables, ies_sampler, vec2<f32>(u, v), i32(layer - 1u), 0.0).rgb;
}
