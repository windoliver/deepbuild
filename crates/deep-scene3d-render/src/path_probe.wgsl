struct Probe {
    count: vec4<u32>,
    view: vec4<f32>,
};

@group(1) @binding(0) var<uniform> probe: Probe;
@group(1) @binding(1) var<storage, read> probe_mat: Mat;
@group(1) @binding(2) var<storage, read_write> probe_out: array<vec4<u32>>;
@group(1) @binding(3) var<storage, read> probe_dirs: array<vec4<f32>>;

@compute @workgroup_size(64)
fn sampler_cs(@builtin(global_invocation_id) id: vec3<u32>) {
    let pixels = probe.count.x;
    let n = probe.count.y;
    let groups = probe.count.z;
    let k = id.x + id.y * 65535u * 64u;
    if k >= pixels * n * groups {
        return;
    }
    let pixel = k / (groups * n);
    let index = (k / groups) % n;
    let group = k % groups;
    let at = vec2<u32>(probe_dirs[pixel].xy);
    let pseed = pixel_seed(params.seed.xy, params.seed.z, at.x, at.y);
    let v = sobol_pair(pseed, index, group);
    probe_out[k] = vec4<u32>(v, pseed, 0u);
}

fn probe_frame() -> mat3x3<f32> {
    return stretched_frame(vec3<f32>(1.0, 0.0, 0.0), 1.0, vec3<f32>(0.0, 0.0, 1.0), probe_mat);
}

fn probe_bsdf(wo: vec3<f32>) -> Bsdf {
    var b = mat_bsdf(probe_mat, vec4<f32>(0.0));
    b.planted = probe.count.w;
    b.hero = 3u;
    b.fh = 0.3;
    bsdf_weights(&b, wo);
    return b;
}

@compute @workgroup_size(64)
fn lobe_cs(@builtin(global_invocation_id) id: vec3<u32>) {
    let k = id.x + id.y * 65535u * 64u;
    if k >= probe.count.y {
        return;
    }
    let lobe = probe.count.x;
    let frame = probe_frame();
    let wo = to_local(frame, probe.view.xyz);
    let b = probe_bsdf(wo);
    let pseed = pixel_seed(params.seed.xy, probe.count.z, k & 1023u, k >> 10u);
    let a = group_pair(pseed, 0u, 0u);
    let c = group_pair(pseed, 0u, 1u);
    let d = group_pair(pseed, 0u, 2u);
    let s = lobe_sample(lobe, b, wo, c.y, vec4<f32>(a, c.x, d.x));
    probe_out[k * 2u] = bitcast<vec4<u32>>(vec4<f32>(frame * s.wi, s.pdf));
    probe_out[k * 2u + 1u] = bitcast<vec4<u32>>(vec4<f32>(s.weight, select(0.0, 1.0, s.delta)));
}

@compute @workgroup_size(64)
fn lobe_eval_cs(@builtin(global_invocation_id) id: vec3<u32>) {
    let k = id.x + id.y * 65535u * 64u;
    if k >= probe.count.y {
        return;
    }
    let frame = probe_frame();
    let wo = to_local(frame, probe.view.xyz);
    let e = lobe_eval(probe.count.x, probe_bsdf(wo), wo, to_local(frame, probe_dirs[k].xyz));
    probe_out[k] = bitcast<vec4<u32>>(e);
}
