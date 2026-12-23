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

fn brush_ab(b: Bsdf, w: vec3<f32>) -> vec2<f32> {
    let at = brush_reads(w, b.a * b.wide, b.a, b.even);
    return brush_split(table_albedo(at.whole.x, at.whole.y), table_dfg(at.grazing.x, at.grazing.y).y);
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
    let shape = d / (4.0 * wo.z);
    var f: vec3<f32>;
    if k == L_METAL {
        let ab = brush_ab(b, wo);
        f = metal_sent(b, oh, ab, ab.x + ab.y, g2 * shape);
    } else {
        f = dielectric_fresnel(b, oh, wo) * (g2 * shape);
    }
    return vec4<f32>(f, ggx_g1(oz, b.a) * shape);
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
