@group(2) @binding(24) var probes_out: texture_storage_2d<rgba16float, write>;

const PROBE_PIXELS: u32 = 4096u;

fn probe_ray(h: u32, k: u32) -> vec2<f32> {
    let u = k * RAY_STEP + h * PIXEL_SHIFT + traced.screen.w * FRAME_SHIFT + vec2<u32>(0x80000000u);
    return vec2<f32>(u >> vec2<u32>(8u)) / 16777216.0;
}

@compute @workgroup_size(8, 8)
fn screen_probes_cs(@builtin(global_invocation_id) id: vec3<u32>) {
    if all(id.xy < textureDimensions(probes_out)) {
        textureStore(probes_out, id.xy, gather(vec2<i32>(id.xy)));
    }
}

fn gather(tile: vec2<i32>) -> vec4<f32> {
    let px = probe_pixel(tile);
    let at = place_at(px);
    if !at.seen {
        return vec4<f32>(0.0);
    }
    hit_starts(vec2<f32>(px) + 0.5);
    let arrived = at_pixel(at.to_eye);
    let foot = footprint(arrived, length(rays.eye.xyz - at.p));
    let h = hilbert(vec2<u32>(tile));
    let count = traced.screen.y;
    let first = (rays.counts.x + traced.counts.w) * count;
    let most = bounces();
    let tbn = basis(at.n);
    var sum = vec3<f32>(0.0);
    for (var i = 0u; i < count; i++) {
        hit_h = h + i * PROBE_PIXELS;
        let dir = tbn * cosine_dir(probe_ray(h, first + i));
        let ray = bounced(arrived, at.origin, -at.to_eye, dir, false, foot, 1.0);
        sum += light_along(at.origin, dir, first + i, ray, most, most == 2u);
    }
    var light = sum / f32(max(count, 1u));
    if traced.planted.y != 0u {
        let before = textureLoad(screen_t, tile, 0);
        light = select(light, 0.5 * (light + before.rgb), before.w > 0.5);
    }
    return vec4<f32>(light, 1.0);
}
