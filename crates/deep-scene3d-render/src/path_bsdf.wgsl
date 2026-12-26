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
const T_GLASS: u32 = 7328u;
const TRIES: u32 = 32u;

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
    film_over: vec3<f32>,
    sss: f32,
    sss_color: vec3<f32>,
    tint: vec3<f32>,
    stretch: f32,
    wide: f32,
    even: f32,
    coat_n: vec3<f32>,
    coat_lost: f32,
    flake_n: vec3<f32>,
    flaked: bool,
    turned: bool,
    sheet: bool,
    layer: f32,
    under_sheen: f32,
    es_o: vec3<f32>,
    reflects: vec3<f32>,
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

fn base_ab(b: Bsdf, w: vec3<f32>) -> vec2<f32> {
    if brushed(b) {
        return brush_ab(b, w);
    }
    return table_dfg(w.z, b.rough);
}

fn even_rough(b: Bsdf) -> f32 {
    return select(b.rough, sqrt(b.even), brushed(b));
}

fn spec_e(b: Bsdf, w: vec3<f32>) -> vec3<f32> {
    let ab = base_ab(b, w);
    return b.f0 * ab.x + b.f90 * ab.y;
}

fn spec_e_avg(b: Bsdf) -> vec3<f32> {
    let ab = table_dfg_avg(even_rough(b));
    return b.f0 * ab.x + b.f90 * ab.y;
}

fn coat_share(b: Bsdf, mu: f32) -> f32 {
    return b.coat * schlick(vec3<f32>(0.04), 1.0, mu).x;
}

fn coat_keeps(m: Mat, g: Geo, wo: vec3<f32>) -> f32 {
    if m.spec.w <= 0.0 || m.info.y > 0u || (m.info.x & (M_UNLIT | M_HAIR)) != 0u {
        return 0.0;
    }
    var n = select(-g.ns, g.ns, dot(g.ng, wo) >= 0.0);
    if USES_COAT_NORMAL && dot(g.coat_n, g.coat_n) > 0.0 {
        n = g.coat_n;
    }
    return m.spec.w * schlick(vec3<f32>(0.04), 1.0, dot(n, wo)).x;
}

fn sheen_passes(b: Bsdf, mu: f32) -> f32 {
    return 1.0 - max3(b.sheen) * table_sheen(mu, b.srough);
}

fn film_fresnel(b: Bsdf, below: vec3<f32>, oh: f32) -> vec3<f32> {
    return iridescence(b.film_ior, clamp(oh, 0.0, 1.0), b.film_nm, below);
}

fn film_restored(b: Bsdf, below: vec3<f32>, oh: f32, e: vec2<f32>) -> vec3<f32> {
    let restored = vec3<f32>(1.0) + film_fresnel(b, below, 1.0) * (1.0 / max(e.x + e.y, 1e-4) - 1.0);
    return film_fresnel(b, below, oh) * restored;
}

fn dielectric_fresnel(b: Bsdf, oh: f32, wo: vec3<f32>) -> vec3<f32> {
    let bare = schlick(b.f0, b.f90, oh);
    if b.film <= 0.0 {
        return bare;
    }
    return mix(bare, film_restored(b, b.film_over, oh, base_ab(b, wo)), b.film);
}

