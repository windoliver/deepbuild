struct PFog {
    center: vec4<f32>,
    ax: vec4<f32>,
    ay: vec4<f32>,
    az: vec4<f32>,
    albedo: vec4<f32>,
    emission: vec4<f32>,
    noise: vec4<f32>,
};

struct FogHit {
    found: bool,
    t: f32,
    p: vec3<f32>,
    albedo: vec3<f32>,
    emission: vec3<f32>,
};

@group(0) @binding(15) var<storage, read> fogs: array<PFog>;

const INV_4PI: f32 = 0.0795774715;

fn fog_count() -> u32 {
    return u32(params.media.w);
}

fn fog_hash(p: vec3<i32>, seed: u32) -> f32 {
    var h = (bitcast<u32>(p.x) * 73856093u) ^ (bitcast<u32>(p.y) * 19349663u) ^ (bitcast<u32>(p.z) * 83492791u) ^ (seed * 2654435761u);
    h = (h ^ (h >> 16u)) * 0x45d9f3bu;
    h = (h ^ (h >> 16u)) * 0x45d9f3bu;
    h = h ^ (h >> 16u);
    return f32(h & 0xffffffu) / 16777216.0;
}

fn fog_noise(p: vec3<f32>, seed: u32) -> f32 {
    let i = vec3<i32>(floor(p));
    let f = p - floor(p);
    let w = f * f * (3.0 - 2.0 * f);
    let x0 = mix(mix(fog_hash(i, seed), fog_hash(i + vec3<i32>(1, 0, 0), seed), w.x), mix(fog_hash(i + vec3<i32>(0, 1, 0), seed), fog_hash(i + vec3<i32>(1, 1, 0), seed), w.x), w.y);
    let x1 = mix(mix(fog_hash(i + vec3<i32>(0, 0, 1), seed), fog_hash(i + vec3<i32>(1, 0, 1), seed), w.x), mix(fog_hash(i + vec3<i32>(0, 1, 1), seed), fog_hash(i + vec3<i32>(1, 1, 1), seed), w.x), w.y);
    return mix(x0, x1, w.z);
}

fn fog_fbm(p: vec3<f32>, seed: u32) -> f32 {
    return 0.5714 * fog_noise(p, seed) + 0.2857 * fog_noise(p * 2.03, seed + 1u) + 0.1429 * fog_noise(p * 4.01, seed + 2u);
}

fn fog_local(v: PFog, r: vec3<f32>) -> vec3<f32> {
    return vec3<f32>(dot(r, v.ax.xyz) / v.ax.w, dot(r, v.ay.xyz) / v.ay.w, dot(r, v.az.xyz) / v.az.w);
}

fn fog_span(v: PFog, o: vec3<f32>, d: vec3<f32>) -> vec2<f32> {
    let shape = v.center.w;
    if shape > 1.5 {
        return vec2<f32>(0.0, params.pick.y);
    }
    let lo = fog_local(v, o - v.center.xyz);
    let ld = fog_local(v, d);
    if shape > 0.5 {
        let a = dot(ld, ld);
        let b = dot(lo, ld);
        let disc = b * b - a * (dot(lo, lo) - 1.0);
        if disc < 0.0 || a <= 0.0 {
            return vec2<f32>(1.0, -1.0);
        }
        let s = sqrt(disc);
        return vec2<f32>((-b - s) / a, (-b + s) / a);
    }
    var t0 = -1e30;
    var t1 = 1e30;
    for (var k = 0; k < 3; k++) {
        if abs(ld[k]) < 1e-12 {
            if abs(lo[k]) > 1.0 {
                return vec2<f32>(1.0, -1.0);
            }
            continue;
        }
        let a = (-1.0 - lo[k]) / ld[k];
        let b = (1.0 - lo[k]) / ld[k];
        t0 = max(t0, min(a, b));
        t1 = min(t1, max(a, b));
    }
    return vec2<f32>(t0, t1);
}

fn fog_density(v: PFog, p: vec3<f32>) -> f32 {
    var sigma = v.albedo.w;
    let shape = v.center.w;
    if shape < 1.5 {
        let q = fog_local(v, p - v.center.xyz);
        let reach = select(max(abs(q.x), max(abs(q.y), abs(q.z))), length(q), shape > 0.5);
        if reach > 1.0 {
            return 0.0;
        }
        let edge = v.emission.w;
        if edge > 0.0 {
            sigma *= smoothstep(0.0, 1.0, clamp((1.0 - reach) / edge, 0.0, 1.0));
        }
    }
    if v.noise.y > 0.0 {
        let at = (p + params.media.xyz) / v.noise.x + vec3<f32>(v.noise.w / v.noise.x, 0.0, 0.0);
        sigma *= 1.0 - v.noise.y + v.noise.y * fog_fbm(at, u32(v.noise.z));
    }
    return sigma;
}

fn fog_bounds(o: vec3<f32>, d: vec3<f32>, tmax: f32, count: u32) -> vec3<f32> {
    var major = 0.0;
    var t0 = tmax;
    var t1 = 0.0;
    for (var i = 0u; i < count; i++) {
        let span = fog_span(fogs[i], o, d);
        let a = max(span.x, 0.0);
        let b = min(span.y, tmax);
        if b > a {
            major += fogs[i].albedo.w;
            t0 = min(t0, a);
            t1 = max(t1, b);
        }
    }
    return vec3<f32>(major, t0, t1);
}

fn fog_collide(o: vec3<f32>, d: vec3<f32>, tmax: f32, seed: u32, count: u32) -> FogHit {
    var out: FogHit;
    let span = fog_bounds(o, d, tmax, count);
    let major = span.x;
    if major <= 0.0 {
        return out;
    }
    var t = span.y;
    for (var k = 0u; k < 4096u; k++) {
        let u = walk_unit(seed, k);
        t -= log(max(1.0 - u.x, 1e-12)) / major;
        if t >= span.z {
            return out;
        }
        let p = o + d * t;
        var sigma = 0.0;
        var albedo = vec3<f32>(0.0);
        var emission = vec3<f32>(0.0);
        for (var i = 0u; i < count; i++) {
            let s = fog_density(fogs[i], p);
            sigma += s;
            albedo += fogs[i].albedo.rgb * s;
            emission += fogs[i].emission.rgb * s;
        }
        if u.y * major < sigma {
            out.found = true;
            out.t = t;
            out.p = p;
            out.albedo = albedo / sigma;
            out.emission = emission / sigma;
            return out;
        }
    }
    return out;
}

fn fog_transmittance(o: vec3<f32>, d: vec3<f32>, tmax: f32, seed: u32) -> f32 {
    let span = fog_bounds(o, d, tmax, fog_count());
    let major = span.x;
    if major <= 0.0 {
        return 1.0;
    }
    var tr = 1.0;
    var t = span.y;
    for (var k = 0u; k < 4096u; k++) {
        let u = walk_unit(seed, k);
        t -= log(max(1.0 - u.x, 1e-12)) / major;
        if t >= span.z || tr <= 0.0 {
            break;
        }
        var sigma = 0.0;
        for (var i = 0u; i < fog_count(); i++) {
            sigma += fog_density(fogs[i], o + d * t);
        }
        tr *= 1.0 - sigma / major;
    }
    return max(tr, 0.0);
}
