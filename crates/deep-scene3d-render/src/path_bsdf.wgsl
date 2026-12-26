const PI: f32 = 3.14159265358979;
const INV_PI: f32 = 0.31830988618;
const DELTA_ALPHA: f32 = 1e-3;

const L_DIFFUSE: u32 = 0u;
const L_SPEC: u32 = 1u;
const L_METAL: u32 = 2u;
const L_COAT: u32 = 3u;
const L_SHEEN: u32 = 4u;
const L_GLASS: u32 = 5u;
const L_SSS: u32 = 6u;
const L_FIBER: u32 = 7u;
const LOBES: u32 = 8u;

const T_DFG: u32 = 0u;
const T_DFG_AVG: u32 = 2048u;
const T_SHEEN: u32 = 2112u;
const T_SHEEN_AVG: u32 = 3136u;
const T_ALBEDO: u32 = 3168u;
const T_ALBEDO_AVG: u32 = 7264u;
const T_MS: u32 = 7328u;
const T_GLASS: u32 = 15520u;
const GLASS_TRIES: u32 = 32u;

fn table_dfg(mu: f32, rough: f32) -> vec2<f32> {
    let x = clamp(mu, 0.0, 1.0) * 31.0;
    let y = clamp(rough, 0.0, 1.0) * 31.0;
    let x0 = min(u32(x), 30u);
    let y0 = min(u32(y), 30u);
    let fx = x - f32(x0);
    let fy = y - f32(y0);
    let i00 = T_DFG + (y0 * 32u + x0) * 2u;
    let i10 = i00 + 2u;
    let i01 = i00 + 64u;
    let i11 = i01 + 2u;
    let a = mix(vec2<f32>(tables[i00], tables[i00 + 1u]), vec2<f32>(tables[i10], tables[i10 + 1u]), fx);
    let b = mix(vec2<f32>(tables[i01], tables[i01 + 1u]), vec2<f32>(tables[i11], tables[i11 + 1u]), fx);
    return mix(a, b, fy);
}

fn table_dfg_avg(rough: f32) -> vec2<f32> {
    let y = clamp(rough, 0.0, 1.0) * 31.0;
    let y0 = min(u32(y), 30u);
    let fy = y - f32(y0);
    let i0 = T_DFG_AVG + y0 * 2u;
    return mix(vec2<f32>(tables[i0], tables[i0 + 1u]), vec2<f32>(tables[i0 + 2u], tables[i0 + 3u]), fy);
}

fn table_sheen(mu: f32, rough: f32) -> f32 {
    let x = clamp(mu, 0.0, 1.0) * 31.0;
    let y = clamp(rough, 0.0, 1.0) * 31.0;
    let x0 = min(u32(x), 30u);
    let y0 = min(u32(y), 30u);
    let fx = x - f32(x0);
    let fy = y - f32(y0);
    let i = T_SHEEN + y0 * 32u + x0;
    return mix(mix(tables[i], tables[i + 1u], fx), mix(tables[i + 32u], tables[i + 33u], fx), fy);
}

fn catmull(p: vec4<f32>, t: f32) -> f32 {
    return p.y + 0.5 * t * (p.z - p.x + t * (2.0 * p.x - 5.0 * p.y + 4.0 * p.z - p.w + t * (3.0 * (p.y - p.z) + p.w - p.x)));
}

fn grid_entry(at: u32, n: i32, i: i32, j: i32) -> f32 {
    let row = at + u32(j * n);
    if i < 0 {
        return 2.0 * tables[row] - tables[row + 1u];
    }
    if i >= n {
        return 2.0 * tables[row + u32(n - 1)] - tables[row + u32(n - 2)];
    }
    return tables[row + u32(i)];
}

fn grid_tap(at: u32, n: i32, i: i32, j: i32) -> f32 {
    if j < 0 {
        return 2.0 * grid_entry(at, n, i, 0) - grid_entry(at, n, i, 1);
    }
    if j >= n {
        return 2.0 * grid_entry(at, n, i, n - 1) - grid_entry(at, n, i, n - 2);
    }
    return grid_entry(at, n, i, j);
}

fn grid_bicubic(at: u32, n: i32, across: f32, rough: f32, even: bool) -> f32 {
    let x = clamp(across, 0.0, 1.0) * f32(n - 1);
    let y = clamp(rough, 0.0, 1.0) * f32(n - 1);
    let x0 = min(i32(x), n - 2);
    let y0 = min(i32(y), n - 2);
    let fx = x - f32(x0);
    let before = select(x0 - 1, abs(x0 - 1), even);
    let after = select(x0 + 2, n - 1 - abs(n - 3 - x0), even);
    var rows = vec4<f32>(0.0);
    for (var k = 0; k < 4; k++) {
        let j = y0 - 1 + k;
        rows[k] = catmull(vec4<f32>(grid_tap(at, n, before, j), grid_tap(at, n, x0, j), grid_tap(at, n, x0 + 1, j), grid_tap(at, n, after, j)), fx);
    }
    return catmull(rows, y - f32(y0));
}

