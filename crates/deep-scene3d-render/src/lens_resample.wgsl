struct LensMap {
    frame_centre: vec2<f32>,
    frame_px: vec2<f32>,
    wide_centre: vec2<f32>,
    wide_texels: vec2<f32>,
    wide_size: vec2<f32>,
    focal: f32,
    mapping: f32,
}

@group(0) @binding(0) var<uniform> map: LensMap;
@group(0) @binding(1) var wide_linear: texture_2d<f32>;
@group(0) @binding(2) var between: sampler;
@group(0) @binding(3) var wide_ids: texture_2d<u32>;
@group(0) @binding(4) var wide_depth: texture_depth_2d;

struct Mapped {
    @location(0) color: vec4<f32>,
    @location(1) id: u32,
    @builtin(frag_depth) depth: f32,
}

@vertex
fn lens_resample_vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
    let corner = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u));
    return vec4<f32>(corner * 2.0 - 1.0, 0.0, 1.0);
}

fn straight_at(texel: vec2<f32>) -> vec2<f32> {
    return lens_straight((texel * map.frame_px - map.frame_centre) / map.focal, map.mapping);
}

fn wide_at(straight: vec2<f32>) -> vec2<f32> {
    return (straight * map.focal + map.wide_centre) * map.wide_texels;
}

fn nearest(at: vec2<f32>) -> vec2<i32> {
    return vec2<i32>(clamp(floor(at), vec2<f32>(0.0), map.wide_size - 1.0));
}

@fragment
fn lens_resample_fs(@builtin(position) pos: vec4<f32>) -> Mapped {
    let straight = straight_at(pos.xy);
    let at = wide_at(straight);
    let stretch = lens_stretch(straight, map.mapping) - 1.0;
    let slope = length(straight);
    let out = select(vec2<f32>(1.0, 0.0), straight / max(slope, 1e-9), slope > 1e-6);
    let around = vec2<f32>(-out.y, out.x);
    var sum = vec4<f32>(0.0);
    for (var i = 0; i < 4; i++) {
        let along = out * (f32(i) - 1.5) / 3.0 * stretch.x;
        for (var j = 0; j < 2; j++) {
            let across = around * (f32(j) - 0.5) * stretch.y;
            sum += textureSampleLevel(wide_linear, between, (at + along + across) / map.wide_size, 0.0);
        }
    }
    let texel = nearest(at);
    return Mapped(sum / 8.0, textureLoad(wide_ids, texel, 0).r, textureLoad(wide_depth, texel, 0));
}

@fragment
fn lens_resample_nearest_fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    return textureLoad(wide_linear, nearest(wide_at(straight_at(pos.xy))), 0);
}
