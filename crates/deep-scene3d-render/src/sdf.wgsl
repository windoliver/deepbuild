struct Sdf {
    inv: mat4x4<f32>,
    size: vec4<f32>,
    counts: vec4<u32>,
    reach: vec4<f32>,
};

struct Placed {
    lo: vec4<f32>,
    hi: vec4<f32>,
    at: vec4<u32>,
};

@group(0) @binding(0) var sdf_depth: texture_depth_2d;
@group(0) @binding(1) var sdf_normal: texture_2d<f32>;
@group(0) @binding(2) var<uniform> sdf: Sdf;
@group(0) @binding(3) var<storage, read> sdf_fields: array<f32>;
@group(0) @binding(4) var<storage, read> sdf_placed: array<Placed>;
@group(0) @binding(5) var sdf_out: texture_storage_2d<rgba16float, write>;
@group(0) @binding(6) var sdf_seen: texture_2d<f32>;
@group(0) @binding(7) var<storage, read> sdf_models: array<mat3x4<f32>>;

const GOLDEN_TURN: f32 = 2.3999632;

fn field_at(f: Placed, c: vec3<u32>) -> f32 {
    let n = f.at.y;
    return sdf_fields[f.at.x + c.x + n * (c.y + n * c.z)];
}

fn turn_of(m: mat3x4<f32>) -> mat3x3<f32> {
    let x = vec3<f32>(m[0].x, m[1].x, m[2].x);
    let y = vec3<f32>(m[0].y, m[1].y, m[2].y);
    let z = vec3<f32>(m[0].z, m[1].z, m[2].z);
    return mat3x3<f32>(normalize(x), normalize(y), normalize(z));
}

fn at_of(m: mat3x4<f32>) -> vec3<f32> {
    return vec3<f32>(m[0].w, m[1].w, m[2].w);
}

fn field_distance(f: Placed, m: mat3x4<f32>, p: vec3<f32>, best: f32) -> f32 {
    let turn = turn_of(m);
    let at = at_of(m);
    let q = vec3<f32>(dot(turn[0], p) - dot(turn[0], at), dot(turn[1], p) - dot(turn[1], at), dot(turn[2], p) - dot(turn[2], at));
    let n = f.at.y;
    let cell = (f.hi.xyz - f.lo.xyz) / f32(n);
    let first = f.lo.xyz + 0.5 * cell;
    let last = f.hi.xyz - 0.5 * cell;
    let inside = clamp(q, first, last);
    let away = length(q - inside);
    if away >= best {
        return best;
    }
    let g = (inside - first) / cell;
    let c = min(vec3<u32>(floor(g)), vec3<u32>(n - 2u));
    let t = clamp(g - vec3<f32>(c), vec3<f32>(0.0), vec3<f32>(1.0));
    var sum = 0.0;
    for (var k = 0u; k < 8u; k++) {
        let o = vec3<u32>(k & 1u, (k >> 1u) & 1u, (k >> 2u) & 1u);
        let w = select(1.0 - t, t, o == vec3<u32>(1u));
        sum += w.x * w.y * w.z * field_at(f, c + o);
    }
    return min(best, sum + away);
}

fn scene_distance(p: vec3<f32>) -> f32 {
    var best = 3.0e38;
    for (var i = 0u; i < sdf.counts.x; i++) {
        best = field_distance(sdf_placed[i], sdf_models[i], p, best);
    }
    return best;
}

fn scene_reach() -> f32 {
    if sdf.reach.y == 0.0 {
        return sdf.reach.x;
    }
    var lo = vec3<f32>(3.0e38);
    var hi = vec3<f32>(-3.0e38);
    for (var i = 0u; i < sdf.counts.x; i++) {
        let f = sdf_placed[i];
        let turn = turn_of(sdf_models[i]);
        let at = at_of(sdf_models[i]);
        for (var k = 0u; k < 8u; k++) {
            let c = select(f.lo.xyz, f.hi.xyz, ((vec3<u32>(k) >> vec3<u32>(0u, 1u, 2u)) & vec3<u32>(1u)) == vec3<u32>(1u));
            let w = at + turn[0] * c.x + turn[1] * c.y + turn[2] * c.z;
            lo = min(lo, w);
            hi = max(hi, w);
        }
    }
    return length(hi - lo);
}

fn cone_open(p: vec3<f32>, n: vec3<f32>, dir: vec3<f32>, shift: f32, reach: f32) -> f32 {
    let wide = sdf.size.z;
    let lift = bitcast<f32>(sdf.counts.w);
    let rise = dot(dir, n);
    let start = p + n * lift;
    let steps = sdf.counts.z;
    let ratio = pow(max(reach / lift, 1.0), 1.0 / f32(max(steps, 2u) - 1u));
    var open = 1.0;
    var t = lift * pow(ratio, shift);
    for (var s = 0u; s < steps; s++) {
        let d = max(scene_distance(start + dir * t), 0.0);
        let width = min(t * wide, lift + t * rise);
        open = min(open, clamp(d / width, 0.0, 1.0));
        if open <= 0.0 {
            break;
        }
        t *= ratio;
    }
    return open;
}

@compute @workgroup_size(8, 8)
fn sdf_main(@builtin(global_invocation_id) id: vec3<u32>) {
    let dims = vec2<u32>(sdf.size.xy);
    if any(id.xy >= dims) {
        return;
    }
    let seen = textureLoad(sdf_seen, id.xy, 0).rg;
    let depth = textureLoad(sdf_depth, id.xy, 0);
    let raw = textureLoad(sdf_normal, id.xy, 0).xyz;
    if depth <= 0.0 || dot(raw, raw) <= 0.0 {
        textureStore(sdf_out, id.xy, vec4<f32>(seen, 0.0, 1.0));
        return;
    }
    let uv = (vec2<f32>(id.xy) + vec2<f32>(0.5)) / sdf.size.xy;
    let h = sdf.inv * vec4<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, depth, 1.0);
    let p = h.xyz / h.w;
    let near = sdf.inv * vec4<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 1.0, 1.0);
    let away = length(p - near.xyz / near.w);
    let shift = fract(52.9829189 * fract(dot(vec2<f32>(id.xy), vec2<f32>(0.06711056, 0.00583715))));
    let n = normalize(raw);
    let side = select(vec3<f32>(1.0, 0.0, 0.0), vec3<f32>(0.0, 1.0, 0.0), abs(n.x) > 0.9);
    let u = normalize(cross(side, n));
    let v = cross(n, u);
    let cones = sdf.counts.y;
    let reach = scene_reach();
    var open = 0.0;
    for (var i = 0u; i < cones; i++) {
        let r = sqrt((f32(i) + 0.5) / f32(cones));
        let turn = f32(i) * GOLDEN_TURN;
        let dir = normalize(u * (r * cos(turn)) + v * (r * sin(turn)) + n * sqrt(max(1.0 - r * r, 0.0)));
        open += cone_open(p, n, dir, shift, reach);
    }
    textureStore(sdf_out, id.xy, vec4<f32>(seen, open / f32(cones), -away));
}
