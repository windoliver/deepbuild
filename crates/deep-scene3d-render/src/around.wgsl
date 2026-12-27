fn video_texel(x: i32, y: i32, size: vec2<i32>) -> vec3<f32> {
    let u = ((x % size.x) + size.x) % size.x;
    return textureLoad(video_frame, vec2<i32>(u, clamp(y, 0, size.y - 1)), 0).rgb;
}

fn around(e: vec3<f32>) -> vec3<f32> {
    let uv = vec2<f32>(atan2(e.x, -e.z) / (2.0 * PI) + 0.5, acos(clamp(e.y, -1.0, 1.0)) / PI);
    let size = vec2<i32>(textureDimensions(video_frame));
    let at = uv * vec2<f32>(size) - 0.5;
    let i = vec2<i32>(floor(at));
    let f = at - floor(at);
    let top = mix(video_texel(i.x, i.y, size), video_texel(i.x + 1, i.y, size), f.x);
    let low = mix(video_texel(i.x, i.y + 1, size), video_texel(i.x + 1, i.y + 1, size), f.x);
    return mix(top, low, f.y);
}
