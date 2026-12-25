@group(2) @binding(23) var screen_t: texture_2d<f32>;

const OFF_PLANE: f32 = 32.0;
const LEAST_SHARE: f32 = 0.1;
const LEAST_WEIGHT: f32 = 0.01;
const RISE: f32 = 0.25;

fn probe_pixel(tile: vec2<i32>) -> vec2<i32> {
    let within = vec2<u32>(traced.screen.z & 0xffffu, traced.screen.z >> 16u);
    let last = vec2<i32>(textureDimensions(depth_t)) - 1;
    return min(tile * i32(traced.screen.x) + vec2<i32>(within), last);
}

fn clear_between(a: Place, b: Place) -> bool {
    let rise = RISE * length(b.p - a.p);
    let start = a.origin + a.n * rise;
    let way = b.origin + b.n * rise - start;
    let far = max(length(way), 1e-6);
    return !trace(start, way / far, far, AO_MASK).blocked;
}

fn probed_light(px: vec2<i32>, at: Place) -> vec4<f32> {
    let size = f32(traced.screen.x);
    let within = vec2<f32>(probe_pixel(vec2<i32>(0)));
    let shift = ray_pattern(hit_h, rays.counts.x + traced.counts.w, 14u) - 0.5;
    let u = (vec2<f32>(px) - within) / size + shift;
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
        if w < LEAST_WEIGHT || !clear_between(at, there) {
            continue;
        }
        sum += w * light.rgb;
        total += w;
    }
    if total < LEAST_SHARE {
        return vec4<f32>(0.0);
    }
    return vec4<f32>(sum / total, 1.0);
}
