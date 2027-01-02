fn ray_seen(pos: vec4<f32>, slot: u32) -> f32 {
    return -1.0;
}

fn ray_tint(pos: vec4<f32>, slot: u32) -> vec3<f32> {
    return vec3<f32>(1.0);
}

fn ray_lit(lit: ptr<function, f32>, tint: ptr<function, vec3<f32>>, pos: vec4<f32>, ray: u32, receives: bool) {}

fn traced_along(in: MeshOut, r: vec3<f32>, rough: f32, rest: vec3<f32>) -> vec3<f32> {
    return probe_radiance(in.world, r, rough, rest, in.mask.w);
}

fn gathered(in: MeshOut) -> vec4<f32> {
    return vec4<f32>(0.0);
}

@group(2) @binding(7) var sdf_t: texture_2d<f32>;

fn sdf_open(pos: vec2<f32>) -> f32 {
    if at_hit {
        return 1.0;
    }
    let dims = vec2<i32>(textureDimensions(sdf_t));
    let px = vec2<i32>(pos);
    if any(px >= dims) {
        return 1.0;
    }
    let centre = textureLoad(sdf_t, px, 0);
    if centre.w <= 0.5 {
        return 1.0;
    }
    var sum = 0.0;
    var weight = 0.0;
    for (var j = -2; j < 2; j++) {
        for (var i = -2; i < 2; i++) {
            let q = px + vec2<i32>(i, j);
            if any(q < vec2<i32>(0)) || any(q >= dims) {
                continue;
            }
            let t = textureLoad(sdf_t, q, 0);
            if t.w > 0.5 && abs(t.g - centre.g) <= 0.02 * centre.g {
                sum += t.r;
                weight += 1.0;
            }
        }
    }
    return select(centre.r, sum / weight, weight > 0.0);
}

fn traced_tint(in: MeshOut, s: Surface) -> Surface {
    return s;
}