fn table_albedo(mu: f32, rough: f32) -> f32 {
    return clamp(grid_bicubic(T_ALBEDO, 64, mu, rough, false), 0.0, 1.0);
}

fn table_glass(mu: f32, rough: f32, eta: f32) -> f32 {
    let exiting = eta < 1.0;
    let z = (clamp(select(eta, 1.0 / eta, exiting), 1.0, 3.0) - 1.0) * 8.0;
    let k = min(u32(z), 15u);
    let at = T_GLASS + (select(0u, 17u, exiting) + k) * 4096u;
    let across = acos(clamp(1.0 - 2.0 * mu, -1.0, 1.0)) * INV_PI;
    let e = mix(grid_bicubic(at, 64, across, rough, true), grid_bicubic(at + 4096u, 64, across, rough, true), z - f32(k));
    return clamp(e, 0.05, 1.0);
}

fn albedo_average_tap(j: i32) -> f32 {
    if j < 0 {
        return 2.0 * tables[T_ALBEDO_AVG] - tables[T_ALBEDO_AVG + 1u];
    }
    if j > 63 {
        return 2.0 * tables[T_ALBEDO_AVG + 63u] - tables[T_ALBEDO_AVG + 62u];
    }
    return tables[T_ALBEDO_AVG + u32(j)];
}

fn table_albedo_avg(rough: f32) -> f32 {
    let y = clamp(rough, 0.0, 1.0) * 63.0;
    let y0 = min(i32(y), 62);
    let taps = vec4<f32>(albedo_average_tap(y0 - 1), albedo_average_tap(y0), albedo_average_tap(y0 + 1), albedo_average_tap(y0 + 2));
    return clamp(catmull(taps, y - f32(y0)), 0.0, 1.0);
}

fn ms_row(rough: f32, k: u32) -> f32 {
    let y = clamp(rough, 0.0, 1.0) * 63.0;
    let y0 = min(u32(y), 62u);
    let i = T_MS + y0 * 128u + k;
    return mix(tables[i], tables[i + 128u], y - f32(y0));
}

fn ms_pdf(rough: f32, iz: f32) -> f32 {
    let total = ms_row(rough, 127u);
    let x = clamp(iz, 0.0, 1.0) * 63.0;
    let k = min(u32(x), 62u);
    let g = mix(ms_row(rough, k), ms_row(rough, k + 1u), x - f32(k));
    return g / (total * 2.0 * PI);
}

fn ms_sample(rough: f32, u: vec2<f32>) -> vec3<f32> {
    let wanted = u.y * ms_row(rough, 127u);
    var lo = 0u;
    var hi = 62u;
    loop {
        if lo >= hi {
            break;
        }
        let mid = (lo + hi) / 2u;
        if ms_row(rough, 65u + mid) <= wanted {
            lo = mid + 1u;
        } else {
            hi = mid;
        }
    }
    let g0 = ms_row(rough, lo);
    let g1 = ms_row(rough, lo + 1u);
    let rest = max(wanted - ms_row(rough, 64u + lo), 0.0) * 63.0;
    let t = clamp(2.0 * rest / max(g0 + sqrt(max(g0 * g0 + 2.0 * (g1 - g0) * rest, 0.0)), 1e-30), 0.0, 1.0);
    let z = clamp((f32(lo) + t) / 63.0, 1e-6, 1.0);
    let s = sqrt(max(1.0 - z * z, 0.0));
    let phi = 2.0 * PI * u.x;
    return vec3<f32>(s * cos(phi), s * sin(phi), z);
}

fn alpha_of(rough: f32) -> f32 {
    return max(rough * rough, 1e-4);
}

const REGULAR_ROUGHNESS: f32 = 0.3;

fn regularize(b: ptr<function, Bsdf>) {
    (*b).rough = max((*b).rough, REGULAR_ROUGHNESS);
    (*b).a = alpha_of((*b).rough);
    (*b).crough = max((*b).crough, REGULAR_ROUGHNESS);
    (*b).ca = alpha_of((*b).crough);
    (*b).grough = max((*b).grough, REGULAR_ROUGHNESS);
    (*b).ga = alpha_of((*b).grough);
    if USES_ANISOTROPY {
        brush(b);
    }
    if USES_STACKS {
        for (var i = 0u; i < (*b).stack; i++) {
            stack[i].rough = max(stack[i].rough, select(0.0, REGULAR_ROUGHNESS, slab_mirrors(stack[i])));
        }
    }
}

