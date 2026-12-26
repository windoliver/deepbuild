fn sheen_e(nv: f32, rough: f32, most: f32) -> f32 {
    return sheen_read(0u, nv, rough, most);
}

fn sheen_dims(nv: f32, rough: f32) -> f32 {
    return sheen_read(2048u, nv, rough, 1.0);
}

fn sheen_read(start: u32, nv: f32, rough: f32, most: f32) -> f32 {
    let x = clamp(nv * 63.0, 0.0, 63.0);
    let y = clamp(rough * 31.0, 0.0, 31.0);
    let x0 = u32(floor(x));
    let y0 = u32(floor(y));
    let x1 = min(x0 + 1u, 63u);
    let y1 = min(y0 + 1u, 31u);
    let fx = x - f32(x0);
    let fy = y - f32(y0);
    let a = mix(sheen_at(start + y0 * 64u + x0, most), sheen_at(start + y0 * 64u + x1, most), fx);
    let b = mix(sheen_at(start + y1 * 64u + x0, most), sheen_at(start + y1 * 64u + x1, most), fx);
    return mix(a, b, fy);
}

fn sheen_at(i: u32, most: f32) -> f32 {
    let one_hot = vec4<f32>(vec4<u32>(0u, 1u, 2u, 3u) == vec4<u32>(i & 3u));
    return min(dot(dfg[1024u + (i >> 2u)], one_hot), most);
}
