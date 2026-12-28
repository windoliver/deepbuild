
fn fiber_log_i0(x: f32) -> f32 {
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

fn fiber_mp(cos_i: f32, cos_o: f32, sin_i: f32, sin_o: f32, v: f32) -> f32 {
    let a = cos_i * cos_o / v;
    let b = sin_i * sin_o / v;
    return exp(fiber_log_i0(a) - b - 1.0 / v - log(v) - log(1.0 - exp(-2.0 / v)));
}

fn fiber_fresnel(cos_in: f32, eta0: f32) -> f32 {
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

fn fiber_cdf(x: f32, s: f32) -> f32 {
    return 1.0 / (1.0 + exp(-x / s));
}

fn fiber_np(x: f32, s: f32) -> f32 {
    let d = x - 2.0 * PI * round(x / (2.0 * PI));
    let e = exp(-abs(d) / s);
    return e / (s * (1.0 + e) * (1.0 + e)) / (2.0 * fiber_cdf(PI, s) - 1.0);
}

fn fiber_np_sample(u: f32, s: f32) -> f32 {
    let lo = fiber_cdf(-PI, s);
    let k = fiber_cdf(PI, s) - lo;
    let x = -s * log(1.0 / (u * k + lo) - 1.0);
    return clamp(x, -PI, PI);
}

fn fiber_shifted(b: Bsdf, p: u32, sin_o: f32, cos_o: f32) -> vec2<f32> {
    let k = array<u32, 3>(1u, 0u, 2u)[p];
    let s = select(b.fsin[k], -b.fsin[k], p == 0u);
    let c = b.fcos[k];
    return vec2<f32>(sin_o * c + cos_o * s, abs(cos_o * c - sin_o * s));
}

struct FiberAp {
    a: array<vec3<f32>, 3>,
    phi: vec3<f32>,
};

fn fiber_ap(b: Bsdf, sin_o: f32, cos_o: f32, h: f32) -> FiberAp {
    let eta = b.feta;
    let sin_t = sin_o / eta;
    let cos_t = sqrt(max(1e-12, 1.0 - sin_t * sin_t));
    let etap = sqrt(max(0.0, eta * eta - sin_o * sin_o)) / max(cos_o, 1e-6);
    let gamma_o = asin(clamp(h, -1.0, 1.0));
    let sin_gt = clamp(h / etap, -1.0, 1.0);
    let gamma_t = asin(sin_gt);
    let f = fiber_fresnel(cos_o * cos(gamma_o), eta);
    let tr = exp(-b.sigma * (2.0 * sqrt(1.0 - sin_gt * sin_gt) / cos_t));
    let a1 = (1.0 - f) * (1.0 - f) * tr;
    var out: FiberAp;
    out.a = array<vec3<f32>, 3>(vec3<f32>(f), a1, a1 * tr * f);
    out.phi = vec3<f32>(-2.0 * gamma_o, 2.0 * gamma_t - 2.0 * gamma_o + PI, 4.0 * gamma_t - 2.0 * gamma_o + 2.0 * PI);
    return out;
}

fn fiber_angles(w: vec3<f32>) -> vec3<f32> {
    let s = clamp(w.x, -1.0, 1.0);
    return vec3<f32>(s, sqrt(max(0.0, 1.0 - s * s)), atan2(w.z, w.y));
}

fn fiber_choice(a: FiberAp) -> vec3<f32> {
    let l = vec3<f32>(luminance(a.a[0]), luminance(a.a[1]), luminance(a.a[2]));
    let total = l.x + l.y + l.z;
    return select(vec3<f32>(1.0, 0.0, 0.0), l / total, total > 0.0);
}

fn fiber_eval(b: Bsdf, wo: vec3<f32>, wi: vec3<f32>) -> vec4<f32> {
    let o = fiber_angles(wo);
    let i = fiber_angles(wi);
    let phi = i.z - o.z;
    let a = fiber_ap(b, o.x, o.y, b.fh);
    let c = fiber_choice(a);
    var f = vec3<f32>(0.0);
    var pdf = 0.0;
    for (var p = 0u; p < 3u; p++) {
        let sh = fiber_shifted(b, p, o.x, o.y);
        let mn = fiber_mp(i.y, sh.y, i.x, sh.x, b.fv[p]) * fiber_np(phi - a.phi[p], b.fs);
        f += a.a[p] * mn;
        pdf += c[p] * mn;
    }
    return vec4<f32>(f, pdf);
}

fn fiber_sample(b: Bsdf, wo: vec3<f32>, u_lobe: f32, u: vec4<f32>) -> Sampled {
    var out: Sampled;
    out.lobe = L_FIBER;
    let o = fiber_angles(wo);
    if (b.planted & PLANT_FIBER_UNIFORM) != 0u {
        let z = 1.0 - 2.0 * u.x;
        let r = sqrt(max(0.0, 1.0 - z * z));
        let ph = 2.0 * PI * u.y;
        out.wi = vec3<f32>(r * cos(ph), r * sin(ph), z);
        let e = fiber_eval(b, wo, out.wi);
        out.pdf = e.w;
        out.weight = e.xyz * 4.0 * PI;
        return out;
    }
    let a = fiber_ap(b, o.x, o.y, b.fh);
    let c = fiber_choice(a);
    var p = 2u;
    if u_lobe < c.x {
        p = 0u;
    } else if u_lobe < c.x + c.y {
        p = 1u;
    }
    let sh = fiber_shifted(b, p, o.x, o.y);
    let v = b.fv[p];
    let u0 = max(u.x, 1e-5);
    let cos_theta = 1.0 + v * log(u0 + (1.0 - u0) * exp(-2.0 / v));
    let sin_theta = sqrt(max(0.0, 1.0 - cos_theta * cos_theta));
    let sin_i = clamp(-cos_theta * sh.x + sin_theta * cos(2.0 * PI * u.y) * sh.y, -1.0, 1.0);
    let cos_i = sqrt(max(0.0, 1.0 - sin_i * sin_i));
    let phi_i = o.z + a.phi[p] + fiber_np_sample(u.z, b.fs);
    out.wi = vec3<f32>(sin_i, cos_i * cos(phi_i), cos_i * sin(phi_i));
    let e = fiber_eval(b, wo, out.wi);
    out.pdf = e.w;
    out.weight = select(vec3<f32>(0.0), e.xyz / e.w, e.w > 0.0);
    return out;
}
