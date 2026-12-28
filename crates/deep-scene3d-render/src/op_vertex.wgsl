fn moved_out(p: vec3<f32>, n: vec4<f32>, e: Element, uv: vec4<f32>, tangent: vec4<f32>) -> MeshOut {
    let rest = mesh_out(p, n, e, uv, tangent);
    var o = op_vertex_offset(op_geom(rest, rest.tangent));
    if OP_AT_REST || !all(abs(o) < vec3<f32>(3.0e38)) {
        o = vec3<f32>(0.0);
    }
    let reach = length(o);
    if reach > OP_OFFSET_MAX {
        o = o * (OP_OFFSET_MAX / reach);
    }
    let scale = vec3<f32>(length(vec3<f32>(e.r0.x, e.r1.x, e.r2.x)), length(vec3<f32>(e.r0.y, e.r1.y, e.r2.y)), length(vec3<f32>(e.r0.z, e.r1.z, e.r2.z)));
    return mesh_out(p + o / max(scale, vec3<f32>(1e-9)), n, e, uv, tangent);
}

@vertex
fn mesh_vs(
    @location(0) p: vec3<f32>,
    @location(1) n: vec4<f32>,
    @location(2) r0: vec4<f32>,
    @location(3) r1: vec4<f32>,
    @location(4) r2: vec4<f32>,
    @location(5) color: u32,
    @location(6) pick: u32,
    @location(7) flags: u32,
    @location(8) tie: u32,
    @location(9) emission: vec4<f32>,
    @location(10) base: vec4<f32>,
    @location(11) surface: vec4<f32>,
    @location(12) specular: vec4<f32>,
    @location(13) uv: vec4<f32>,
    @location(14) tangent: vec4<f32>,
    @location(15) op: vec4<u32>,
) -> MeshOut {
    return moved_out(p, n, Element(r0, r1, r2, color, pick, flags, tie, emission, base, surface, specular, op), uv, tangent);
}

fn op_note_clamped(in: MeshOut) {
    if !OP_AT_REST && !(length(op_vertex_offset(op_geom(in, in.tangent))) <= OP_OFFSET_MAX * 1.0001) {
        atomicStore(&op_clamped, 1u);
    }
}
