struct Sdf {
    inv: mat4x4<f32>,
    size: vec4<f32>,
    counts: vec4<u32>,
};

struct Placed {
    row0: vec4<f32>,
    row1: vec4<f32>,
    row2: vec4<f32>,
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

const GOLDEN_TURN: f32 = 2.3999632;

fn field_at(f: Placed, c: vec3<u32>) -> f32 {
    let n = f.at.y;
    return sdf_fields[f.at.x + c.x + n * (c.y + n * c.z)];
}

fn field_distance(f: Placed, p: vec3<f32>, best: f32) -> f32 {
    let q = vec3<f32>(dot(f.row0.xyz, p) + f.row0.w, dot(f.row1.xyz, p) + f.row1.w, dot(f.row2.xyz, p) + f.row2.w);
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
        best = field_distance(sdf_placed[i], p, best);
    }
    return best;
}

fn cone_open(p: vec3<f32>, n: vec3<f32>, dir: vec3<f32>) -> f32 {
    let wide = sdf.size.z;
    let reach = sdf.size.w;
    let lift = bitcast<f32>(sdf.counts.w);
    let rise = dot(dir, n);
    let start = p + n * lift;
    var open = 1.0;
    var t = lift;
    var prev = lift;
    var last = 0.0;
    for (var s = 0u; s < sdf.counts.z; s++) {
        let here = min(t, reach);
        let d = max(scene_distance(start + dir * here), 0.0);
        let step = here - prev;
        var back = 0.0;
        if s > 0u && step > 0.0 {
            back = clamp((d * d - last * last + step * step) / (2.0 * step), 0.0, d);
        }
        let near = sqrt(max(d * d - back * back, 0.0));
        let at = max(here - back, lift);
        let width = min(at * wide, lift + at * rise);
        open = min(open, clamp(near / width, 0.0, 1.0));
        if open <= 0.0 || here >= reach {
            break;
        }
        prev = here;
        last = d;
        t = here + max(d, here * wide * 0.25);
    }
    return open;
}

@compute @workgroup_size(8, 8)
fn sdf_main(@builtin(global_invocation_id) id: vec3<u32>) {
    let dims = vec2<u32>(sdf.size.xy);
    if any(id.xy >= dims) {
        return;
    }
    let depth = textureLoad(sdf_depth, id.xy, 0);
    let raw = textureLoad(sdf_normal, id.xy, 0).xyz;
    if depth <= 0.0 || dot(raw, raw) <= 0.0 {
        textureStore(sdf_out, id.xy, vec4<f32>(0.0));
        return;
    }
    let uv = (vec2<f32>(id.xy) + vec2<f32>(0.5)) / sdf.size.xy;
    let h = sdf.inv * vec4<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, depth, 1.0);
    let p = h.xyz / h.w;
    let n = normalize(raw);
    let side = select(vec3<f32>(1.0, 0.0, 0.0), vec3<f32>(0.0, 1.0, 0.0), abs(n.x) > 0.9);
    let u = normalize(cross(side, n));
    let v = cross(n, u);
    let cones = sdf.counts.y;
    var open = 0.0;
    for (var i = 0u; i < cones; i++) {
        let r = sqrt((f32(i) + 0.5) / f32(cones));
        let turn = f32(i) * GOLDEN_TURN;
        let dir = normalize(u * (r * cos(turn)) + v * (r * sin(turn)) + n * sqrt(max(1.0 - r * r, 0.0)));
        open += cone_open(p, n, dir);
    }
    textureStore(sdf_out, id.xy, vec4<f32>(open / f32(cones), 0.0, 0.0, 1.0));
}