fn metal_sent(b: Bsdf, oh: f32, ab: vec2<f32>, sent: f32, single: f32) -> vec3<f32> {
    let once = schlick(b.base, 1.0, oh) * single;
    let bare = once * metal_restored(b.base, vec2<f32>(sent - ab.y, ab.y), table_albedo_avg(even_rough(b)));
    if b.film <= 0.0 {
        return bare;
    }
    return mix(bare, film_restored(b, b.base, oh, ab) * single, b.film);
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

fn metal_eval(b: Bsdf, wo: vec3<f32>, wi: vec3<f32>) -> vec4<f32> {
    let h = normalize(wo + wi);
    let oh = max(dot(wo, h), 0.0);
    let single = ggx_d(h, b.a) * ggx_g2(wo.z, wi.z, b.a) / (4.0 * wo.z);
    let pdf = single * select(1.0, 4.0 * oh, (b.planted & PLANT_SPEC_JACOBIAN) != 0u);
    if (b.planted & PLANT_NO_MS) != 0u {
        return vec4<f32>(schlick(b.base, 1.0, oh) * single, pdf);
    }
    let sent = table_albedo(wo.z, b.rough);
    return vec4<f32>(metal_sent(b, oh, table_dfg(wo.z, b.rough), sent, single), pdf / sent);
}

fn metal_sample(b: Bsdf, wo: vec3<f32>, first: vec3<f32>) -> vec3<f32> {
    let seed = mix32(mix32(bitcast<u32>(first.x), bitcast<u32>(first.y)), bitcast<u32>(first.z));
    let tries = select(TRIES, 1u, (b.planted & PLANT_NO_MS) != 0u);
    var u = first;
    for (var k = 0u; k < tries; k++) {
        if k > 0u {
            u = unit3_of(seed + 3u * k);
        }
        let h = vndf_sample(wo, b.a, u.xy);
        let wi = reflect_local(wo, h);
        if wi.z > 0.0 && dot(wo, h) > 0.0 && u.z < ggx_g2(wo.z, wi.z, b.a) / ggx_g1(wo.z, b.a) {
            return wi;
        }
    }
    return vec3<f32>(0.0);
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
        var f = d * diffuse_kept(b.es_o, ei, avg);
        if b.film > 0.0 {
            f = mix(f, d * film_passes(film_fresnel(b, b.film_over, dot(wo, normalize(wo + wi)))), b.film);
        }
        return vec4<f32>(f * iz, iz * INV_PI);
    }
    if k == L_SSS {
        if iz >= 0.0 || oz <= 0.0 {
            return vec4<f32>(0.0);
        }
        return vec4<f32>((vec3<f32>(1.0) - b.reflects) * INV_PI * -iz, -iz * INV_PI);
    }
    if k == L_SHEEN {
        if iz <= 0.0 || oz <= 0.0 {
            return vec4<f32>(0.0);
        }
        let h = normalize(wo + wi);
        let a = max(b.srough * b.srough, 1e-6);
        let f = b.sheen * sheen_d(h.z, a) * sheen_v(oz, iz, a);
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
    if k == L_METAL {
        return metal_eval(b, wo, wi);
    }
    let h = normalize(wo + wi);
    let oh = max(dot(wo, h), 0.0);
    let dg = ggx_d(h, a) * ggx_g2(oz, iz, a) / (4.0 * oz * iz);
    var pdf = vndf_pdf(wo, h, a) / (4.0 * max(oh, 1e-7));
    if k == L_SPEC && (b.planted & PLANT_SPEC_JACOBIAN) != 0u {
        pdf = vndf_pdf(wo, h, a);
    }
    if k == L_COAT {
        return vec4<f32>(vec3<f32>(coat_share(b, oz) * dg * iz), pdf);
    }
    return vec4<f32>(dielectric_fresnel(b, oh, wo) * dg * iz, pdf);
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

fn unit3_of(n: u32) -> vec3<f32> {
    return vec3<f32>(unit_of(lowbias32(n)), unit_of(lowbias32(n + 1u)), unit_of(lowbias32(n + 2u)));
}

fn rough_glass_sample(b: Bsdf, wo: vec3<f32>, first: vec3<f32>) -> Sampled {
    var out: Sampled;
    out.lobe = L_GLASS;
    let a = b.ga;
    let seed = mix32(mix32(bitcast<u32>(first.x), bitcast<u32>(first.y)), bitcast<u32>(first.z));
    var u = first;
    for (var tries = 0u; tries < TRIES; tries++) {
        if tries > 0u {
            u = unit3_of(seed + 3u * tries);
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
    if USES_SHEET && b.sheet {
        let scale = lobe_scale(L_GLASS, b, wo.z) / b.w[L_GLASS];
        out = sheet_split(b, wo);
        out.reflected *= scale;
        out.refracted *= scale;
        return out;
    }
    let r = film_reflectance(b, wo.z, b.eta);
    let t = refract_local(wo, vec3<f32>(0.0, 0.0, 1.0), b.eta);
    out.reflected = r * (lobe_scale(L_GLASS, b, wo.z) / b.w[L_GLASS]);
    out.wi = t.xyz;
    out.refracted = film_transmittance(b, r, wo.z, b.eta) * (t.w * (lobe_scale(L_GLASS, b, t.z) / b.w[L_GLASS]) / (b.eta * b.eta));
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
        let wi = metal_sample(b, wo, u);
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
            if b.film > 0.0 {
                out.weight = mix(out.weight, film_fresnel(b, b.base, wo.z), b.film);
            }
        } else if k == L_COAT {
            out.weight = vec3<f32>(coat_share(b, wo.z));
        } else {
            out.weight = dielectric_fresnel(b, wo.z, wo);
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

fn laid_eval(k: u32, b: Bsdf, wo: vec3<f32>, wi: vec3<f32>) -> vec4<f32> {
    if USES_FLAKES && b.flaked && k == L_METAL {
        return flake_eval(k, b, wo, wi);
    }
    return lobe_eval(k, b, facing(k, b, wo), facing(k, b, turned_back(k, b, wi)));
}

fn laid_sample(k: u32, b: Bsdf, wo: vec3<f32>, u_lobe: f32, u: vec4<f32>) -> Sampled {
    if USES_FLAKES && b.flaked && k == L_METAL {
        return flake_sample(k, b, wo, u_lobe, u);
    }
    var s = lobe_sample(k, b, facing(k, b, wo), u_lobe, u);
    if USES_COAT_NORMAL && k == L_COAT {
        s.wi = basis(b.coat_n) * s.wi;
    }
    s.wi = turned_back(k, b, s.wi);
    return s;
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

fn lobe_scale(k: u32, b: Bsdf, iz: f32) -> f32 {
    let under = b.layer * min(b.under_sheen, sheen_passes(b, abs(iz)));
    let base = under * (1.0 - b.metallic);
    let opaque = base * (1.0 - b.trans);
    switch k {
        case 0u: {
            return opaque * (1.0 - b.sss);
        }
        case 1u: {
            return opaque;
        }
        case 2u: {
            return under * b.metallic;
        }
        case 3u: {
            return 1.0;
        }
        case 4u: {
            return b.layer;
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
    let coated = coat_share(*b, max(facing(L_COAT, *b, wo).z, 1e-4));
    let over = coated - (*b).coat_lost;
    (*b).layer = 1.0 - over;
    if ((*b).planted & PLANT_COAT_TWICE) != 0u {
        (*b).layer *= 1.0 - over;
    }
    (*b).under_sheen = sheen_passes(*b, mu);
    (*b).es_o = spec_e(*b, vec3<f32>(wo.xy, mu));
    (*b).reflects = (*b).es_o;
    if (*b).film > 0.0 {
        (*b).reflects = min(mix((*b).es_o, film_fresnel(*b, (*b).film_over, mu), (*b).film), vec3<f32>(1.0));
    }
    if (*b).trans > 0.0 && stretches_glass(*b) {
        (*b).kept = brushed_glass_kept(*b, wo);
    }
    let under = (*b).layer * (*b).under_sheen;
    let base = under * (1.0 - (*b).metallic);
    let opaque = base * (1.0 - (*b).trans);
    var w: array<f32, 8>;
    if (*b).fiber {
        w[L_FIBER] = 1.0;
        (*b).w = w;
        return;
    }
    w[L_DIFFUSE] = opaque * (1.0 - (*b).sss) * luminance((vec3<f32>(1.0) - (*b).reflects) * (*b).base);
    w[L_SPEC] = opaque * luminance((*b).reflects);
    w[L_METAL] = under * (*b).metallic * max(luminance((*b).base), 0.02);
    w[L_COAT] = coated;
    w[L_SHEEN] = (*b).layer * (1.0 - (*b).under_sheen);
    w[L_GLASS] = base * (*b).trans;
    w[L_SSS] = opaque * (*b).sss * luminance((vec3<f32>(1.0) - (*b).reflects) * (*b).sss_color);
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
        let e = laid_eval(k, b, wo, wi);
        f += e.xyz * lobe_scale(k, b, wi.z);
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
    var s = laid_sample(chosen, b, wo, u_lobe, vec4<f32>(picked.y, u.yzw));
    if s.pdf <= 0.0 || (USES_COAT_NORMAL && chosen == L_COAT && s.wi.z <= 0.0) {
        return out;
    }
    if s.delta || chosen == L_FIBER || chosen == L_SSS {
        s.weight = s.weight * lobe_scale(chosen, b, s.wi.z) / b.w[chosen];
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
