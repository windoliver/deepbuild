const FOCUS_ALONG_RAY: u32 = 4u;

fn mapped() -> bool {
    return params.tile.w != 0u;
}

fn mapping() -> f32 {
    return f32(params.tile.w & 3u);
}

fn focused(d: vec3<f32>) -> f32 {
    if (params.tile.w & FOCUS_ALONG_RAY) != 0u {
        return params.right.w;
    }
    return params.right.w / max(dot(d, params.forward.xyz), 1e-6);
}

fn stretched(d: vec3<f32>) -> f32 {
    if !mapped() {
        return 1.0;
    }
    let c = max(dot(d, params.forward.xyz), 1e-6);
    return lens_stretch(vec2<f32>(sqrt(max(1.0 - c * c, 0.0)) / c, 0.0), mapping()).y;
}

fn straightened(at: vec2<f32>) -> vec2<f32> {
    if !mapped() {
        return at;
    }
    return lens_off(at, vec2<f32>(params.size.xy), params.pick.z, mapping());
}

fn on_disk(d: vec3<f32>, lens: vec2<f32>) -> vec3<f32> {
    let disk = concentric(lens) * params.forward.w;
    let across = d - params.forward.xyz * dot(d, params.forward.xyz);
    let s = length(across);
    if !mapped() || s < 1e-4 {
        return params.right.xyz * disk.x + params.up.xyz * disk.y;
    }
    let c = max(dot(d, params.forward.xyz), 1e-6);
    let stretch = lens_stretch(vec2<f32>(s / c, 0.0), mapping());
    let outward = (across / s) * c - params.forward.xyz * s;
    let around = cross(d, outward);
    return outward * disk.x * c * c / stretch.x + around * disk.y * c / stretch.y;
}
