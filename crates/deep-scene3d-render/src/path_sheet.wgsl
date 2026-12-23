const TWO_FACES: f32 = 0.70710678;

fn sheet_split(b: Bsdf, wo: vec3<f32>) -> GlassSplit {
    let face = film_reflectance(b, wo.z, b.eta);
    let faces = 2.0 * face / (1.0 + face);
    return GlassSplit(face + (faces - face) * b.tint, (1.0 - faces) * b.tint, -wo);
}

fn sheet_alpha(b: Bsdf, wo: vec3<f32>, across: bool) -> f32 {
    let bend = sqrt(b.eta * b.eta - 1.0 + wo.z * wo.z) / wo.z - 1.0;
    return select(b.ga, clamp(b.ga * bend * TWO_FACES, DELTA_ALPHA, 1.0), across);
}

fn sheet_eval(b: Bsdf, wo: vec3<f32>, wi: vec3<f32>) -> vec4<f32> {
    if b.ga <= DELTA_ALPHA || wo.z <= 0.0 || wi.z == 0.0 {
        return vec4<f32>(0.0);
    }
    let across = wi.z < 0.0;
    let iz = abs(wi.z);
    let a = sheet_alpha(b, wo, across);
    let h = normalize(wo + vec3<f32>(wi.xy, iz));
    let light = sheet_split(b, wo);
    let pr = fresnel_pick(b, light.reflected);
    let lobe = ggx_d(h, a) * ggx_g2(wo.z, iz, a) / (4.0 * wo.z * table_albedo(wo.z, sqrt(a)));
    let pdf = vndf_pdf(wo, h, a) / (4.0 * max(dot(wo, h), 1e-7));
    return vec4<f32>(select(light.reflected, light.refracted, across) * lobe, select(pr, 1.0 - pr, across) * pdf);
}

fn sheet_sample(b: Bsdf, wo: vec3<f32>, u: vec3<f32>) -> Sampled {
    var out: Sampled;
    out.lobe = L_GLASS;
    let light = sheet_split(b, wo);
    let pr = fresnel_pick(b, light.reflected);
    let across = u.z >= pr;
    let side = vec3<f32>(1.0, 1.0, select(1.0, -1.0, across));
    if b.ga <= DELTA_ALPHA {
        out.wi = vec3<f32>(-wo.xy, wo.z) * side;
        out.weight = select(light.reflected / max(pr, 1e-6), light.refracted / max(1.0 - pr, 1e-6), across);
        out.pdf = 1.0;
        out.delta = true;
        return out;
    }
    let wi = reflect_local(wo, vndf_sample(wo, sheet_alpha(b, wo, across), u.xy));
    if wi.z <= 0.0 {
        return out;
    }
    let e = sheet_eval(b, wo, wi * side);
    out.wi = wi * side;
    out.weight = e.xyz / max(e.w, 1e-20);
    out.pdf = e.w;
    return out;
}
