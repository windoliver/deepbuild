const PLANT_SLABS_UNATTENUATED: u32 = 0x100000u;
const PLANT_SLABS_CLEAR: u32 = 0x200000u;
const T_SLABS: u32 = 146592u;
const INV_2PI: f32 = 0.15915494309;

var<private> stack: array<Slab, 4>;
var<private> stack_seen: array<vec3<f32>, 4>;
var<private> stack_restored: array<vec3<f32>, 4>;
var<private> stack_inside: vec3<f32>;
var<private> stack_left: f32;

fn table_slab(mu: f32, rough: f32) -> vec3<f32> {
    let x = sqrt(clamp(mu, 0.0, 1.0)) * 63.0;
    let y = clamp(rough, 0.0, 1.0) * 63.0;
    let x0 = min(u32(x), 62u);
    let y0 = min(u32(y), 62u);
    var rows: array<vec3<f32>, 2>;
    for (var k = 0u; k < 2u; k++) {
        let i = T_SLABS + ((y0 + k) * 64u + x0) * 3u;
        let a = vec3<f32>(tables[i], tables[i + 1u], tables[i + 2u]);
        let b = vec3<f32>(tables[i + 3u], tables[i + 4u], tables[i + 5u]);
        rows[k] = mix(a, b, x - f32(x0));
    }
    return mix(rows[0], rows[1], y - f32(y0));
}

fn widened(rough: f32, a2: f32) -> f32 {
    let a = rough * rough;
    return sqrt(sqrt(min(a * a + a2, 1.0)));
}

fn hold_stack(m: Mat) -> u32 {
    if !USES_STACKS {
        return 0u;
    }
    for (var i = 0u; i < m.info.y; i++) {
        stack[i] = slab_from(m.slabs[2u * i], m.slabs[2u * i + 1u]);
        if planted_on(PLANT_SLABS_CLEAR) {
            stack[i].depth = vec3<f32>(0.0);
        }
    }
    return m.info.y;
}

fn slab_mirrors(c: Slab) -> bool {
    return c.kind == SLAB_DIELECTRIC || c.kind == SLAB_CONDUCTOR || c.kind == SLAB_FLAKE;
}

fn slab_is_delta(c: Slab) -> bool {
    return slab_mirrors(c) && alpha_of(c.rough) <= DELTA_ALPHA;
}

fn slab_lobe(c: Slab) -> u32 {
    if slab_mirrors(c) {
        return L_SPEC;
    }
    return select(L_DIFFUSE, L_SSS, c.kind == SLAB_SUBSURFACE);
}

fn slab_bsdf(b: Bsdf, c: Slab) -> Bsdf {
    var one = b;
    one.stack = 0u;
    one.base = c.color;
    one.rough = c.rough;
    one.drough = c.rough;
    one.a = alpha_of(c.rough);
    one.es_o = vec3<f32>(0.0);
    let f = select(vec2<f32>(0.0), slab_fresnel(c), c.kind == SLAB_DIELECTRIC);
    one.f0 = vec3<f32>(f.x);
    one.f90 = f.y;
    if c.kind == SLAB_CONDUCTOR || c.kind == SLAB_FLAKE {
        one.f0 = c.color;
        one.f90 = 1.0;
    }
    return one;
}

fn stack_passes(b: Bsdf, i: u32, secant: f32) -> vec3<f32> {
    if (b.planted & PLANT_SLABS_UNATTENUATED) != 0u {
        return vec3<f32>(1.0);
    }
    return slab_passes(stack[i], stack_seen[i].x, stack_seen[i].y + secant);
}

