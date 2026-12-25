@group(2) @binding(23) var screen_t: texture_2d<f32>;

const OFF_PLANE: f32 = 32.0;
const LEAST_SHARE: f32 = 0.1;
const PROBE_PIXELS: u32 = 4096u;

fn probe_pixel(tile: vec2<i32>) -> vec2<i32> {
    let within = vec2<u32>(traced.screen.z & 0xffffu, traced.screen.z >> 16u);
    let last = vec2<i32>(textureDimensions(depth_t)) - 1;
    return min(tile * i32(traced.screen.x) + vec2<i32>(within), last);
}

fn probe_ray(h: u32, k: u32) -> vec2<f32> {
    let u = k * RAY_STEP + h * PIXEL_SHIFT + traced.screen.w * FRAME_SHIFT + vec2<u32>(0x80000000u);
    return vec2<f32>(u >> vec2<u32>(8u)) / 16777216.0;
}

@fragment
fn screen_probes_fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    let tile = vec2<i32>(pos.xy);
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
    let second = (traced.counts.z & SECOND_BOUNCE) != 0u;
    let tbn = basis(at.n);
    var sum = vec3<f32>(0.0);
    for (var i = 0u; i < count; i++) {
        hit_h = h + i * PROBE_PIXELS;
        let dir = tbn * cosine_dir(probe_ray(h, first + i));
        sum += radiance(at.origin, dir, second, bounced(arrived, at.origin, -at.to_eye, dir, false, foot, 1.0));
    }
    var light = sum / f32(max(count, 1u));
    if traced.planted.y != 0u {
        let before = textureLoad(screen_t, tile, 0);
        light = select(light, 0.5 * (light + before.rgb), before.w > 0.5);
    }
    return vec4<f32>(light, 1.0);
}

fn probed_light(px: vec2<i32>, at: Place) -> vec4<f32> {
    let size = f32(traced.screen.x);
    let within = vec2<f32>(probe_pixel(vec2<i32>(0)));
    let u = (vec2<f32>(px) - within) / size;
    let first = vec2<i32>(floor(u));
    let part = u - floor(u);
    let last = vec2<i32>(textureDimensions(screen_t)) - 1;
    var sum = vec3<f32>(0.0);
    var total = 0.0;
    for (var k = 0; k < 4; k++) {
        let d = vec2<i32>(k & 1, k >> 1u);
        let tile = clamp(first + d, vec2<i32>(0), last);
        let light = textureLoad(screen_t, tile, 0);
        if light.w < 0.5 {
            continue;
        }
        let there = place_at(probe_pixel(tile));
        let away = there.p - at.p;
        let off = dot(at.n, away) / max(length(away), 1e-6);
        let near = select(1.0 - part, part, d == vec2<i32>(1));
        let facing = max(dot(at.n, there.n), 0.0);
        let w = near.x * near.y * exp(-OFF_PLANE * off * off) * pow(facing, 8.0);
        sum += w * light.rgb;
        total += w;
    }
    if total < LEAST_SHARE {
        return vec4<f32>(0.0);
    }
    return vec4<f32>(sum / total, 1.0);
}
