fn schlick(f0: vec3<f32>, f90: f32, c: f32) -> vec3<f32> {
    let m = clamp(1.0 - c, 0.0, 1.0);
    let m2 = m * m;
    return f0 + (vec3<f32>(f90) - f0) * (m2 * m2 * m);
}

fn diffuse_kept(sent: vec3<f32>, into: vec3<f32>, mean: vec3<f32>) -> vec3<f32> {
    return (1.0 - sent) * (1.0 - into) / max(1.0 - mean, vec3<f32>(1e-6));
}

fn metal_restored(base: vec3<f32>, ab: vec2<f32>, mean: f32) -> vec3<f32> {
    let average = min(base + (1.0 - base) / 21.0, vec3<f32>(1.0));
    let bounced = average * average * mean / (1.0 - average * (1.0 - mean));
    return 1.0 + bounced * (1.0 - ab.x - ab.y) / max(base * ab.x + ab.y, vec3<f32>(1e-4));
}
