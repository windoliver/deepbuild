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

const TAP_LEAN: f32 = 0.35;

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

fn between_texels(at: vec2<f32>) -> vec4<f32> {
    return textureSampleLevel(wide_linear, between, at / map.wide_size, 0.0);
}

@fragment
fn lens_resample_fs(@builtin(position) pos: vec4<f32>) -> Mapped {
    let straight = straight_at(pos.xy);
    let at = wide_at(straight);
    let out = straight / max(length(straight), 1e-9);
    let apart = out * TAP_LEAN * (lens_stretch(straight, map.mapping).x - 1.0);
    let color = 0.5 * (between_texels(at - apart) + between_texels(at + apart));
    let texel = nearest(at);
    return Mapped(color, textureLoad(wide_ids, texel, 0).r, textureLoad(wide_depth, texel, 0));
}

@fragment
fn lens_resample_nearest_fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    return textureLoad(wide_linear, nearest(wide_at(straight_at(pos.xy))), 0);
}
