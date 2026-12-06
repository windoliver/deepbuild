// The mip step for a compute output (issues #483, #4387; canvas primitives: Operator output):
// each level the area mean of the one above in f32, a 2 × 2 box or three taps along an odd side.

@group(0) @binding(0) var above: texture_2d<f32>;
@group(0) @binding(1) var below: texture_storage_2d<FORMAT, write>;

fn taps(i: u32, n: u32, odd: bool) -> vec3<f32> {
    if (!odd) {
        return vec3<f32>(0.5, 0.5, 0.0);
    }
    let w = f32(n);
    return vec3<f32>(w - f32(i), w, f32(i) + 1.0) / (2.0 * w + 1.0);
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) g: vec3<u32>) {
    let size = textureDimensions(below);
    if (g.x >= size.x || g.y >= size.y) {
        return;
    }
    let dims = textureDimensions(above);
    let top = dims - vec2<u32>(1u);
    let p = g.xy * 2u;
    let odd = dims == size * 2u + vec2<u32>(1u);
    if (!any(odd)) {
        let s = textureLoad(above, min(p, top), 0)
            + textureLoad(above, min(p + vec2<u32>(1u, 0u), top), 0)
            + textureLoad(above, min(p + vec2<u32>(0u, 1u), top), 0)
            + textureLoad(above, min(p + vec2<u32>(1u, 1u), top), 0);
        textureStore(below, g.xy, s * 0.25);
        return;
    }
    let wx = taps(g.x, size.x, odd.x);
    let wy = taps(g.y, size.y, odd.y);
    let n = select(vec2<u32>(2u), vec2<u32>(3u), odd);
    var s = vec4<f32>(0.0);
    for (var y = 0u; y < n.y; y++) {
        var row = vec4<f32>(0.0);
        for (var x = 0u; x < n.x; x++) {
            row += wx[x] * textureLoad(above, min(p + vec2<u32>(x, y), top), 0);
        }
        s += wy[y] * row;
    }
    textureStore(below, g.xy, s);
}
