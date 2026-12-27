enable wgpu_ray_query;

@group(0) @binding(0) var<storage, read_write> sink: f32;
@group(0) @binding(1) var built: acceleration_structure;

@compute @workgroup_size(1)
fn before() {
    sink = 0.0;
}

@compute @workgroup_size(1)
fn after() {
    var rq: ray_query;
    rayQueryInitialize(&rq, built, RayDesc(0u, 0u, 0.0, 1.0, vec3<f32>(0.0), vec3<f32>(0.0, 1.0, 0.0)));
    sink = select(0.0, 1.0, rayQueryProceed(&rq));
}
