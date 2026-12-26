const KEPT_SIDE: u32 = 8u;

fn glass_wide(b: Bsdf, across: bool) -> f32 {
    return select(b.wide, 1.0, select(REFLECTS_ROUND, REFRACTS_ROUND, across));
}

fn stretches_glass(b: Bsdf) -> bool {
    return USES_BRUSHED_GLASS && b.stretch > 0.0 && b.ga * max(glass_wide(b, false), glass_wide(b, true)) > DELTA_ALPHA;
}

fn brushed_glass_eval(b: Bsdf, wo: vec3<f32>, wi: vec3<f32>) -> vec4<f32> {
    if wo.z <= 0.0 || wi.z == 0.0 {
        return vec4<f32>(0.0);
    }
    if USES_SHEET && b.sheet {
        return brushed_sheet_eval(b, wo, wi);
    }
    let across = wi.z < 0.0;
    let sum = select(wo + wi, wo + b.eta * wi, across);
    let long = length(sum);
    if long <= 1e-7 {
        return vec4<f32>(0.0);
    }
    let h = sum * (select(1.0, -1.0, sum.z < 0.0) / long);
    let oh = dot(wo, h);
    let ih = dot(wi, h);
    if oh <= 0.0 || (ih < 0.0) != across {
        return vec4<f32>(0.0);
    }
    let denom = oh + b.eta * ih;
    let jac = select(1.0 / (4.0 * oh), b.eta * b.eta * -ih / (denom * denom), across);
    let wide = glass_wide(b, across);
    let g2 = ggx_g2(unwound(wide, wo).z, abs(unwound(wide, wi).z), b.ga);
    let lobe = stretched_d(h, b.ga, wide) * g2 * oh * jac / (wo.z * b.kept);
    let r = film_reflectance(b, oh, b.eta);
    let pr = fresnel_pick(b, r);
    if across {
        return lobe * vec4<f32>(film_transmittance(b, r, oh, b.eta) / (b.eta * b.eta), 1.0 - pr);
    }
    return lobe * vec4<f32>(r, pr);
}

fn brushed_glass_passes(b: Bsdf, wide: f32, wo: vec3<f32>, wi: vec3<f32>) -> f32 {
    let oz = unwound(wide, wo).z;
    return ggx_g2(oz, abs(unwound(wide, wi).z), b.ga) / ggx_g1(oz, b.ga);
}

fn brushed_glass_kept(b: Bsdf, wo: vec3<f32>) -> f32 {
    var kept = 0.0;
    for (var k = 0u; k < KEPT_SIDE * KEPT_SIDE; k++) {
        let u = (vec2<f32>(f32(k % KEPT_SIDE), f32(k / KEPT_SIDE)) + 0.5) / f32(KEPT_SIDE);
        let h = stretched_facet(wo, b.ga, b.wide, u);
        let oh = dot(wo, h);
        if oh <= 0.0 {
            continue;
        }
        let pr = fresnel_pick(b, film_reflectance(b, oh, b.eta));
        let reflected = reflect_local(wo, h);
        if reflected.z > 0.0 {
            kept += pr * brushed_glass_passes(b, b.wide, wo, reflected);
        }
        let refracted = refract_local(wo, h, b.eta).xyz;
        if refracted.z < 0.0 {
            kept += (1.0 - pr) * brushed_glass_passes(b, b.wide, wo, refracted);
        }
    }
    return clamp(kept / f32(KEPT_SIDE * KEPT_SIDE), 0.05, 1.0);
}

fn brushed_glass_sample(b: Bsdf, wo: vec3<f32>, first: vec3<f32>) -> Sampled {
    if USES_SHEET && b.sheet {
        return brushed_sheet_sample(b, wo, first);
    }
    var out: Sampled;
    out.lobe = L_GLASS;
    let seed = mix32(mix32(bitcast<u32>(first.x), bitcast<u32>(first.y)), bitcast<u32>(first.z));
    var u = first;
    for (var tries = 1u; tries <= GLASS_TRIES; tries++) {
        let h = stretched_facet(wo, b.ga, glass_wide(b, true), u.xy);
        let pr = fresnel_pick(b, film_reflectance(b, max(dot(wo, h), 0.0), b.eta));
        let across = u.z >= pr;
        let wide = glass_wide(b, across);
        var wi = refract_local(wo, h, b.eta).xyz;
        var keep = (u.z - pr) / max(1.0 - pr, 1e-7);
        if !across {
            wi = reflect_local(wo, stretched_facet(wo, b.ga, wide, u.xy));
            keep = u.z / max(pr, 1e-7);
        }
        if dot(wo, h) > 0.0 && wi.z != 0.0 && (wi.z < 0.0) == across && keep < brushed_glass_passes(b, wide, wo, wi) {
            let e = brushed_glass_eval(b, wo, wi);
            if e.w > 0.0 {
                out.wi = wi;
                out.pdf = e.w;
                out.weight = e.xyz / e.w;
            }
            return out;
        }
        let n = seed + 3u * tries;
        u = vec3<f32>(unit_of(lowbias32(n)), unit_of(lowbias32(n + 1u)), unit_of(lowbias32(n + 2u)));
    }
    return out;
}

fn sheet_widths(b: Bsdf, wo: vec3<f32>, across: bool) -> vec2<f32> {
    var along = b;
    along.ga = b.ga * glass_wide(b, across);
    let a = sheet_alpha(b, wo, across);
    return vec2<f32>(a, sheet_alpha(along, wo, across) / a);
}

fn brushed_sheet_eval(b: Bsdf, wo: vec3<f32>, wi: vec3<f32>) -> vec4<f32> {
    let across = wi.z < 0.0;
    let up = vec3<f32>(wi.xy, abs(wi.z));
    let widths = sheet_widths(b, wo, across);
    let a = widths.x;
    let wide = widths.y;
    let oz = unwound(wide, wo).z;
    let light = sheet_split(b, wo);
    let pr = fresnel_pick(b, light.reflected);
    let facets = stretched_d(normalize(wo + up), a, wide) / (4.0 * wo.z);
    let lit = facets * ggx_g2(oz, unwound(wide, up).z, a) / stretched_albedo(wo, a, wide, even_width(a * wide, a));
    return vec4<f32>(select(light.reflected, light.refracted, across) * lit, select(pr, 1.0 - pr, across) * facets * ggx_g1(oz, a));
}

fn brushed_sheet_sample(b: Bsdf, wo: vec3<f32>, u: vec3<f32>) -> Sampled {
    var out: Sampled;
    out.lobe = L_GLASS;
    let across = u.z >= fresnel_pick(b, sheet_split(b, wo).reflected);
    let widths = sheet_widths(b, wo, across);
    let up = reflect_local(wo, stretched_facet(wo, widths.x, widths.y, u.xy));
    if up.z <= 0.0 {
        return out;
    }
    out.wi = vec3<f32>(up.xy, select(up.z, -up.z, across));
    let e = brushed_sheet_eval(b, wo, out.wi);
    out.weight = e.xyz / max(e.w, 1e-20);
    out.pdf = e.w;
    return out;
}