fn luminance(c: vec3<f32>) -> f32 {
    return dot(c, vec3<f32>(0.2126, 0.7152, 0.0722));
}

fn ggx_d(h: vec3<f32>, a: f32) -> f32 {
    if h.z <= 0.0 {
        return 0.0;
    }
    let a2 = a * a;
    let d = dot(h.xy, h.xy) + a2 * h.z * h.z;
    return a2 / (PI * d * d);
}

fn ggx_lambda(wz: f32, a: f32) -> f32 {
    let c2 = wz * wz;
    let t2 = max(1.0 - c2, 0.0) / max(c2, 1e-12);
    return 0.5 * (sqrt(1.0 + a * a * t2) - 1.0);
}

fn ggx_g1(wz: f32, a: f32) -> f32 {
    return 1.0 / (1.0 + ggx_lambda(wz, a));
}

fn ggx_g2(oz: f32, iz: f32, a: f32) -> f32 {
    return 1.0 / (1.0 + ggx_lambda(oz, a) + ggx_lambda(iz, a));
}

fn vndf_sample(wo: vec3<f32>, a: f32, u: vec2<f32>) -> vec3<f32> {
    let v = normalize(vec3<f32>(a * wo.x, a * wo.y, wo.z));
    let phi = 2.0 * PI * u.x;
    let z = (1.0 - u.y) * (1.0 + v.z) - v.z;
    let s = sqrt(clamp(1.0 - z * z, 0.0, 1.0));
    let c = vec3<f32>(s * cos(phi), s * sin(phi), z);
    let h = c + v;
    return normalize(vec3<f32>(a * h.x, a * h.y, max(h.z, 1e-7)));
}

fn vndf_pdf(wo: vec3<f32>, h: vec3<f32>, a: f32) -> f32 {
    let oh = dot(wo, h);
    if oh <= 0.0 || wo.z <= 0.0 {
        return 0.0;
    }
    return ggx_g1(wo.z, a) * oh * ggx_d(h, a) / wo.z;
}

fn schlick(f0: vec3<f32>, f90: f32, c: f32) -> vec3<f32> {
    let m = clamp(1.0 - c, 0.0, 1.0);
    let m2 = m * m;
    return f0 + (vec3<f32>(f90) - f0) * (m2 * m2 * m);
}

fn fresnel_dielectric(cos_i: f32, eta: f32) -> f32 {
    let c = abs(cos_i);
    let g2 = eta * eta - 1.0 + c * c;
    if g2 <= 0.0 {
        return 1.0;
    }
    let g = sqrt(g2);
    let a = (g - c) / (g + c);
    let b = (c * (g + c) - 1.0) / (c * (g - c) + 1.0);
    return 0.5 * a * a * (1.0 + b * b);
}

fn cosine_sample(u: vec2<f32>) -> vec3<f32> {
    let r = sqrt(u.x);
    let phi = 2.0 * PI * u.y;
    return vec3<f32>(r * cos(phi), r * sin(phi), sqrt(max(1.0 - u.x, 0.0)));
}

fn sheen_d(hz: f32, a: f32) -> f32 {
    let inv = 1.0 / a;
    let s2 = max(1.0 - hz * hz, 0.0);
    return (2.0 + inv) * pow(s2, 0.5 * inv) / (2.0 * PI);
}

fn smooth_sheen_v(oz: f32, iz: f32) -> f32 {
    return 1.0 / (4.0 * (iz + oz - iz * oz));
}

struct Bsdf {
    base: vec3<f32>,
    metallic: f32,
    rough: f32,
    drough: f32,
    a: f32,
    f0: vec3<f32>,
    f90: f32,
    coat: f32,
    crough: f32,
    ca: f32,
    sheen: vec3<f32>,
    srough: f32,
    trans: f32,
    eta: f32,
    grough: f32,
    ga: f32,
    kept: f32,
    film: f32,
    film_ior: f32,
    film_nm: f32,
    sss: f32,
    sss_color: vec3<f32>,
    tint: vec3<f32>,
    stretch: f32,
    wide: f32,
    even: f32,
    coat_n: vec3<f32>,
    coat_lost: f32,
    sheet: bool,
    layer: f32,
    ce: f32,
    es_o: vec3<f32>,
    w: array<f32, 8>,
    fiber: bool,
    sigma: vec3<f32>,
    feta: f32,
    fv: vec3<f32>,
    fs: f32,
    fsin: vec3<f32>,
    fcos: vec3<f32>,
    fh: f32,
    phase: bool,
    g: f32,
    planted: u32,
    hero: u32,
    stack: u32,
};

