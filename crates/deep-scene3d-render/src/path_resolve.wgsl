@group(0) @binding(0) var<storage, read> finals: array<vec4<f32>>;
@group(0) @binding(1) var<uniform> size: vec4<u32>;

@vertex
fn resolve_vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
    let uv = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u));
    return vec4<f32>(uv * 2.0 - 1.0, 0.0, 1.0);
}

@fragment
fn resolve_fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    let p = vec2<u32>(pos.xy);
    if p.x >= size.x || p.y >= size.y {
        discard;
    }
    return finals[p.y * size.x + p.x];
}
