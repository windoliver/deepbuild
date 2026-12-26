fn ray_seen(pos: vec4<f32>, slot: u32) -> f32 {
    return -1.0;
}

fn ray_tint(pos: vec4<f32>, slot: u32) -> vec3<f32> {
    return vec3<f32>(1.0);
}

fn ray_lit(lit: ptr<function, f32>, tint: ptr<function, vec3<f32>>, pos: vec4<f32>, ray: u32, receives: bool) {}

fn traced_along(in: MeshOut, r: vec3<f32>, rough: f32, rest: vec3<f32>, scale: f32) -> vec3<f32> {
    return probe_radiance(in.world, r, rough, rest, in.mask.w);
}

fn gathered(in: MeshOut) -> vec4<f32> {
    return vec4<f32>(0.0);
}

fn traced_tint(in: MeshOut, s: Surface) -> Surface {
    return s;
}