fn fresnel_pick(b: Bsdf, r: vec3<f32>) -> f32 {
    if b.hero < 3u {
        return clamp(r[b.hero], 0.0, 1.0);
    }
    return clamp((r.x + r.y + r.z) / 3.0, 0.0, 1.0);
}

struct Sampled {
    wi: vec3<f32>,
    weight: vec3<f32>,
    pdf: f32,
    delta: bool,
    lobe: u32,
};

fn spec_e(b: Bsdf, w: vec3<f32>) -> vec3<f32> {
    let ab = table_dfg(w.z, layer_rough(b, w));
    return b.f0 * ab.x + b.f90 * ab.y;
}

fn spec_e_avg(b: Bsdf) -> vec3<f32> {
    let ab = table_dfg_avg(select(b.rough, sqrt(b.even), brushed(b)));
    return b.f0 * ab.x + b.f90 * ab.y;
}

fn coat_e(b: Bsdf, mu: f32) -> f32 {
    let ab = table_dfg(mu, b.crough);
    return b.coat * (0.04 * ab.x + ab.y);
}

fn film_reflectance(b: Bsdf, cos_i: f32, eta: f32) -> vec3<f32> {
    let f = fresnel_dielectric(cos_i, eta);
    if b.film <= 0.0 || f >= 1.0 {
        return vec3<f32>(f);
    }
    let f0 = (eta - 1.0) / (eta + 1.0);
    let r = clamp(iridescence(b.film_ior, clamp(abs(cos_i), 0.0, 1.0), b.film_nm, vec3<f32>(f0 * f0)), vec3<f32>(0.0), vec3<f32>(1.0));
    if (b.planted & PLANT_FILM_ADDED) != 0u {
        return vec3<f32>(f) + r * b.film;
    }
    return mix(vec3<f32>(f), r, b.film);
}

fn film_transmittance(b: Bsdf, r: vec3<f32>, cos_i: f32, eta: f32) -> vec3<f32> {
    var t = vec3<f32>(1.0) - r;
    if (b.planted & PLANT_FILM_ADDED) != 0u {
        t = vec3<f32>(1.0 - fresnel_dielectric(cos_i, eta));
    }
    if USES_GLASS_COLOR {
        t = t * b.tint;
    }
    return t;
}

fn metal_ms(b: Bsdf, oz: f32, iz: f32) -> vec3<f32> {
    if (b.planted & PLANT_NO_MS) != 0u {
        return vec3<f32>(0.0);
    }
    let e1o = table_albedo(oz, b.rough);
    let e1i = table_albedo(iz, b.rough);
    let e1avg = table_albedo_avg(b.rough);
    let favg = b.base + (vec3<f32>(1.0) - b.base) / 21.0;
    let fms = favg * favg * e1avg / (vec3<f32>(1.0) - favg * (1.0 - e1avg));
    return fms * (1.0 - e1o) * (1.0 - e1i) / (PI * max(1.0 - e1avg, 1e-6));
}

fn lobe_eval(k: u32, b: Bsdf, wo: vec3<f32>, wi: vec3<f32>) -> vec4<f32> {
    let oz = wo.z;
    let iz = wi.z;
    if k == L_DIFFUSE {
        if iz <= 0.0 || oz <= 0.0 {
            return vec4<f32>(0.0);
        }
        let ei = spec_e(b, wi);
        let avg = spec_e_avg(b);
        var d = b.base * INV_PI;
        if b.drough > 0.0 {
            d = eon(b.base, b.drough, oz, iz, dot(wo, wi));
        }
        let f = d * (vec3<f32>(1.0) - b.es_o) * (vec3<f32>(1.0) - ei) / max(vec3<f32>(1.0) - avg, vec3<f32>(1e-6));
        return vec4<f32>(f * iz, iz * INV_PI);
    }
    if k == L_SSS {
        if iz >= 0.0 || oz <= 0.0 {
            return vec4<f32>(0.0);
        }
        return vec4<f32>((vec3<f32>(1.0) - b.es_o) * INV_PI * -iz, -iz * INV_PI);
    }
    if k == L_SHEEN {
        if iz <= 0.0 || oz <= 0.0 {
            return vec4<f32>(0.0);
        }
        let h = normalize(wo + wi);
        let a = max(b.srough, 0.07);
        let f = b.sheen * sheen_d(h.z, a) * smooth_sheen_v(oz, iz);
        return vec4<f32>(f * iz, iz * INV_PI);
    }
    if k == L_GLASS {
        return glass_eval(b, wo, wi);
    }
    if k == L_FIBER {
        return fiber_eval(b, wo, wi);
    }
    if stretches(k, b) {
        return brush_eval(k, b, wo, wi);
    }
    var a = b.a;
    if k == L_COAT {
        a = b.ca;
    }
    if a <= DELTA_ALPHA || iz <= 0.0 || oz <= 0.0 {
        return vec4<f32>(0.0);
    }
    let h = normalize(wo + wi);
    let oh = max(dot(wo, h), 0.0);
    let dg = ggx_d(h, a) * ggx_g2(oz, iz, a) / (4.0 * oz * iz);
    var pdf = vndf_pdf(wo, h, a) / (4.0 * max(oh, 1e-7));
    if (k == L_SPEC || k == L_METAL) && (b.planted & PLANT_SPEC_JACOBIAN) != 0u {
        pdf = vndf_pdf(wo, h, a);
    }
    if k == L_METAL {
        let f = schlick(b.base, 1.0, oh) * dg + metal_ms(b, oz, iz);
        let kept = pdf * ggx_g2(oz, iz, a) / ggx_g1(oz, a);
        if (b.planted & PLANT_NO_MS) != 0u {
            return vec4<f32>(f * iz, kept);
        }
        return vec4<f32>(f * iz, kept + (1.0 - table_albedo(oz, b.rough)) * ms_pdf(b.rough, iz));
    }
    if k == L_COAT {
        return vec4<f32>(vec3<f32>(b.coat * schlick(vec3<f32>(0.04), 1.0, oh).x * dg * iz), pdf);
    }
    return vec4<f32>(schlick(b.f0, b.f90, oh) * dg * iz, pdf);
}

