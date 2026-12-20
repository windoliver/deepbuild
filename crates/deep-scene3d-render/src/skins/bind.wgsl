@group(1) @binding(100) var<uniform> op_bind: vec4<u32>;
@group(1) @binding(101) var<storage, read> op_bones: array<mat4x4<f32>>;
@group(1) @binding(102) var<storage, read> op_attrs: array<vec4<f32>>;
@group(1) @binding(103) var<storage, read_write> op_flags: array<atomic<u32>, 2>;
@group(1) @binding(104) var<storage, read_write> op_bound: array<f32>;

var<private> op_vertex: u32;
var<private> op_frame: OpFrame;

fn op_bone(k: u32) -> mat4x4<f32> {
    return op_bones[k];
}

fn op_attribute(k: u32) -> vec4<f32> {
    return op_attrs[k * op_bind.z + op_vertex];
}

fn op_finite(v: vec3<f32>) -> bool {
    return all((bitcast<vec3<u32>>(v) & vec3<u32>(0x7f800000u)) != vec3<u32>(0x7f800000u));
}

fn op_bind_steps(k: u32, bp: ptr<function, vec3<f32>>, bn: ptr<function, vec3<f32>>, bt: ptr<function, vec3<f32>>) {
    op_vertex = k;
    op_frame = OpFrame(mat4x4<f32>(), mat4x4<f32>(), vec4<f32>(0.0), vec4<f32>(1.0), vec4<f32>(bitcast<f32>(op_bind.x), 0.0, 0.0, 0.0), vec4<u32>(op_bind.y, 0u, 0u, 0u));
    let o = k * FLOATS;
    let p = *bp;
    let n = select(*bn, normalize(*bn), dot(*bn, *bn) > 0.0);
    let g = MatGeom(vec4<f32>(p, 1.0), n, n, n, vec2<f32>(bind_pose[o + 7u], bind_pose[o + 8u]), p, vec4<f32>(*bt, bind_pose[o + TANGENT + 3u]), 0.0, 0.5, p, n);
    let b = k * 6u;
    op_bound[b] = p.x;
    op_bound[b + 1u] = p.y;
    op_bound[b + 2u] = p.z;
    op_bound[b + 3u] = n.x;
    op_bound[b + 4u] = n.y;
    op_bound[b + 5u] = n.z;
    if OP_BIND_MOVES {
        var d = op_bind_offset(g);
        if !op_finite(d) {
            d = vec3<f32>(0.0);
        }
        let reach = length(d);
        if reach > OP_OFFSET_MAX * 1.0001 {
            atomicStore(&op_flags[0], 1u);
        }
        if reach > OP_OFFSET_MAX {
            d = d * (OP_OFFSET_MAX / reach);
        }
        *bp = p + d;
    }
    if OP_BIND_TURNS {
        let m = op_bind_normal(g);
        let size = dot(m, m);
        let valid = op_finite(m) && op_finite(vec3<f32>(size)) && size > 0.0;
        if valid || !OP_KEEPS_NORMAL {
            let turned = m / sqrt(size);
            *bn = turned;
            *bt = *bt - turned * dot(turned, *bt);
        }
        if !valid {
            atomicMin(&op_flags[1], k);
        }
    }
}
