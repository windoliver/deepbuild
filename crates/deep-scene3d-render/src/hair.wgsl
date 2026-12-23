const HAIR_OVER_BASE: bool = false;
const HAIR_STEPS: u32 = 64u;

fn hair_on(k: u32) -> bool {
    return k != 0u && !op_lobes_on && lobe(k, 7u).z == -1.0;
}

fn part_lobes(n: vec3<f32>, v: vec3<f32>, l: vec3<f32>, s: Surface, a2: f32, dfg_v: vec4<f32>) -> Lobes {
    if slabs_on(s.k) {
        return slab_lobes(n, v, l, s, a2);
    }
    if !hair_on(s.k) {
        return extra_lobes(n, v, l, s, a2, dfg_v);
    }
    var out = Lobes(vec3<f32>(0.0), vec3<f32>(0.0));
    if HAIR_OVER_BASE {
        out = extra_lobes(n, v, l, s, a2, dfg_v);
    }
    out.diffuse += hair_lobe(s.k, s.t, n, v, l);
    return out;
}

fn fiber_or_lobes(n: vec3<f32>, v: vec3<f32>, l: vec3<f32>, s: Surface, a2: f32, dfg_v: vec4<f32>) -> vec3<f32> {
    let b = part_lobes(n, v, l, s, a2, dfg_v);
    return b.diffuse + b.spec;
}

fn lobes_along(n: vec3<f32>, v: vec3<f32>, l: vec3<f32>, s: Surface, a2: f32, dfg_v: vec4<f32>) -> Lobes {
    if s.k != 0u {
        return part_lobes(n, v, l, s, a2, dfg_v);
    }
    let b = lobes(n, v, l, s, a2, dfg_v);
    let nl = max(dot(n, l), 0.0);
    return Lobes(b.diffuse * nl, b.spec * nl);
}

fn hair_entry(k: u32, i: u32) -> vec4<f32> {
    return lobe_table[k].v[i];
}

fn hair_log_i0(x: f32) -> f32 {
    if x > 12.0 {
        let y = 1.0 / (8.0 * x);
        return x - 0.5 * log(2.0 * PI * x) + log(1.0 + y + 4.5 * y * y + 37.5 * y * y * y);
    }
    var term = 1.0;
    var sum = 1.0;
    for (var i = 1; i < 32; i++) {
        term *= x * x / (4.0 * f32(i * i));
        sum += term;
    }
    return log(sum);
}

fn hair_mp(cos_i: f32, cos_o: f32, sin_i: f32, sin_o: f32, v: f32) -> f32 {
    let a = cos_i * cos_o / v;
    let b = sin_i * sin_o / v;
    return exp(hair_log_i0(a) - b - 1.0 / v - log(v) - log(1.0 - exp(-2.0 / v)));
}

fn hair_fresnel(cos_in: f32, eta0: f32) -> f32 {
    var c = clamp(cos_in, -1.0, 1.0);
    var eta = eta0;
    if c < 0.0 {
        eta = 1.0 / eta;
        c = -c;
    }
    let sin2_t = (1.0 - c * c) / (eta * eta);
    if sin2_t >= 1.0 {
        return 1.0;
    }
    let cos_t = sqrt(1.0 - sin2_t);
    let par = (eta * c - cos_t) / (eta * c + cos_t);
    let perp = (c - eta * cos_t) / (c + eta * cos_t);
    return (par * par + perp * perp) / 2.0;
}

fn hair_np(x: f32, s: f32) -> f32 {
    let d = x - 2.0 * PI * round(x / (2.0 * PI));
    let e = exp(-abs(d) / s);
    let cdf = 1.0 / (1.0 + exp(-PI / s));
    return e / (s * (1.0 + e) * (1.0 + e)) / (2.0 * cdf - 1.0);
}

struct HairAngles {
    sin_o: f32,
    cos_o: f32,
    sin_i: f32,
    cos_i: f32,
    phi: f32,
};

fn hair_angles(t: vec3<f32>, n: vec3<f32>, v: vec3<f32>, l: vec3<f32>) -> HairAngles {
    let z = normalize(n - t * dot(n, t));
    let y = cross(z, t);
    var a: HairAngles;
    a.sin_o = clamp(dot(v, t), -1.0, 1.0);
    a.cos_o = sqrt(max(0.0, 1.0 - a.sin_o * a.sin_o));
    a.sin_i = clamp(dot(l, t), -1.0, 1.0);
    a.cos_i = sqrt(max(0.0, 1.0 - a.sin_i * a.sin_i));
    a.phi = atan2(dot(l, z), dot(l, y)) - atan2(dot(v, z), dot(v, y));
    return a;
}