fn reflect_local(wo: vec3<f32>, h: vec3<f32>) -> vec3<f32> {
    return 2.0 * dot(wo, h) * h - wo;
}

fn refract_local(wo: vec3<f32>, h: vec3<f32>, eta: f32) -> vec4<f32> {
    let c = dot(wo, h);
    let k = 1.0 - (1.0 - c * c) / (eta * eta);
    if k <= 0.0 {
        return vec4<f32>(0.0);
    }
    let t = -wo / eta + (c / eta - sqrt(k)) * h;
    return vec4<f32>(normalize(t), 1.0);
}

fn glass_eval(b: Bsdf, wo: vec3<f32>, wi: vec3<f32>) -> vec4<f32> {
    if stretches_glass(b) {
        return brushed_glass_eval(b, wo, wi);
    }
    if USES_SHEET && b.sheet {
        return sheet_eval(b, wo, wi);
    }
    let a = b.ga;
    if a <= DELTA_ALPHA || wo.z <= 0.0 || wi.z == 0.0 {
        return vec4<f32>(0.0);
    }
    let eta = b.eta;
    if wi.z > 0.0 {
        let h = normalize(wo + wi);
        let oh = dot(wo, h);
        if oh <= 0.0 {
            return vec4<f32>(0.0);
        }
        let r = film_reflectance(b, oh, eta);
        let pr = fresnel_pick(b, r);
        let g2 = ggx_g2(wo.z, wi.z, a);
        let dg = ggx_d(h, a) * g2 / (4.0 * wo.z * wi.z);
        let pdf = pr * vndf_pdf(wo, h, a) / (4.0 * oh) * g2 / ggx_g1(wo.z, a);
        return vec4<f32>(r * dg * wi.z, pdf) / table_glass(wo.z, b.grough, eta);
    }
    var h = -(wo + eta * wi);
    let hl = length(h);
    if hl <= 1e-7 {
        return vec4<f32>(0.0);
    }
    h = h / hl;
    if h.z < 0.0 {
        h = -h;
    }
    let oh = dot(wo, h);
    let ih = dot(wi, h);
    if oh <= 0.0 || ih >= 0.0 {
        return vec4<f32>(0.0);
    }
    let r = film_reflectance(b, oh, eta);
    let t = film_transmittance(b, r, oh, eta);
    let pr = fresnel_pick(b, r);
    let denom = oh + eta * ih;
    let jac = eta * eta * abs(ih) / (denom * denom);
    let g2 = ggx_g2(wo.z, -wi.z, a);
    let dg = ggx_d(h, a) * g2 * abs(oh) / (wo.z * abs(wi.z));
    let f = t * dg * jac / (eta * eta);
    let pdf = (1.0 - pr) * vndf_pdf(wo, h, a) * jac * g2 / ggx_g1(wo.z, a);
    return vec4<f32>(f * abs(wi.z), pdf) / table_glass(wo.z, b.grough, eta);
}

fn unit_of(h: u32) -> f32 {
    return f32(h >> 8u) * (1.0 / 16777216.0);
}

