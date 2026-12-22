const EVEN_POWER: f32 = 1.7;

fn brushed(b: Bsdf) -> bool {
    return USES_ANISOTROPY && b.stretch > 0.0;
}

fn brush(b: ptr<function, Bsdf>) {
    let across = (*b).a;
    let along = across + (1.0 - across) * (*b).stretch;
    (*b).wide = along / across;
    (*b).even = pow(0.5 * (pow(along, EVEN_POWER) + pow(across, EVEN_POWER)), 1.0 / EVEN_POWER);
}

fn stretches(k: u32, b: Bsdf) -> bool {
    return brushed(b) && (k == L_SPEC || k == L_METAL) && b.a * b.wide > DELTA_ALPHA;
}

fn stretched_frame(t: vec3<f32>, side: f32, n: vec3<f32>, m: Mat) -> mat3x3<f32> {
    let r = m.sss.w + select(0.0, 0.5 * PI, m.film.w < 0.0);
    let along = t * cos(r) + cross(n, t) * (side * sin(r));
    return mat3x3<f32>(along, cross(n, along), n);
}

fn brush_frame(row: Inst, hit: Hit, g: Geo, n: vec3<f32>, m: Mat) -> mat3x3<f32> {
    let flat = g.tangent - n * dot(n, g.tangent);
    let t = select(basis(n)[0], normalize(flat), dot(flat, flat) > 1e-12);
    let mirrored = dot(hit.o2w[0], cross(hit.o2w[1], hit.o2w[2])) < 0.0;
    let left = verts[vertex_at(row, hit.prim, 0u) * FLOATS + 14u] < 0.0;
    return stretched_frame(t, select(1.0, -1.0, left != mirrored), n, m);
}

fn unwound(b: Bsdf, w: vec3<f32>) -> vec3<f32> {
    return normalize(vec3<f32>(b.wide * w.x, w.yz));
}

fn brush_gain(b: Bsdf, wo: vec3<f32>) -> vec3<f32> {
    let slope = vec2<f32>(b.wide * wo.x, wo.y) * (b.a / b.even);
    let e = table_albedo(wo.z / length(vec3<f32>(slope, wo.z)), sqrt(b.even));
    return vec3<f32>(1.0) + b.base * ((1.0 - e) / e);
}

fn brush_eval(k: u32, b: Bsdf, wo: vec3<f32>, wi: vec3<f32>) -> vec4<f32> {
    if wo.z <= 0.0 || wi.z <= 0.0 {
        return vec4<f32>(0.0);
    }
    let h = normalize(wo + wi);
    let oh = max(dot(wo, h), 0.0);
    let d = ggx_d(vec3<f32>(h.x / b.wide, h.yz), b.a) / b.wide;
    let oz = unwound(b, wo).z;
    let g2 = ggx_g2(oz, unwound(b, wi).z, b.a);
    var f = schlick(b.f0, b.f90, oh);
    if k == L_METAL {
        f = schlick(b.base, 1.0, oh) * brush_gain(b, wo);
    }
    return vec4<f32>(f * g2, ggx_g1(oz, b.a)) * (d / (4.0 * wo.z));
}

fn brush_sample(k: u32, b: Bsdf, wo: vec3<f32>, u: vec2<f32>) -> Sampled {
    var out: Sampled;
    out.lobe = k;
    let h = vndf_sample(unwound(b, wo), b.a, u);
    let wi = reflect_local(wo, normalize(vec3<f32>(b.wide * h.x, h.yz)));
    let e = brush_eval(k, b, wo, wi);
    if e.w > 0.0 {
        out.wi = wi;
        out.pdf = e.w;
        out.weight = e.xyz / e.w;
    }
    return out;
}

fn layer_rough(b: Bsdf, w: vec3<f32>) -> f32 {
    if brushed(b) {
        return sqrt(length(vec3<f32>(b.a * b.wide * w.x, b.a * w.y, b.even * w.z)));
    }
    return b.rough;
}
