
@group(0) @binding(0) var<storage, read> probe_at: array<vec4<f32>>;
@group(0) @binding(1) var<storage, read_write> probe_out: array<vec4<f32>>;
@group(0) @binding(2) var env_sampler: sampler;

@compute @workgroup_size(1)
fn points(@builtin(global_invocation_id) id: vec3<u32>) {
    let k = id.x;
    let p = probe_at[k * 3u].xyz;
    let n = normalize(probe_at[k * 3u + 1u].xyz);
    let v = normalize(probe_at[k * 3u + 2u].xyz - p);
    let r = reflect(-v, n);
    let w = probe_shares(p, bitcast<u32>(probe_at[k * 3u].w));
    for (var i = 0u; i < reflect_probes.count.x; i++) {
        probe_out[k * 8u + i] = vec4<f32>(probe_lookup(i, p, r), w[i]);
    }
}