fn rough_glass_sample(b: Bsdf, wo: vec3<f32>, first: vec3<f32>) -> Sampled {
    var out: Sampled;
    out.lobe = L_GLASS;
    let a = b.ga;
    let seed = mix32(mix32(bitcast<u32>(first.x), bitcast<u32>(first.y)), bitcast<u32>(first.z));
    var u = first;
    for (var tries = 0u; tries < GLASS_TRIES; tries++) {
        if tries > 0u {
            let n = seed + 3u * tries;
            u = vec3<f32>(unit_of(lowbias32(n)), unit_of(lowbias32(n + 1u)), unit_of(lowbias32(n + 2u)));
        }
        let h = vndf_sample(wo, a, u.xy);
        let oh = dot(wo, h);
        if oh <= 0.0 {
            continue;
        }
        let pr = fresnel_pick(b, film_reflectance(b, oh, b.eta));
        let reflects = u.z < pr;
        var wi = reflect_local(wo, h);
        var keep = u.z / max(pr, 1e-7);
        if !reflects {
            wi = refract_local(wo, h, b.eta).xyz;
            keep = (u.z - pr) / max(1.0 - pr, 1e-7);
        }
        if wi.z == 0.0 || (wi.z > 0.0) != reflects || keep >= ggx_g2(wo.z, abs(wi.z), a) / ggx_g1(wo.z, a) {
            continue;
        }
        let ev = glass_eval(b, wo, wi);
        if ev.w > 0.0 {
            out.wi = wi;
            out.pdf = ev.w;
            out.weight = ev.xyz / ev.w;
        }
        return out;
    }
    return out;
}

struct GlassSplit {
    reflected: vec3<f32>,
    refracted: vec3<f32>,
    wi: vec3<f32>,
};

fn glass_split(b: Bsdf, wo: vec3<f32>) -> GlassSplit {
    var out: GlassSplit;
    let scale = lobe_scale(L_GLASS, b) / b.w[L_GLASS];
    if USES_SHEET && b.sheet {
        out = sheet_split(b, wo);
        out.reflected *= scale;
        out.refracted *= scale;
        return out;
    }
    let r = film_reflectance(b, wo.z, b.eta);
    let t = refract_local(wo, vec3<f32>(0.0, 0.0, 1.0), b.eta);
    out.reflected = r * scale;
    out.wi = t.xyz;
    out.refracted = film_transmittance(b, r, wo.z, b.eta) * (t.w * scale / (b.eta * b.eta));
    return out;
}

fn glass_sample(b: Bsdf, wo: vec3<f32>, u: vec3<f32>) -> Sampled {
    if stretches_glass(b) {
        return brushed_glass_sample(b, wo, u);
    }
    if USES_SHEET && b.sheet {
        return sheet_sample(b, wo, u);
    }
    if b.ga > DELTA_ALPHA {
        return rough_glass_sample(b, wo, u);
    }
    var out: Sampled;
    out.lobe = L_GLASS;
    out.pdf = 1.0;
    out.delta = true;
    let eta = b.eta;
    let r = film_reflectance(b, wo.z, eta);
    let pr = fresnel_pick(b, r);
    if u.z < pr {
        out.wi = vec3<f32>(-wo.x, -wo.y, wo.z);
        out.weight = r / max(pr, 1e-6);
        return out;
    }
    out.wi = refract_local(wo, vec3<f32>(0.0, 0.0, 1.0), eta).xyz;
    out.weight = film_transmittance(b, r, wo.z, eta) / (eta * eta * max(1.0 - pr, 1e-6));
    return out;
}

fn lobe_sample(k: u32, b: Bsdf, wo: vec3<f32>, u_lobe: f32, u4: vec4<f32>) -> Sampled {
    var out: Sampled;
    out.lobe = k;
    let u = u4.xyz;
    if k == L_GLASS {
        return glass_sample(b, wo, u);
    }
    if k == L_FIBER {
        return fiber_sample(b, wo, u_lobe, u4);
    }
    if k == L_DIFFUSE || k == L_SHEEN {
        let wi = cosine_sample(u.xy);
        let e = lobe_eval(k, b, wo, wi);
        out.wi = wi;
        out.pdf = e.w;
        out.weight = select(vec3<f32>(0.0), e.xyz / e.w, e.w > 0.0);
        return out;
    }
    if k == L_SSS {
        let c = cosine_sample(u.xy);
        let wi = vec3<f32>(c.xy, -c.z);
        let e = lobe_eval(k, b, wo, wi);
        out.wi = wi;
        out.pdf = e.w;
        out.weight = select(vec3<f32>(0.0), e.xyz / e.w, e.w > 0.0);
        return out;
    }
    if stretches(k, b) {
        return brush_sample(k, b, wo, u.xy);
    }
    var a = b.a;
    if k == L_COAT {
        a = b.ca;
    }
    if k == L_METAL && a > DELTA_ALPHA {
        let h = vndf_sample(wo, a, u.xy);
        var wi = reflect_local(wo, h);
        var keep = 0.0;
        if wi.z > 0.0 && dot(wo, h) > 0.0 {
            keep = ggx_g2(wo.z, wi.z, a) / ggx_g1(wo.z, a);
        }
        if u.z >= keep {
            if (b.planted & PLANT_NO_MS) != 0u {
                return out;
            }
            wi = ms_sample(b.rough, vec2<f32>(u4.w, min((u.z - keep) / max(1.0 - keep, 1e-7), 0.99999994)));
        }
        let ev = lobe_eval(k, b, wo, wi);
        out.wi = wi;
        out.pdf = ev.w;
        out.weight = select(vec3<f32>(0.0), ev.xyz / ev.w, ev.w > 0.0);
        return out;
    }
    if a <= DELTA_ALPHA {
        let wi = vec3<f32>(-wo.x, -wo.y, wo.z);
        out.wi = wi;
        out.pdf = 1.0;
        out.delta = true;
        if k == L_METAL {
            out.weight = schlick(b.base, 1.0, wo.z);
        } else if k == L_COAT {
            out.weight = vec3<f32>(b.coat * schlick(vec3<f32>(0.04), 1.0, wo.z).x);
        } else {
            out.weight = schlick(b.f0, b.f90, wo.z);
        }
        return out;
    }
    let h = vndf_sample(wo, a, u.xy);
    let wi = reflect_local(wo, h);
    if wi.z <= 0.0 {
        return out;
    }
    let ev = lobe_eval(k, b, wo, wi);
    out.wi = wi;
    out.pdf = ev.w;
    out.weight = select(vec3<f32>(0.0), ev.xyz / ev.w, ev.w > 0.0);
    return out;
}

