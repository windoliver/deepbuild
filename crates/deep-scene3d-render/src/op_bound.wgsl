fn bound_out(vi: u32, p: vec3<f32>, n: vec4<f32>, e: Element, uv: vec4<f32>, tangent: vec4<f32>) -> MeshOut {
    var out = mesh_out(p, n, e, uv, tangent);
    let b = vi * 6u;
    out.local = vec4<f32>(op_bound[b], op_bound[b + 1u], op_bound[b + 2u], out.local.w);
    out.object_n = vec4<f32>(op_bound[b + 3u], op_bound[b + 4u], op_bound[b + 5u], out.object_n.w);
    return out;
}

@vertex
fn mesh_vs(
    @builtin(vertex_index) vi: u32,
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
    return bound_out(vi, p, n, Element(r0, r1, r2, color, pick, flags, tie, emission, base, surface, specular, op), uv, tangent);
}
