const WALK_STEPS: u32 = 1024u;

struct Walk {
    p: vec3<f32>,
    n: vec3<f32>,
    weight: vec3<f32>,
};

fn walk_unit(seed: u32, k: u32) -> vec2<f32> {
    let h = mix32(seed, k);
    return to_unit(vec2<u32>(lowbias32(h), lowbias32(h ^ 0x9e3779b9u)));
}

fn single_scatter(a: vec3<f32>) -> vec3<f32> {
    let c = clamp(a, vec3<f32>(0.0), vec3<f32>(0.999));
    let r = vec3<f32>(4.09712) + 4.20863 * c - sqrt(vec3<f32>(9.59217) + 41.6808 * c + 17.7126 * c * c);
    return clamp(vec3<f32>(1.0) - r * r, vec3<f32>(0.0), vec3<f32>(1.0));
}

fn sss_walk(inst: u32, p: vec3<f32>, n: vec3<f32>, d0: vec3<f32>, radius: vec3<f32>, color: vec3<f32>, seed: u32, depth: u32, sample: u32, arrived: Arrived) -> Walk {
    let open = Walk(p, n, color);
    let metres = radius * select(1.0, 100.0, planted_on(PLANT_RADIUS_CM));
    let sigma_t = vec3<f32>(1.0) / max(metres, vec3<f32>(1e-5));
    let albedo = single_scatter(color);
    let size = max(max(abs(p.x), abs(p.y)), max(abs(p.z), 1.0));
    let skin = 1e-5 * size / max(abs(dot(n, d0)), 1e-3);
    var pos = p;
    var dir = d0;
    var w = vec3<f32>(1.0);
    for (var k = 0u; k < WALK_STEPS; k++) {
        let ua = walk_unit(seed, k * 2u);
        let ub = walk_unit(seed, k * 2u + 1u);
        let pick = w / (w.x + w.y + w.z);
        let c = select(select(2u, 1u, ua.x < pick.x + pick.y), 0u, ua.x < pick.x);
        let t = -log(max(1.0 - ua.y, 1e-12)) / sigma_t[c];
        let ahead = select(0.0, skin, k == 0u);
        let origin = pos + dir * ahead;
        let h = intersect(origin, dir, select(t, 1e30, k == 0u), depth + 1u, sample, arrived);
        let reach = h.t + ahead;
        if k == 0u && (!h.found || h.inst != inst) {
            return open;
        }
        if !h.found || t < reach {
            let tr = exp(-sigma_t * t);
            let pdf = dot(sigma_t * tr, pick);
            w = w * albedo * sigma_t * tr / max(pdf, 1e-30);
            if all(w < vec3<f32>(1e-4)) {
                break;
            }
            pos = pos + dir * t;
            let z = 1.0 - 2.0 * ub.x;
            let r = sqrt(max(0.0, 1.0 - z * z));
            dir = vec3<f32>(r * cos(2.0 * PI * ub.y), r * sin(2.0 * PI * ub.y), z);
            continue;
        }
        let tr = exp(-sigma_t * reach);
        let pdf = dot(tr, pick);
        w = w * tr / max(pdf, 1e-30);
        var ray: Ray;
        ray.o = origin;
        ray.d = dir;
        let g = geometry(h, ray);
        return Walk(g.p, select(-g.ng, g.ng, dot(g.ng, dir) >= 0.0), w);
    }
    return Walk(p, n, vec3<f32>(0.0));
}

fn white_diffuse() -> Bsdf {
    var b: Bsdf;
    b.base = vec3<f32>(1.0);
    b.layer = 1.0;
    b.under_sheen = 1.0;
    b.w[L_DIFFUSE] = 1.0;
    return b;
}
