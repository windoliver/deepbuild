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

fn probe_bsdf() -> Bsdf {
    var b = mat_bsdf(probe_mat, vec4<f32>(0.0));
    b.planted = probe.count.w;
    b.hero = 3u;
    b.fh = 0.3;
    bsdf_weights(&b, probe.view.xyz);
    return b;
}

@compute @workgroup_size(64)
fn lobe_cs(@builtin(global_invocation_id) id: vec3<u32>) {
    let k = id.x + id.y * 65535u * 64u;
    if k >= probe.count.y {
        return;
    }
    let lobe = probe.count.x;
    let b = probe_bsdf();
    let wo = probe.view.xyz;
    let pseed = pixel_seed(params.seed.xy, probe.count.z, 0u, 0u);
    let a = group_pair(pseed, k, 0u);
    let c = group_pair(pseed, k, 1u);
    let d = group_pair(pseed, k, 2u);
    let s = lobe_sample(lobe, b, wo, c.y, vec4<f32>(a, c.x, d.x));
    probe_out[k * 2u] = bitcast<vec4<u32>>(vec4<f32>(s.wi, s.pdf));
    probe_out[k * 2u + 1u] = bitcast<vec4<u32>>(vec4<f32>(s.weight, select(0.0, 1.0, s.delta)));
}

@compute @workgroup_size(64)
fn bsdf_eval_cs(@builtin(global_invocation_id) id: vec3<u32>) {
    let k = id.x + id.y * 65535u * 64u;
    if k >= probe.count.y {
        return;
    }
    probe_out[k] = bitcast<vec4<u32>>(bsdf_eval(probe_bsdf(), probe.view.xyz, probe_dirs[k].xyz));
}

@compute @workgroup_size(8, 8)
fn beam_cs(@builtin(global_invocation_id) id: vec3<u32>) {
    if id.x >= params.size.x || id.y >= params.size.y {
        return;
    }
    path_slot = params.size.w + 1u;
    let pixel = id.y * params.size.x + id.x;
    let pseed = pixel_seed(params.seed.xy, params.seed.z, id.x, id.y);
    let ray = Ray(params.eye.xyz, params.forward.xyz);
    let hit = intersect(ray.o, ray.d, 1e30, 0u, 0u);
    if !hit.found {
        return;
    }
    let g = geometry(hit, ray);
    let n = select(-g.ng, g.ng, dot(g.ng, ray.d) < 0.0);
    let m = mats[insts[hit.inst].mat];
    let color = mat_bsdf(m, vec4<f32>(0.0)).sss_color;
    var back = vec3<f32>(0.0);
    var through = vec3<f32>(0.0);
    for (var k = batch.x; k < batch.x + batch.y; k++) {
        let walk = sss_walk(hit.inst, g.p, n, ray.d, m.sss_r.xyz, color, mix32(mix32(pseed, k), 0u), 0u, k);
        if dot(walk.n, n) > 0.0 {
            back += walk.weight;
        } else {
            through += walk.weight;
        }
    }
    accum[pixel] += vec4<f32>(back, 0.0);
    aux[pixel * 2u] += vec4<f32>(through, 0.0);
    aux[pixel * 2u + 1u].w += f32(batch.y);
}

@compute @workgroup_size(64)
fn lobe_eval_cs(@builtin(global_invocation_id) id: vec3<u32>) {
    let k = id.x + id.y * 65535u * 64u;
    if k >= probe.count.y {
        return;
    }
    let b = probe_bsdf();
    let e = lobe_eval(probe.count.x, b, probe.view.xyz, probe_dirs[k].xyz);
    probe_out[k] = bitcast<vec4<u32>>(e);
}
