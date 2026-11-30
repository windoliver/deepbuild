@group(0) @binding(0) var frame: texture_2d<f32>;
@group(0) @binding(1) var card: texture_2d<f32>;
@group(0) @binding(2) var<uniform> lens: array<vec4<f32>, 3>;

@vertex
fn lens_vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4<f32> {
    let x = f32((vi << 1u) & 2u);
    let y = f32(vi & 2u);
    return vec4<f32>(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);
}

fn frame_at(at: vec2<i32>) -> vec4<f32> {
    let last = vec2<i32>(textureDimensions(frame)) - vec2<i32>(1);
    return textureLoad(frame, clamp(at, vec2<i32>(0), last), 0);
}

fn frame_between(at: vec2<f32>) -> vec4<f32> {
    let corner = floor(at - vec2<f32>(0.5));
    let share = at - vec2<f32>(0.5) - corner;
    let first = vec2<i32>(corner);
    let top = mix(frame_at(first), frame_at(first + vec2<i32>(1, 0)), share.x);
    let bottom = mix(frame_at(first + vec2<i32>(0, 1)), frame_at(first + vec2<i32>(1, 1)), share.x);
    return mix(top, bottom, share.y);
}

@fragment
fn lens_fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
    let middle = lens[0].xy;
    let radius = lens[0].z;
    let zoom = lens[0].w;
    let box = lens[1];
    let rim = lens[2].z;
    let offset = p.xy - middle;
    let far = length(offset);
    var color = frame_at(vec2<i32>(p.xy));
    if far <= radius {
        color = frame_between(middle + offset / zoom);
    }
    let on_rim = 1.0 - clamp(abs(far - radius) / rim, 0.0, 1.0);
    color = vec4<f32>(mix(color.rgb, vec3<f32>(0.09, 0.1, 0.12), on_rim), max(color.a, on_rim));
    let inside = p.xy - box.xy;
    if all(inside >= vec2<f32>(0.0)) && all(inside < box.zw) {
        let last = vec2<i32>(textureDimensions(card)) - vec2<i32>(1);
        let texel = textureLoad(card, clamp(vec2<i32>(inside * lens[2].xy / box.zw), vec2<i32>(0), last), 0);
        color = vec4<f32>(mix(color.rgb, texel.rgb, texel.a), max(color.a, texel.a));
    }
    return color;
}