fn stack_weights(b: ptr<function, Bsdf>, wo: vec3<f32>) {
    let mu = max(wo.z, 1e-4);
    var left = vec3<f32>(1.0);
    var w: array<f32, 8>;
    var total = 0.0;
    for (var i = (*b).stack; i > 0u; i--) {
        let c = stack[i - 1u];
        let seen = select(mu, max(dot(wo, (*b).flake_n), 1e-4), USES_FLAKES && c.kind == SLAB_FLAKE);
        var e = 0.0;
        var whole = 1.0;
        var restored = vec3<f32>(1.0);
        var albedo = max(c.color, vec3<f32>(0.02));
        if c.kind == SLAB_DIELECTRIC {
            let f = slab_fresnel(c);
            e = dot(f, table_slab(mu, c.rough).xy);
            if slab_is_delta(c) {
                e = schlick(vec3<f32>(f.x), f.y, wo.z).x;
            }
            albedo = vec3<f32>(e);
        } else if c.kind == SLAB_SHEEN {
            whole = table_slab(mu, max(c.rough, SHEEN_FLOOR)).z;
            e = min(whole, 1.0);
            albedo = c.color * e;
        } else if slab_mirrors(c) {
            restored = metal_restored(c.color, table_slab(seen, c.rough).xy, table_albedo_avg(c.rough));
        }
        stack_seen[i - 1u] = vec3<f32>(e, slab_secant(mu, c.ior), whole);
        stack_restored[i - 1u] = restored;
        w[i - 1u] = luminance(left * albedo) * c.coverage;
        total += w[i - 1u];
        left *= stack_passes(*b, i - 1u, slab_mean_secant(c.ior));
    }
    for (var i = 0u; i < (*b).stack; i++) {
        w[i] = select(0.0, w[i] / total, total > 0.0);
    }
    (*b).w = w;
}

fn slab_eval(b: Bsdf, i: u32, wo: vec3<f32>, wi: vec3<f32>) -> vec4<f32> {
    let c = stack[i];
    if USES_FLAKES && c.kind == SLAB_FLAKE {
        let e = flake_eval(L_SPEC, slab_bsdf(b, c), wo, wi);
        return vec4<f32>(e.xyz * stack_restored[i], e.w);
    }
    if c.kind != SLAB_SHEEN {
        let e = lobe_eval(slab_lobe(c), slab_bsdf(b, c), wo, wi);
        return vec4<f32>(e.xyz * stack_restored[i], e.w);
    }
    if wi.z <= 0.0 || wo.z <= 0.0 {
        return vec4<f32>(0.0);
    }
    let r = max(c.rough, SHEEN_FLOOR);
    let f = sheen_d(normalize(wo + wi).z, r * r) * sheen_v(wo.z, wi.z, r * r);
    return vec4<f32>(c.color * (f * wi.z / max(stack_seen[i].z, 1.0)), INV_2PI);
}

fn stack_eval(b: Bsdf, wo: vec3<f32>, wi: vec3<f32>) -> vec4<f32> {
    var left = vec3<f32>(1.0);
    var out = vec4<f32>(0.0);
    for (var i = b.stack; i > 0u; i--) {
        let c = stack[i - 1u];
        let share = b.w[i - 1u];
        if share > 0.0 && c.kind != SLAB_SUBSURFACE && !slab_is_delta(c) {
            let e = slab_eval(b, i - 1u, wo, wi);
            out += vec4<f32>(left * c.coverage * e.xyz, share * e.w);
        }
        left *= stack_passes(b, i - 1u, slab_secant(wi.z, c.ior));
    }
    return out;
}

fn stack_sample(b: Bsdf, wo: vec3<f32>, u_lobe: f32, u: vec4<f32>) -> Sampled {
    var none: Sampled;
    let picked = pick_lobe(b, u.x);
    let i = u32(picked.x);
    if i == LOBES {
        return none;
    }
    let c = stack[i];
    stack_left = alpha_of(c.rough);
    var s: Sampled;
    if c.kind == SLAB_SHEEN {
        let r = sqrt(max(1.0 - picked.y * picked.y, 0.0));
        let phi = 2.0 * PI * u.y;
        s.wi = vec3<f32>(r * cos(phi), r * sin(phi), picked.y);
        s.pdf = INV_2PI;
        s.lobe = L_SHEEN;
    } else if USES_FLAKES && c.kind == SLAB_FLAKE {
        s = flake_sample(L_SPEC, slab_bsdf(b, c), wo, u_lobe, vec4<f32>(picked.y, u.yzw));
    } else {
        s = lobe_sample(slab_lobe(c), slab_bsdf(b, c), wo, u_lobe, vec4<f32>(picked.y, u.yzw));
    }
    if s.pdf <= 0.0 {
        return none;
    }
    if s.delta || s.lobe == L_SSS {
        s.weight *= c.coverage / b.w[i];
        for (var j = b.stack; j > i + 1u; j--) {
            let ior = stack[j - 1u].ior;
            s.weight *= stack_passes(b, j - 1u, select(slab_secant(s.wi.z, ior), slab_mean_secant(ior), !s.delta));
        }
        stack_inside = c.color;
        return s;
    }
    let all = stack_eval(b, wo, s.wi);
    if all.w <= 0.0 {
        return none;
    }
    s.weight = all.xyz / all.w;
    s.pdf = all.w;
    return s;
}
