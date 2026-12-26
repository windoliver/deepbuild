@group(0) @binding(0) var depth_t: texture_depth_2d;
@group(0) @binding(1) var normal_t: texture_2d<f32>;
@group(0) @binding(2) var reflect_t: texture_2d<f32>;
@group(0) @binding(3) var indirect_t: texture_2d<f32>;
@group(0) @binding(4) var held_t: texture_2d<f32>;

struct Pair {
    @location(0) reflect: vec4<f32>,
    @location(1) indirect: vec4<f32>,
};

const TAPS = array<f32, 3>(0.375, 0.25, 0.0625);
const INDIRECT_REACH: i32 = 6;

@vertex
fn denoise_vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
    let uv = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u));
    return vec4<f32>(uv * 2.0 - 1.0, 0.0, 1.0);
}

fn facing_at(q: vec2<i32>) -> vec4<f32> {
    let n = textureLoad(normal_t, q, 0);
    return select(n, vec4<f32>(normalize(n.xyz), n.w), dot(n.xyz, n.xyz) > 1.5);
}

fn alike(d0: f32, n0: vec4<f32>, q: vec2<i32>) -> f32 {
    let d = textureLoad(depth_t, q, 0);
    if d <= 0.0 {
        return 0.0;
    }
    let n = facing_at(q);
    let facing = pow(max(dot(n0.xyz, n.xyz), 0.0), 16.0);
    let near = exp(-abs(d - d0) / (0.01 * d0 + 1e-6));
    let rough = exp(-8.0 * abs(n.w - n0.w));
    return facing * near * rough;
}

@fragment
fn filter_fs(@builtin(position) pos: vec4<f32>) -> Pair {
    let px = vec2<i32>(pos.xy);
    let own = Pair(textureLoad(reflect_t, px, 0), textureLoad(indirect_t, px, 0));
    let d0 = textureLoad(depth_t, px, 0);
    if d0 <= 0.0 {
        return own;
    }
    let n0 = facing_at(px);
    let last = vec2<i32>(textureDimensions(depth_t)) - 1;
    var r = vec3<f32>(0.0);
    var g = vec3<f32>(0.0);
    var wr = 0.0;
    var wg = 0.0;
    for (var y = -2; y <= 2; y++) {
        for (var x = -2; x <= 2; x++) {
            let q = clamp(px + vec2<i32>(x, y), vec2<i32>(0), last);
            let a = textureLoad(reflect_t, q, 0);
            if a.w > 0.5 {
                let w = TAPS[abs(x)] * TAPS[abs(y)] * alike(d0, n0, q);
                r += w * a.rgb;
                wr += w;
            }
        }
    }
    for (var y = -INDIRECT_REACH; y <= INDIRECT_REACH; y++) {
        for (var x = -INDIRECT_REACH; x <= INDIRECT_REACH; x++) {
            let q = clamp(px + vec2<i32>(x, y), vec2<i32>(0), last);
            let b = textureLoad(indirect_t, q, 0);
            if b.w > 0.5 {
                let w = alike(d0, n0, q);
                g += w * b.rgb;
                wg += w;
            }
        }
    }
    var out = own;
    if own.reflect.w > 0.5 && wr > 0.0 {
        out.reflect = vec4<f32>(r / wr, own.reflect.w);
    }
    if own.indirect.w > 0.5 && wg > 0.0 {
        out.indirect = vec4<f32>(g / wg, own.indirect.w);
    }
    return out;
}

@fragment
fn sum_fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    let b = textureLoad(indirect_t, vec2<i32>(pos.xy), 0);
    return select(vec4<f32>(0.0), vec4<f32>(b.rgb, 1.0), b.w > 0.5);
}

@fragment
fn held_fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    let px = vec2<i32>(pos.xy);
    let b = textureLoad(indirect_t, px, 0);
    let h = textureLoad(held_t, px, 0);
    return select(b, vec4<f32>(0.5 * (b.rgb + h.rgb), b.w), b.w > 0.5 && h.w > 0.5);
}

@fragment
fn store_fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    return textureLoad(indirect_t, vec2<i32>(pos.xy), 0);
}
