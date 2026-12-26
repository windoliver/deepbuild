fn max3(c: vec3<f32>) -> f32 {
    return max(c.r, max(c.g, c.b));
}

fn sheen_d(nh: f32, a: f32) -> f32 {
    let inv = 1.0 / a;
    let sin2 = max(1.0 - nh * nh, 1e-7);
    return (2.0 + inv) * pow(sin2, 0.5 * inv) / (2.0 * PI);
}

fn sheen_l(x: f32, a: f32) -> f32 {
    let t = (1.0 - a) * (1.0 - a);
    let p = mix(21.5473, 25.3245, t);
    let q = mix(3.82987, 3.32435, t);
    let r = mix(0.19823, 0.16801, t);
    let u = mix(-1.97760, -1.27393, t);
    let w = mix(-4.32054, -4.85967, t);
    return p / (1.0 + q * pow(max(x, 0.0), r)) + u * x + w;
}

fn sheen_lambda(c: f32, a: f32, l5: f32) -> f32 {
    let low = c < 0.5;
    let at = sheen_l(select(1.0 - c, c, low), a);
    return exp(select(2.0 * l5 - at, at, low));
}

fn sheen_v(nv: f32, nl: f32, a: f32) -> f32 {
    let l5 = sheen_l(0.5, a);
    return clamp(1.0 / ((1.0 + sheen_lambda(nv, a, l5) + sheen_lambda(nl, a, l5)) * 4.0 * nv * nl), 0.0, 1.0);
}
