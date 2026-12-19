struct Params {
    counts: vec4<u32>,
    eye: vec4<f32>,
    forward: vec4<f32>,
    px: vec4<f32>,
};

struct Root {
    tri: vec4<u32>,
    bary: vec4<f32>,
};

const FLOATS: u32 = 15u;

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> roots: array<Root>;
@group(0) @binding(2) var<storage, read> points: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> ribbons: array<f32>;
@group(0) @binding(4) var<storage, read> scalp: array<f32>;
@group(0) @binding(5) var<storage, read> bind_pose: array<f32>;
@group(0) @binding(6) var<storage, read> joints: array<vec4<u32>>;
@group(0) @binding(7) var<storage, read> weights: array<vec4<f32>>;
@group(0) @binding(8) var<storage, read> palette: array<vec4<f32>>;

fn scalp_at(i: u32) -> vec3<f32> {
    let o = i * FLOATS;
    return vec3<f32>(scalp[o], scalp[o + 1u], scalp[o + 2u]);
}

fn skinned_at(i: u32) -> vec3<f32> {
    let j = joints[i];
    let w = weights[i];
    var r0 = vec4<f32>(0.0);
    var r1 = vec4<f32>(0.0);
    var r2 = vec4<f32>(0.0);
    for (var k = 0u; k < 4u; k++) {
        let b = j[k] * 3u;
        r0 += w[k] * palette[b];
        r1 += w[k] * palette[b + 1u];
        r2 += w[k] * palette[b + 2u];
    }
    let o = i * FLOATS;
    let p = vec4<f32>(bind_pose[o], bind_pose[o + 1u], bind_pose[o + 2u], 1.0);
    return vec3<f32>(dot(r0, p), dot(r1, p), dot(r2, p));
}

fn put(v: u32, p: vec3<f32>, n: vec3<f32>, uv: vec2<f32>, t: vec3<f32>) {
    let o = v * FLOATS;
    let row = array<f32, 15>(p.x, p.y, p.z, n.x, n.y, n.z, -1.0, uv.x, uv.y, uv.x, uv.y, t.x, t.y, t.z, 1.0);
    for (var k = 0u; k < FLOATS; k++) {
        ribbons[o + k] = row[k];
    }
}

fn across(t: vec3<f32>, d: vec3<f32>) -> vec3<f32> {
    let s = cross(t, d);
    if dot(s, s) > 1e-20 {
        return normalize(s);
    }
    let a = select(vec3<f32>(1.0, 0.0, 0.0), vec3<f32>(0.0, 1.0, 0.0), abs(t.x) > 0.9);
    return normalize(cross(t, a));
}

fn ribbon(i: u32, r: Root, a: vec3<f32>, b: vec3<f32>, c: vec3<f32>) {
    let pt = points[i];
    let o = a * r.bary.x + b * r.bary.y + c * r.bary.z;
    let e1 = normalize(b - a);
    let n = normalize(cross(b - a, c - a));
    let e2 = cross(n, e1);
    let count = u32(r.bary.w);
    let j = i - r.tri.w;
    let at = o + e1 * pt.x + e2 * pt.y + n * pt.z;
    var step = pt.xyz - points[max(i, 1u) - 1u].xyz;
    if j + 1u < count {
        step = points[i + 1u].xyz - pt.xyz;
    }
    let local_t = e1 * step.x + e2 * step.y + n * step.z;
    let t = select(e1, normalize(local_t), dot(local_t, local_t) > 1e-24);
    var d = -params.forward.xyz;
    var focal = params.px.x;
    if params.eye.w > 0.5 {
        d = params.eye.xyz - at;
        focal = params.px.x / max(length(d), 1e-9);
    }
    let side = across(t, d);
    let facing = normalize(cross(side, t));
    let width = max(params.forward.w, params.px.y / max(focal, 1e-12));
    let u = f32(j) / f32(max(count, 2u) - 1u);
    put(2u * i, at - side * (0.5 * width), facing, vec2<f32>(u, 0.0), t);
    put(2u * i + 1u, at + side * (0.5 * width), facing, vec2<f32>(u, 1.0), t);
}

@compute @workgroup_size(64)
fn pose_strands(@builtin(global_invocation_id) id: vec3<u32>) {
    if id.x >= params.counts.x {
        return;
    }
    let r = roots[u32(points[id.x].w)];
    ribbon(id.x, r, scalp_at(r.tri.x), scalp_at(r.tri.y), scalp_at(r.tri.z));
}

@compute @workgroup_size(64)
fn pose_strands_skinning_roots(@builtin(global_invocation_id) id: vec3<u32>) {
    if id.x >= params.counts.x {
        return;
    }
    let r = roots[u32(points[id.x].w)];
    ribbon(id.x, r, skinned_at(r.tri.x), skinned_at(r.tri.y), skinned_at(r.tri.z));
}