fn hair_shifted(sin_o: f32, cos_o: f32, s: f32, c: f32) -> vec2<f32> {
    return vec2<f32>(sin_o * c + cos_o * s, abs(cos_o * c - sin_o * s));
}

fn hair_azimuthal(k: u32, a: HairAngles, h: f32, s: f32) -> array<vec3<f32>, 3> {
    let e0 = hair_entry(k, 0u);
    let eta = e0.w;
    let sin_t = a.sin_o / eta;
    let cos_t = sqrt(max(1e-12, 1.0 - sin_t * sin_t));
    let etap = sqrt(max(0.0, eta * eta - a.sin_o * a.sin_o)) / max(a.cos_o, 1e-6);
    let gamma_o = asin(clamp(h, -1.0, 1.0));
    let sin_gt = clamp(h / etap, -1.0, 1.0);
    let gamma_t = asin(sin_gt);
    let f = hair_fresnel(a.cos_o * cos(gamma_o), eta);
    let tr = exp(-e0.rgb * (2.0 * sqrt(1.0 - sin_gt * sin_gt) / cos_t));
    let a1 = (1.0 - f) * (1.0 - f) * tr;
    return array<vec3<f32>, 3>(
        vec3<f32>(f * hair_np(a.phi + 2.0 * gamma_o, s)),
        a1 * hair_np(a.phi - (2.0 * gamma_t - 2.0 * gamma_o + PI), s),
        a1 * tr * f * hair_np(a.phi - (4.0 * gamma_t - 2.0 * gamma_o + 2.0 * PI), s),
    );
}

fn hair_lobe(k: u32, t: vec3<f32>, n: vec3<f32>, v: vec3<f32>, l: vec3<f32>) -> vec3<f32> {
    let a = hair_angles(t, n, v, l);
    let spread = lamp_spread(l, t);
    let width = hair_entry(k, 1u) + vec4<f32>(vec3<f32>(spread.x), 0.0);
    let turn = select(width.w, sqrt(width.w * width.w + 3.0 * spread.y / (PI * PI)), spread.y > 0.0);
    var np = array<vec3<f32>, 3>(vec3<f32>(0.0), vec3<f32>(0.0), vec3<f32>(0.0));
    let step = PI / f32(HAIR_STEPS);
    for (var j = 0u; j < HAIR_STEPS; j++) {
        let g = -0.5 * PI + (f32(j) + 0.5) * step;
        let w = 0.5 * cos(g) * step;
        let one = hair_azimuthal(k, a, sin(g), turn);
        np[0] += one[0] * w;
        np[1] += one[1] * w;
        np[2] += one[2] * w;
    }
    let sa = hair_entry(k, 2u);
    let ca = hair_entry(k, 3u);
    let r = hair_shifted(a.sin_o, a.cos_o, -sa.y, ca.y);
    let tt = hair_shifted(a.sin_o, a.cos_o, sa.x, ca.x);
    let trt = hair_shifted(a.sin_o, a.cos_o, sa.z, ca.z);
    return np[0] * hair_mp(a.cos_i, r.y, a.sin_i, r.x, width.x)
        + np[1] * hair_mp(a.cos_i, tt.y, a.sin_i, tt.x, width.y)
        + np[2] * hair_mp(a.cos_i, trt.y, a.sin_i, trt.x, width.z);
}

fn hair_albedo(k: u32, t: vec3<f32>, v: vec3<f32>) -> vec3<f32> {
    let e0 = hair_entry(k, 0u);
    let sin_o = clamp(dot(v, t), -1.0, 1.0);
    let cos_o = sqrt(max(0.0, 1.0 - sin_o * sin_o));
    let cos_t = sqrt(max(1e-12, 1.0 - sin_o * sin_o / (e0.w * e0.w)));
    let etap = sqrt(max(0.0, e0.w * e0.w - sin_o * sin_o)) / max(cos_o, 1e-6);
    var sum = vec3<f32>(0.0);
    let step = PI / f32(HAIR_STEPS);
    for (var j = 0u; j < HAIR_STEPS; j++) {
        let g = -0.5 * PI + (f32(j) + 0.5) * step;
        let sin_gt = clamp(sin(g) / etap, -1.0, 1.0);
        let f = hair_fresnel(cos_o * cos(g), e0.w);
        let tr = exp(-e0.rgb * (2.0 * sqrt(1.0 - sin_gt * sin_gt) / cos_t));
        let a1 = (1.0 - f) * (1.0 - f) * tr;
        sum += (vec3<f32>(f) + a1 + a1 * tr * f) * 0.5 * cos(g) * step;
    }
    return sum;
}