fn facing(k: u32, b: Bsdf, w: vec3<f32>) -> vec3<f32> {
    if USES_COAT_NORMAL && k == L_COAT {
        return to_local(basis(b.coat_n), w);
    }
    return w;
}

fn coat_lost(b: Bsdf, wo: vec3<f32>, u: vec2<f32>) -> f32 {
    let s = lobe_sample(L_COAT, b, facing(L_COAT, b, wo), 0.0, vec4<f32>(u, 0.0, 0.0));
    return select(0.0, s.weight.x, (basis(b.coat_n) * s.wi).z <= 0.0);
}

fn lobe_is_delta(k: u32, b: Bsdf) -> bool {
    if USES_STACKS && b.stack > 0u {
        return slab_is_delta(stack[k]);
    }
    if k == L_METAL || k == L_SPEC {
        return b.a <= DELTA_ALPHA && !stretches(k, b);
    }
    if k == L_COAT {
        return b.ca <= DELTA_ALPHA;
    }
    if k == L_GLASS {
        return b.ga <= DELTA_ALPHA && !stretches_glass(b);
    }
    return false;
}

fn lobe_scale(k: u32, b: Bsdf) -> f32 {
    let base = b.layer * (1.0 - b.metallic);
    let opaque = base * (1.0 - b.trans);
    switch k {
        case 0u: {
            return opaque * (1.0 - b.sss);
        }
        case 1u: {
            return opaque;
        }
        case 2u: {
            return b.layer * b.metallic;
        }
        case 3u: {
            return 1.0;
        }
        case 4u: {
            return 1.0 - b.ce;
        }
        case 5u: {
            return base * b.trans;
        }
        case 6u: {
            return opaque * b.sss;
        }
        case 7u: {
            return 1.0;
        }
        default: {
            return opaque;
        }
    }
}

fn bsdf_weights(b: ptr<function, Bsdf>, wo: vec3<f32>) {
    if USES_STACKS && (*b).stack > 0u {
        stack_weights(b, wo);
        return;
    }
    let mu = max(wo.z, 1e-4);
    let ce = coat_e(*b, max(facing(L_COAT, *b, wo).z, 1e-4));
    let se = luminance((*b).sheen) * table_sheen(mu, (*b).srough);
    let over = ce - (*b).coat_lost;
    (*b).layer = (1.0 - over) * (1.0 - clamp(se, 0.0, 1.0));
    (*b).ce = over;
    (*b).es_o = spec_e(*b, vec3<f32>(wo.xy, mu));
    if (*b).trans > 0.0 && stretches_glass(*b) {
        (*b).kept = brushed_glass_kept(*b, wo);
    }
    let base = (*b).layer * (1.0 - (*b).metallic);
    let opaque = base * (1.0 - (*b).trans);
    var w: array<f32, 8>;
    if (*b).fiber {
        w[L_FIBER] = 1.0;
        (*b).w = w;
        return;
    }
    w[L_DIFFUSE] = opaque * (1.0 - (*b).sss) * luminance((vec3<f32>(1.0) - (*b).es_o) * (*b).base);
    w[L_SPEC] = opaque * luminance((*b).es_o);
    w[L_METAL] = (*b).layer * (*b).metallic * max(luminance((*b).base), 0.02);
    w[L_COAT] = ce;
    w[L_SHEEN] = (1.0 - over) * clamp(se, 0.0, 1.0);
    w[L_GLASS] = base * (*b).trans;
    w[L_SSS] = opaque * (*b).sss * luminance((vec3<f32>(1.0) - (*b).es_o) * (*b).sss_color);
    var total = 0.0;
    for (var k = 0u; k < LOBES; k++) {
        total += w[k];
    }
    for (var k = 0u; k < LOBES; k++) {
        w[k] = select(0.0, w[k] / total, total > 0.0);
    }
    (*b).w = w;
}

