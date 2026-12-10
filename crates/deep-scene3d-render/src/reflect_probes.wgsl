
struct ReflectProbe {
    center: vec4<f32>,
    half: vec4<f32>,
    info: vec4<f32>,
    times: vec4<f32>,
};

struct ReflectProbes {
    count: vec4<u32>,
    items: array<ReflectProbe, 8>,
};

@group(1) @binding(23) var probe_cubes: texture_cube_array<f32>;
@group(1) @binding(24) var<uniform> reflect_probes: ReflectProbes;

const PROBE_PARALLAX: bool = true;

fn probe_weight(i: u32, p: vec3<f32>, sets: u32) -> f32 {
    let it = reflect_probes.items[i];
    let only = bitcast<u32>(it.info.w);
    if only != 0u && (sets & only) == 0u {
        return 0.0;
    }
    let q = p - it.center.xyz;
    let h = it.half.xyz;
    let f = max(it.center.w, 1e-4);
    if it.half.w > 0.5 {
        return clamp((1.0 - length(q / h)) / f, 0.0, 1.0);
    }
    let e = (h - abs(q)) / (f * h);
    return clamp(min(e.x, min(e.y, e.z)), 0.0, 1.0);
}

fn probe_lookup(i: u32, p: vec3<f32>, r: vec3<f32>) -> vec3<f32> {
    let it = reflect_probes.items[i];
    if !PROBE_PARALLAX || it.info.x < 0.5 {
        return r;
    }
    let a = (it.center.xyz + it.half.xyz - p) / r;
    let b = (it.center.xyz - it.half.xyz - p) / r;
    let out = max(a, b);
    let t = min(out.x, min(out.y, out.z));
    return normalize(p + r * t - it.center.xyz);
}

fn probe_shares(p: vec3<f32>, sets: u32) -> array<f32, 8> {
    var out: array<f32, 8>;
    var left = 1.0;
    for (var i = 0u; i < reflect_probes.count.x; i++) {
        let w = probe_weight(i, p, sets) * left;
        out[i] = w;
        left -= w;
    }
    return out;
}

fn probe_radiance(p: vec3<f32>, r: vec3<f32>, rough: f32, rest: vec3<f32>, sets: u32) -> vec3<f32> {
    let n = reflect_probes.count.x;
    if n == 0u {
        return rest;
    }
    let w = probe_shares(p, sets);
    var left = 1.0;
    var sum = vec3<f32>(0.0);
    for (var i = 0u; i < n; i++) {
        if w[i] > 0.0 {
            let it = reflect_probes.items[i];
            let d = probe_lookup(i, p, r);
            let lod = rough * it.info.z;
            var c = textureSampleLevel(probe_cubes, env_sampler, d, i32(it.info.y + 0.5), lod).rgb;
            if it.times.y > 0.0 {
                let later = textureSampleLevel(probe_cubes, env_sampler, d, i32(it.times.x + 0.5), lod).rgb;
                c = mix(c, later, it.times.y);
            }
            sum += w[i] * c;
            left -= w[i];
        }
    }
    return sum + left * rest;
}
