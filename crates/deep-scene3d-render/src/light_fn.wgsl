fn lamp_shape(li: Light, table: u32, w: vec3<f32>) -> vec3<f32> {
    let file = table & 31u;
    let pattern = (table >> 5u) & 31u;
    var light = vec3<f32>(1.0);
    if file + pattern == 0u {
        return light;
    }
    let down = acos(clamp(dot(w, li.dir.xyz), -1.0, 1.0));
    let around = atan2(dot(w, normalize(li.up.xyz)), dot(w, normalize(li.right.xyz))) / TAU;
    if file != 0u {
        let at = vec2<f32>(fract(around - f32(table >> 10u) / 16384.0 + 1.0), down / PI);
        light *= textureSampleLevel(ies_tables, ies_sampler, at, i32(file - 1u), 0.0).r;
    }
    if pattern != 0u {
        var top = PI;
        if li.pos.w > 2.5 {
            top = 0.5 * PI;
        } else if li.pos.w > 1.5 {
            top = acos(clamp(li.cone.x, -1.0, 1.0));
        }
        let at = vec2<f32>(fract(around + 1.0), min(down / max(top, 1e-4), 1.0));
        light *= textureSampleLevel(ies_tables, ies_sampler, at, i32(pattern - 1u), 0.0).rgb;
    }
    return light;
}

fn emission_level(layer: i32, uv: vec2<f32>, k: u32, size: vec2<f32>) -> vec3<f32> {
    let w = vec2<f32>(max(vec2<u32>(size) >> vec2<u32>(k), vec2<u32>(1u)));
    let px = clamp(uv * w, vec2<f32>(0.5), w - 0.5) + vec2<f32>(f32(128u - (128u >> k)), 0.0);
    let page = vec2<f32>(256.0, 128.0);
    return textureSampleLevel(ies_tables, ies_sampler, px / page, layer, 0.0).rgb;
}

fn emission_size(layer: i32) -> vec2<f32> {
    return max(textureLoad(ies_tables, vec2<i32>(128, 64), layer, 0).rg, vec2<f32>(1.0));
}
