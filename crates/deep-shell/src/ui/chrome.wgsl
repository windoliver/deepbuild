// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

struct Composite {
    bounds: vec4<f32>,
    drawn: vec4<f32>,
    radii: vec4<f32>,
    screen: vec4<f32>,
    params: vec4<f32>,
}

@group(0) @binding(0) var<uniform> composite: Composite;
@group(0) @binding(1) var source: texture_2d<f32>;
@group(0) @binding(2) var linear: sampler;

@vertex
fn composite_vs(@builtin(vertex_index) corner_index: u32) -> @builtin(position) vec4<f32> {
    let unit = vec2<f32>(f32(corner_index & 1u), f32(corner_index >> 1u));
    let pixel = composite.drawn.xy + unit * composite.drawn.zw;
    let screen = composite.screen.xy;
    return vec4<f32>(pixel.x / screen.x * 2.0 - 1.0, 1.0 - pixel.y / screen.y * 2.0, 0.0, 1.0);
}

fn quad_sdf(p: vec2<f32>, bounds: vec4<f32>, radii: vec4<f32>) -> f32 {
    let half_size = bounds.zw * 0.5;
    let center = bounds.xy + half_size;
    let to_point = p - center;
    var radius = radii.z;
    if to_point.x < 0.0 {
        radius = select(radii.w, radii.x, to_point.y < 0.0);
    } else {
        radius = select(radii.z, radii.y, to_point.y < 0.0);
    }
    let edge = abs(to_point) - half_size + vec2<f32>(radius);
    return length(max(edge, vec2<f32>(0.0))) + min(0.0, max(edge.x, edge.y)) - radius;
}

@fragment
fn composite_fs(@builtin(position) position: vec4<f32>) -> @location(0) vec4<f32> {
    let pixel = position.xy;
    let distance = quad_sdf(pixel, composite.bounds, composite.radii);
    let edge = composite.params.y;
    let coverage = select(saturate(0.5 - distance), saturate(-distance / edge), edge > 0.0);
    var color: vec4<f32>;
    if composite.params.z > 0.5 {
        color = textureLoad(source, vec2<i32>(pixel - composite.screen.zw), 0);
    } else {
        let uv = (pixel - composite.drawn.xy) / composite.drawn.zw;
        color = textureSampleLevel(source, linear, uv, 0.0);
    }
    return color * (composite.params.x * coverage);
}

@group(0) @binding(0) var<uniform> downsample: vec4<u32>;
@group(0) @binding(1) var copied: texture_2d<f32>;

@vertex
fn fullscreen_vs(@builtin(vertex_index) vertex_index: u32) -> @builtin(position) vec4<f32> {
    let p = vec2<f32>(f32((vertex_index << 1u) & 2u), f32(vertex_index & 2u));
    return vec4<f32>(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
}

@fragment
fn downsample_fs(@builtin(position) position: vec4<f32>) -> @location(0) vec4<f32> {
    let step = downsample.x;
    let base = vec2<u32>(position.xy) * step;
    let last = textureDimensions(copied) - vec2<u32>(1u);
    var sum = vec4<f32>(0.0);
    for (var y = 0u; y < step; y++) {
        for (var x = 0u; x < step; x++) {
            sum += textureLoad(copied, min(base + vec2<u32>(x, y), last), 0);
        }
    }
    return sum / f32(step * step);
}
