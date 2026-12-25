fn mapping() -> f32 {
    return f32(params.tile.z);
}

fn straightened(at: vec2<f32>) -> vec2<f32> {
    if params.tile.z == 0u {
        return at;
    }
    return lens_off(at, vec2<f32>(params.size.xy), params.pick.z, mapping());
}

fn on_disk(d: vec3<f32>, lens: vec2<f32>) -> vec3<f32> {
    let disk = concentric(lens) * params.forward.w;
    let across = d - params.forward.xyz * dot(d, params.forward.xyz);
    let s = length(across);
    if params.tile.z == 0u || s < 1e-4 {
        return params.right.xyz * disk.x + params.up.xyz * disk.y;
    }
    let c = max(dot(d, params.forward.xyz), 1e-6);
    let stretch = lens_stretch(vec2<f32>(s / c, 0.0), mapping());
    let outward = (across / s) * c - params.forward.xyz * s;
    let around = cross(d, outward);
    return outward * disk.x * c * c / stretch.x + around * disk.y * c / stretch.y;
}
