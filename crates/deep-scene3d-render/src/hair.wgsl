const HAIR_OVER_BASE: bool = false;
const HAIR_CROSSINGS: array<vec2<f32>, 4> = array<vec2<f32>, 4>(
    vec2<f32>(1.50841978, 0.00991203),
    vec2<f32>(1.25140078, 0.10968247),
    vec2<f32>(0.82550438, 0.33418940),
    vec2<f32>(0.28813846, 0.54621610),
);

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
    out.diffuse += hair_lobe(s.k, s.t, v, l);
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

fn hair_mp(cos_i: f32, cos_o: f32, sin_i: f32, sin_o: f32, v: f32, whole: f32) -> f32 {
    let x = cos_i * cos_o / v;
    let fall = -sin_i * sin_o / v - whole;
    if x < 3.75 {
        let t = x * x / 14.0625;
        let bessel = 1.0 + t * (3.5156229 + t * (3.0899424 + t * (1.2067492
            + t * (0.2659732 + t * (0.0360768 + t * 0.0045813)))));
        return exp(fall) * bessel;
    }
    let y = 3.75 / x;
    let bessel = 0.39894228 + y * (0.01328592 + y * (0.00225319 + y * (-0.00157565
        + y * (0.00916281 + y * (-0.02057706 + y * (0.02635537
        + y * (-0.01647633 + y * 0.00392377)))))));
    return exp(x + fall) / sqrt(x) * bessel;
}

fn hair_shifted(sin_o: f32, cos_o: f32, s: f32, c: f32) -> vec2<f32> {
    return vec2<f32>(sin_o * c + cos_o * s, abs(cos_o * c - sin_o * s));
}

fn hair_around(k: u32, sin_o: f32, phi: f32, across: f32) -> HairAround {
    if across > 0.0 {
        let e0 = hair_entry(k, 0u);
        let s = hair_entry(k, 1u).w;
        return hair_summed(e0.rgb, e0.w, sin_o, phi, sqrt(s * s + 3.0 * across / (PI * PI)), 64u);
    }
    let layer = i32(hair_entry(k, 4u).x);
    let size = vec2<f32>(textureDimensions(ies_tables));
    let angles = 0.5 * size.y;
    let around = vec2<f32>(phi / PI * (size.x - 1.0), acos(abs(sin_o)) / (0.5 * PI) * (angles - 1.0));
    let at = (around + 0.5) / size;
    let through = textureSampleLevel(ies_tables, ies_sampler, at, layer, 0.0);
    let inside = textureSampleLevel(ies_tables, ies_sampler, at + vec2<f32>(0.0, 0.5), layer, 0.0);
    return HairAround(through.a, through.rgb, inside.rgb);
}

fn hair_whole(v: vec3<f32>) -> vec3<f32> {
    return 1.0 / v + log(v) + log(1.0 - exp(-2.0 / v));
}

fn hair_lobe(k: u32, t: vec3<f32>, v: vec3<f32>, l: vec3<f32>) -> vec3<f32> {
    let sin_o = clamp(dot(v, t), -1.0, 1.0);
    let cos_o = sqrt(max(0.0, 1.0 - sin_o * sin_o));
    let sin_i = clamp(dot(l, t), -1.0, 1.0);
    let cos_i = sqrt(max(0.0, 1.0 - sin_i * sin_i));
    let cos_phi = (dot(l, v) - sin_i * sin_o) / max(cos_i * cos_o, 1e-6);
    let spread = lamp_spread(l, t);
    let np = hair_around(k, sin_o, acos(clamp(cos_phi, -1.0, 1.0)), spread.y);
    let v3 = hair_entry(k, 1u).xyz + spread.x;
    var whole = hair_entry(k, 5u).xyz;
    if spread.x > 0.0 {
        whole = hair_whole(v3);
    }
    let sa = hair_entry(k, 2u);
    let ca = hair_entry(k, 3u);
    let r = hair_shifted(sin_o, cos_o, -sa.y, ca.y);
    let tt = hair_shifted(sin_o, cos_o, sa.x, ca.x);
    let trt = hair_shifted(sin_o, cos_o, sa.z, ca.z);
    return np.reflected * hair_mp(cos_i, r.y, sin_i, r.x, v3.x, whole.x)
        + np.through * hair_mp(cos_i, tt.y, sin_i, tt.x, v3.y, whole.y)
        + np.inside * hair_mp(cos_i, trt.y, sin_i, trt.x, v3.z, whole.z);
}

fn hair_albedo(k: u32, t: vec3<f32>, v: vec3<f32>) -> vec3<f32> {
    let e0 = hair_entry(k, 0u);
    let sin_o = clamp(dot(v, t), -1.0, 1.0);
    var sum = vec3<f32>(0.0);
    for (var j = 0u; j < 4u; j++) {
        let p = hair_paths(e0.rgb, e0.w, sin_o, HAIR_CROSSINGS[j].x);
        sum += (p.reflected + p.through + p.inside) * HAIR_CROSSINGS[j].y;
    }
    return sum;
}
