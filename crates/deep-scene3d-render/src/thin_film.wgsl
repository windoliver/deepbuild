fn sensitivity(opd: f32, shift: vec3<f32>) -> vec3<f32> {
    let phase = 2.0 * PI * opd * 1.0e-9;
    let val = vec3<f32>(5.4856e-13, 4.4201e-13, 5.2481e-13);
    let pos = vec3<f32>(1.6810e+06, 1.7953e+06, 2.2084e+06);
    let vr = vec3<f32>(4.3278e+09, 9.3046e+09, 6.6121e+09);
    var xyz = val * sqrt(2.0 * PI * vr) * cos(pos * phase + shift) * exp(-phase * phase * vr);
    xyz.x += 9.7470e-14 * sqrt(2.0 * PI * 4.5282e+09) * cos(2.2399e+06 * phase + shift.x)
        * exp(-4.5282e+09 * phase * phase);
    xyz = xyz / 1.0685e-7;
    return vec3<f32>(
        3.2404542 * xyz.x - 1.5371385 * xyz.y - 0.4985314 * xyz.z,
        -0.9692660 * xyz.x + 1.8760108 * xyz.y + 0.0415560 * xyz.z,
        0.0556434 * xyz.x - 0.2040259 * xyz.y + 1.0572252 * xyz.z,
    );
}

fn film_passes(reflected: vec3<f32>) -> f32 {
    return max(1.0 - max3(reflected), 0.0);
}

fn iridescence(film_ior0: f32, c1: f32, nm: f32, f0: vec3<f32>) -> vec3<f32> {
    let film_ior = mix(1.0, film_ior0, smoothstep(0.0, 0.03, nm));
    let sin2 = (1.0 / film_ior) * (1.0 / film_ior) * (1.0 - c1 * c1);
    let cos2sq = 1.0 - sin2;
    if cos2sq < 0.0 {
        return vec3<f32>(1.0);
    }
    let c2 = sqrt(cos2sq);
    let r0 = ior_to_f0(film_ior, 1.0);
    let r12 = r0 + (1.0 - r0) * pow(1.0 - c1, 5.0);
    let t121 = 1.0 - r12;
    let phi12 = select(0.0, PI, film_ior < 1.0);
    let phi21 = PI - phi12;
    let sf0 = sqrt(clamp(f0, vec3<f32>(0.0), vec3<f32>(0.9999)));
    let base_ior = (1.0 + sf0) / (1.0 - sf0);
    let rb = (base_ior - film_ior) / (base_ior + film_ior);
    let r1 = rb * rb;
    let r23 = r1 + (1.0 - r1) * pow(1.0 - c2, 5.0);
    let phi23 = select(vec3<f32>(0.0), vec3<f32>(PI), base_ior < vec3<f32>(film_ior));
    let opd = 2.0 * film_ior * nm * c2;
    let phi = vec3<f32>(phi21) + phi23;
    let r123 = clamp(r12 * r23, vec3<f32>(1e-5), vec3<f32>(0.9999));
    let rr = sqrt(r123);
    let rs = t121 * t121 * r23 / (1.0 - r123);
    var out = r12 + rs;
    var cm = rs - t121;
    for (var m = 1; m <= 2; m++) {
        cm = cm * rr;
        out += cm * 2.0 * sensitivity(f32(m) * opd, f32(m) * phi);
    }
    return max(out, vec3<f32>(0.0));
}
