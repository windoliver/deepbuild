
fn surface_texel(in: Out) -> vec4<f32> {
    let size = vec2<f32>(textureDimensions(picture));
    let texel = vec2<i32>(clamp(floor(in.uv * size), vec2<f32>(0.0), size - vec2<f32>(1.0)));
    return textureLoad(picture, texel, 0);
}

@fragment
fn surface_fs(in: Out) -> @location(0) vec4<f32> {
    if clip_coverage(in.at, in.clip) == 0.0 {
        discard;
    }
    return surface_texel(in);
}

@fragment
fn surface_divided_fs(in: Out) -> @location(0) vec4<f32> {
    if clip_coverage(in.at, in.clip) == 0.0 {
        discard;
    }
    let c = surface_texel(in);
    if c.a <= 0.0 {
        return vec4<f32>(0.0);
    }
    return vec4<f32>(c.rgb / c.a, c.a);
}
