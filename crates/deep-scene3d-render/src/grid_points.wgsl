
@group(0) @binding(0) var<storage, read> probe_at: array<vec4<f32>>;
@group(0) @binding(1) var<storage, read_write> probe_out: array<vec4<f32>>;

@compute @workgroup_size(64)
fn probe_points(@builtin(global_invocation_id) id: vec3<u32>) {
    let i = id.x;
    if i >= arrayLength(&probe_out) {
        return;
    }
    probe_out[i] = vec4<f32>(probe_grid_irradiance(probe_at[2u * i].xyz, probe_at[2u * i + 1u].xyz), 0.0);
}
