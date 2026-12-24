fn brushed(b: Bsdf) -> bool {
    return USES_ANISOTROPY && b.stretch > 0.0;
}

fn brush(b: ptr<function, Bsdf>) {
    let across = (*b).a;
    let along = across + (1.0 - across) * (*b).stretch;
    (*b).wide = along / across;
    (*b).even = even_width(along, across);
}

fn stretches(k: u32, b: Bsdf) -> bool {
    return brushed(b) && (k == L_SPEC || k == L_METAL) && b.a * b.wide > DELTA_ALPHA;
}

fn stretched_frame(t: vec3<f32>, side: f32, n: vec3<f32>, m: Mat) -> mat3x3<f32> {
    let r = m.sss.w + select(0.0, 0.5 * PI, m.film.w < 0.0);
    let along = t * cos(r) + cross(n, t) * (side * sin(r));
    return mat3x3<f32>(along, cross(n, along), n);
}

fn brush_frame(row: Inst, hit: Hit, g: Geo, n: vec3<f32>, m: Mat, from_inside: bool) -> mat3x3<f32> {
    let flat = g.tangent - n * dot(n, g.tangent);
    let t = select(basis(n)[0], normalize(flat), dot(flat, flat) > 1e-12);
    let mirrored = dot(hit.o2w[0], cross(hit.o2w[1], hit.o2w[2])) < 0.0;
    let left = verts[vertex_at(row, hit.prim, 0u) * FLOATS + 14u] < 0.0;
    return stretched_frame(t, select(1.0, -1.0, (left != mirrored) != from_inside), n, m);
}

fn unwound(wide: f32, w: vec3<f32>) -> vec3<f32> {
    return normalize(vec3<f32>(wide * w.x, w.yz));
}

fn stretched_d(h: vec3<f32>, a: f32, wide: f32) -> f32 {
    return ggx_d(vec3<f32>(h.x / wide, h.yz), a) / wide;
}

fn stretched_facet(wo: vec3<f32>, a: f32, wide: f32, u: vec2<f32>) -> vec3<f32> {
    let h = vndf_sample(unwound(wide, wo), a, u);
    return normalize(vec3<f32>(wide * h.x, h.yz));
}

fn stretched_albedo(wo: vec3<f32>, a: f32, wide: f32, even: f32) -> f32 {
    let slope = vec2<f32>(wide * wo.x, wo.y) * (a / even);
    return table_albedo(wo.z / length(vec3<f32>(slope, wo.z)), sqrt(even));
}

fn brush_gain(b: Bsdf, wo: vec3<f32>) -> vec3<f32> {
    let e = stretched_albedo(wo, b.a, b.wide, b.even);
    return vec3<f32>(1.0) + b.base * ((1.0 - e) / e);
}

fn brush_eval(k: u32, b: Bsdf, wo: vec3<f32>, wi: vec3<f32>) -> vec4<f32> {
    if wo.z <= 0.0 || wi.z <= 0.0 {
        return vec4<f32>(0.0);
    }
    let h = normalize(wo + wi);
    let oh = max(dot(wo, h), 0.0);
    let d = stretched_d(h, b.a, b.wide);
    let oz = unwound(b.wide, wo).z;
    let g2 = ggx_g2(oz, unwound(b.wide, wi).z, b.a);
    var f = schlick(b.f0, b.f90, oh);
    if k == L_METAL {
        f = schlick(b.base, 1.0, oh) * brush_gain(b, wo);
    }
    return vec4<f32>(f * g2, ggx_g1(oz, b.a)) * (d / (4.0 * wo.z));
}

fn brush_sample(k: u32, b: Bsdf, wo: vec3<f32>, u: vec2<f32>) -> Sampled {
    var out: Sampled;
    out.lobe = k;
    let wi = reflect_local(wo, stretched_facet(wo, b.a, b.wide, u));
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
