struct Quad {
    @location(0) rect: vec4<f32>,
    @location(1) color: vec4<f32>,
    @location(2) uv: vec4<f32>,
}

struct Out {
    @builtin(position) position: vec4<f32>,
    @location(0) color: vec4<f32>,
    @location(1) uv: vec2<f32>,
    @location(2) glyph: f32,
}

@group(0) @binding(0) var<uniform> screen: vec4<f32>;
@group(0) @binding(1) var atlas: texture_2d<f32>;
@group(0) @binding(2) var nearest: sampler;

@vertex
fn vs(@builtin(vertex_index) corner_index: u32, quad: Quad) -> Out {
    let corner = vec2<f32>(f32(corner_index & 1u), f32(corner_index >> 1u));
    let at = quad.rect.xy + corner * quad.rect.zw;
    var out: Out;
    out.position = vec4<f32>(at.x / screen.x * 2.0 - 1.0, 1.0 - at.y / screen.y * 2.0, 0.0, 1.0);
    out.color = quad.color;
    out.uv = quad.uv.xy + corner * quad.uv.zw;
    out.glyph = select(0.0, 1.0, quad.uv.z > 0.0);
    return out;
}

@fragment
fn fs(in: Out) -> @location(0) vec4<f32> {
    let coverage = textureSampleLevel(atlas, nearest, in.uv, 0.0).r;
    let alpha = in.color.a * mix(1.0, coverage, in.glyph);
    return vec4<f32>(in.color.rgb * alpha, alpha);
}