fn bsdf_eval(b: Bsdf, wo: vec3<f32>, wi: vec3<f32>) -> vec4<f32> {
    if USES_MEDIA && b.phase {
        let f = medium_phase(b.g, -dot(wo, wi));
        return vec4<f32>(vec3<f32>(f), f);
    }
    if USES_STACKS && b.stack > 0u {
        return stack_eval(b, wo, wi);
    }
    var f = vec3<f32>(0.0);
    var pdf = 0.0;
    for (var k = 0u; k < LOBES; k++) {
        if b.w[k] <= 0.0 || k == L_SSS || lobe_is_delta(k, b) || (USES_COAT_NORMAL && k == L_COAT && wi.z <= 0.0) {
            continue;
        }
        let e = lobe_eval(k, b, facing(k, b, wo), facing(k, b, wi));
        f += e.xyz * lobe_scale(k, b);
        pdf += b.w[k] * e.w;
    }
    return vec4<f32>(f, pdf);
}

fn pick_lobe(b: Bsdf, u: f32) -> vec2<f32> {
    var acc = 0.0;
    var last = vec2<f32>(f32(LOBES), 0.0);
    for (var k = 0u; k < LOBES; k++) {
        if b.w[k] <= 0.0 {
            continue;
        }
        let rest = clamp((u - acc) / b.w[k], 0.0, 0.99999994);
        acc += b.w[k];
        last = vec2<f32>(f32(k), rest);
        if u < acc {
            return last;
        }
    }
    return last;
}

fn bsdf_sample(b: Bsdf, wo: vec3<f32>, u_lobe: f32, u: vec4<f32>) -> Sampled {
    if USES_STACKS && b.stack > 0u {
        return stack_sample(b, wo, u_lobe, u);
    }
    let picked = pick_lobe(b, u.x);
    let chosen = u32(picked.x);
    var out: Sampled;
    if chosen == LOBES {
        return out;
    }
    var s = lobe_sample(chosen, b, facing(chosen, b, wo), u_lobe, vec4<f32>(picked.y, u.yzw));
    if USES_COAT_NORMAL && chosen == L_COAT {
        s.wi = basis(b.coat_n) * s.wi;
    }
    if s.pdf <= 0.0 || (USES_COAT_NORMAL && chosen == L_COAT && s.wi.z <= 0.0) {
        return out;
    }
    if s.delta || chosen == L_FIBER || chosen == L_SSS {
        s.weight = s.weight * lobe_scale(chosen, b) / b.w[chosen];
        return s;
    }
    let all = bsdf_eval(b, wo, s.wi);
    if all.w <= 0.0 {
        return out;
    }
    s.weight = all.xyz / all.w;
    s.pdf = all.w;
    return s;
}

const FON_1: f32 = 0.5 - 2.0 / (3.0 * PI);
const FON_2: f32 = 2.0 / 3.0 - 28.0 / (15.0 * PI);

fn fon_e(mu0: f32, r: f32) -> f32 {
    let mu = clamp(mu0, 1e-7, 1.0);
    let af = 1.0 / (1.0 + FON_1 * r);
    let si = sqrt(max(1.0 - mu * mu, 0.0));
    let g = si * (acos(mu) - si * mu) + (2.0 / 3.0) * ((si / mu) * (1.0 - si * si * si) - si);
    return af + r * af / PI * g;
}

fn eon(rho: vec3<f32>, r: f32, mo: f32, mi: f32, lv: f32) -> vec3<f32> {
    let sv = lv - mi * mo;
    let st = select(sv, sv / max(mi, mo), sv > 0.0);
    let af = 1.0 / (1.0 + FON_1 * r);
    let ss = rho * INV_PI * af * (1.0 + r * st);
    let avg = af * (1.0 + FON_2 * r);
    let rho_ms = rho * rho * avg / (vec3<f32>(1.0) - rho * (1.0 - avg));
    return ss + rho_ms * INV_PI * max(1e-7, 1.0 - fon_e(mo, r)) * max(1e-7, 1.0 - fon_e(mi, r)) / max(1e-7, 1.0 - avg);
}
