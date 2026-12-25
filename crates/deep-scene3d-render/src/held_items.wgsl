@group(0) @binding(0) var linear: texture_2d<f32>;
@group(0) @binding(1) var ids_ms: texture_multisampled_2d<u32>;

const SAMPLES: i32 = 4;
const NEAREST: f32 = 1.0;

struct Covered {
    @location(0) id: u32,
    @location(1) normal: vec4<f32>,
    @builtin(frag_depth) depth: f32,
};

@vertex
fn whole_vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4<f32> {
    let x = f32((vi << 1u) & 2u);
    let y = f32(vi & 2u);
    return vec4<f32>(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);
}

@fragment
fn seed_fs(@builtin(position) at: vec4<f32>) -> @location(0) vec4<f32> {
    return textureLoad(linear, vec2<i32>(at.xy), 0);
}

@fragment
fn covered_fs(@builtin(position) at: vec4<f32>) -> Covered {
    for (var i = 0; i < SAMPLES; i++) {
        let id = textureLoad(ids_ms, vec2<i32>(at.xy), i).xy;
        if any(id != vec2<u32>(0u)) {
            return Covered(id.x | (id.y << 16u), vec4<f32>(0.0), NEAREST);
        }
    }
    discard;
    return Covered(0u, vec4<f32>(0.0), 0.0);
}
