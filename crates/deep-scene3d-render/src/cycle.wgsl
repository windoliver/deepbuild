@group(4) @binding(4) var<storage, read> cycle: array<vec4<f32>>;

fn cycle_frames(op: vec2<u32>) -> vec3<f32> {
    let count = cycle[0].x;
    let rate = bitcast<f32>(op.y);
    let turn = fract(fract(rate * cycle[1].x) + rate * cycle[1].y + bitcast<f32>(op.x));
    let at = turn * count;
    let first = min(floor(at), count - 1.0);
    let mixed = cycle[0].z > 0.5 && first + 1.0 < count;
    return vec3<f32>(first, select(first, first + 1.0, mixed), select(0.0, at - floor(at), mixed));
}

fn cycled_out(p: vec3<f32>, n: vec4<f32>, e: Element, uv: vec4<f32>, tangent: vec4<f32>, vertex: u32) -> MeshOut {
    if cycle[0].x < 0.5 {
        return mesh_out(p, n, e, uv, tangent);
    }
    let frames = cycle_frames(e.op.xy);
    let stride = u32(cycle[0].y);
    let a = 2u + (u32(frames.x) * stride + vertex) * 2u;
    let b = 2u + (u32(frames.y) * stride + vertex) * 2u;
    let at = cycle[a].xyz + (cycle[b].xyz - cycle[a].xyz) * frames.z;
    let facing = cycle[a + 1u].xyz + (cycle[b + 1u].xyz - cycle[a + 1u].xyz) * frames.z;
    return mesh_out(at, vec4<f32>(facing, n.w), e, uv, tangent);
}
