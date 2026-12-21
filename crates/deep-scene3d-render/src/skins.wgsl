struct Params {
    counts: vec4<u32>,
};

const FLOATS: u32 = 15u;
const TANGENT: u32 = 11u;
const DELTA: u32 = 9u;

struct Moving {
    shape: u32,
    weight: f32,
};

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> bind_pose: array<f32>;
@group(0) @binding(2) var<storage, read> joints: array<vec4<u32>>;
@group(0) @binding(3) var<storage, read> weights: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read> palette: array<vec4<f32>>;
@group(0) @binding(5) var<storage, read_write> skinned: array<f32>;
@group(0) @binding(6) var<storage, read> deltas: array<f32>;
@group(0) @binding(7) var<storage, read> moving: array<Moving>;

@compute @workgroup_size(64)
fn preskin(@builtin(global_invocation_id) id: vec3<u32>) {
    let k = id.x;
    if k >= params.counts.x {
        return;
    }
    let j = joints[k];
    let w = weights[k];
    var r0 = vec4<f32>(0.0);
    var r1 = vec4<f32>(0.0);
    var r2 = vec4<f32>(0.0);
    for (var i = 0u; i < 4u; i++) {
        let b = j[i] * 3u;
        r0 += w[i] * palette[b];
        r1 += w[i] * palette[b + 1u];
        r2 += w[i] * palette[b + 2u];
    }
    let o = k * FLOATS;
    var bp = vec3<f32>(bind_pose[o], bind_pose[o + 1u], bind_pose[o + 2u]);
    var bn = vec3<f32>(bind_pose[o + 3u], bind_pose[o + 4u], bind_pose[o + 5u]);
    var bt = vec3<f32>(bind_pose[o + TANGENT], bind_pose[o + TANGENT + 1u], bind_pose[o + TANGENT + 2u]);
    for (var a = 0u; a < params.counts.z; a++) {
        let m = moving[a];
        let d = (m.shape * params.counts.x + k) * DELTA;
        bp += m.weight * vec3<f32>(deltas[d], deltas[d + 1u], deltas[d + 2u]);
        bn += m.weight * vec3<f32>(deltas[d + 3u], deltas[d + 4u], deltas[d + 5u]);
        bt += m.weight * vec3<f32>(deltas[d + 6u], deltas[d + 7u], deltas[d + 8u]);
    }
    let p = vec4<f32>(bp, 1.0);
    skinned[o] = dot(r0, p);
    skinned[o + 1u] = dot(r1, p);
    skinned[o + 2u] = dot(r2, p);
    let c0 = cross(r1.xyz, r2.xyz);
    let c1 = cross(r2.xyz, r0.xyz);
    let c2 = cross(r0.xyz, r1.xyz);
    let side = select(1.0, -1.0, dot(r0.xyz, c0) < 0.0);
    let nn = normalize(side * vec3<f32>(dot(c0, bn), dot(c1, bn), dot(c2, bn)));
    skinned[o + 3u] = nn.x;
    skinned[o + 4u] = nn.y;
    skinned[o + 5u] = nn.z;
    let moved = vec3<f32>(dot(r0.xyz, bt), dot(r1.xyz, bt), dot(r2.xyz, bt));
    let along = moved - nn * dot(nn, moved);
    let tt = select(along, along / sqrt(dot(along, along)), dot(along, along) > 0.0);
    skinned[o + TANGENT] = tt.x;
    skinned[o + TANGENT + 1u] = tt.y;
    skinned[o + TANGENT + 2u] = tt.z;
    if params.counts.y == 1u {
        skinned[o + TANGENT + 3u] = 1.0;
    }
}
