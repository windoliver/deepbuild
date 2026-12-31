struct SmokeVolume {
    center: vec4<f32>,
    ax: vec4<f32>,
    ay: vec4<f32>,
    az: vec4<f32>,
    dims: vec4<f32>,
    albedo: vec4<f32>,
    phase: vec4<f32>,
};

@group(2) @binding(35) var<uniform> smoke_volume: SmokeVolume;
@group(2) @binding(36) var smoke_grid: texture_3d<f32>;
@group(2) @binding(37) var smoke_bricks: texture_3d<u32>;
@group(2) @binding(38) var<storage, read_write> smoke_steps: array<atomic<u32>, 2>;

const SMOKE_LIGHT_STEPS: u32 = 12u;
const SMOKE_SKY_STEPS: u32 = 6u;
const SMOKE_BRICK_SIDE: i32 = 8;
const SMOKE_FIRST_SLOT: u32 = 2u;

fn smoke_is_sparse() -> bool {
    return smoke_volume.dims.w > 0.5;
}

fn smoke_voxel(at: vec3<i32>) -> f32 {
    if !smoke_is_sparse() {
        return textureLoad(smoke_grid, at, 0).r;
    }
    let held = textureLoad(smoke_bricks, at / SMOKE_BRICK_SIDE, 0).r;
    if held < SMOKE_FIRST_SLOT {
        return 0.0;
    }
    let slot = held - SMOKE_FIRST_SLOT;
    let wide = textureDimensions(smoke_grid) / u32(SMOKE_BRICK_SIDE);
    let brick = vec3<u32>(slot % wide.x, (slot / wide.x) % wide.y, slot / (wide.x * wide.y));
    return textureLoad(smoke_grid, vec3<i32>(brick) * SMOKE_BRICK_SIDE + at % SMOKE_BRICK_SIDE, 0).r;
}

fn smoke_empty_steps(lp: vec3<f32>, ld: vec3<f32>, step: f32, left: u32) -> u32 {
    if !smoke_is_sparse() || any(abs(lp) > vec3<f32>(1.0)) {
        return 0u;
    }
    let across = smoke_volume.dims.xyz / f32(SMOKE_BRICK_SIDE);
    let at = (0.5 * lp + 0.5) * across;
    let last = vec3<i32>(textureDimensions(smoke_bricks)) - vec3<i32>(1);
    let cell = clamp(vec3<i32>(floor(at)), vec3<i32>(0), last);
    if textureLoad(smoke_bricks, cell, 0).r != 0u {
        return 0u;
    }
    let along = 0.5 * ld * across;
    var leaves = f32(left) * step;
    for (var k = 0; k < 3; k++) {
        if along[k] != 0.0 {
            let face = f32(cell[k]) + select(0.0, 1.0, along[k] > 0.0);
            leaves = min(leaves, (face - at[k]) / along[k]);
        }
    }
    return clamp(u32(ceil(max(leaves, 0.0) / step)), 1u, left);
}

fn smoke_sigma(lp: vec3<f32>) -> f32 {
    if any(abs(lp) > vec3<f32>(1.0)) {
        return 0.0;
    }
    let dims = smoke_volume.dims.xyz;
    let g = (0.5 * lp + 0.5) * dims - 0.5;
    let base = vec3<i32>(floor(g));
    let f = g - floor(g);
    let top = vec3<i32>(dims) - vec3<i32>(1);
    var v = array<f32, 8>();
    for (var k = 0; k < 8; k++) {
        let o = vec3<i32>(k & 1, (k >> 1) & 1, (k >> 2) & 1);
        v[k] = smoke_voxel(clamp(base + o, vec3<i32>(0), top));
    }
    let x0 = mix(mix(v[0], v[1], f.x), mix(v[2], v[3], f.x), f.y);
    let x1 = mix(mix(v[4], v[5], f.x), mix(v[6], v[7], f.x), f.y);
    return mix(x0, x1, f.z) * smoke_volume.albedo.w;
}

fn smoke_local(r: vec3<f32>) -> vec3<f32> {
    let s = smoke_volume;
    return vec3<f32>(dot(r, s.ax.xyz) / s.ax.w, dot(r, s.ay.xyz) / s.ay.w, dot(r, s.az.xyz) / s.az.w);
}

fn smoke_span(lo: vec3<f32>, ld: vec3<f32>) -> vec2<f32> {
    var t0 = -1e30;
    var t1 = 1e30;
    for (var k = 0; k < 3; k++) {
        if abs(ld[k]) < 1e-12 {
            if abs(lo[k]) > 1.0 {
                return vec2<f32>(1.0, -1.0);
            }
            continue;
        }
        let a = (-1.0 - lo[k]) / ld[k];
        let b = (1.0 - lo[k]) / ld[k];
        t0 = max(t0, min(a, b));
        t1 = min(t1, max(a, b));
    }
    return vec2<f32>(t0, t1);
}

fn smoke_through(lp: vec3<f32>, l: vec3<f32>, reach: f32, steps: u32) -> f32 {
    let ld = smoke_local(l);
    let step = max(min(smoke_span(lp, ld).y, reach), 0.0) / f32(steps);
    if step <= 0.0 {
        return 1.0;
    }
    var tau = 0.0;
    for (var i = 0u; i < steps; i++) {
        let at = lp + ld * ((f32(i) + 0.5) * step);
        let empty = smoke_empty_steps(at, ld, step, steps - i);
        if empty > 0u {
            i += empty - 1u;
            continue;
        }
        tau += smoke_sigma(at) * step;
    }
    return exp(-tau);
}

fn smoke_lit(p: vec3<f32>, lp: vec3<f32>, pa: vec3<f32>, pb: vec3<f32>, dir: vec3<f32>) -> vec3<f32> {
    var sum = vec3<f32>(0.0);
    for (var k = 0u; k < lights.count.x; k++) {
        let li = lights.items[k];
        let a = arriving_from(li, p, vec3<f32>(0.0));
        if all(a.e <= vec3<f32>(0.0)) {
            continue;
        }
        var reach = 1e30;
        if li.pos.w > 0.5 {
            reach = distance(li.pos.xyz, p);
        }
        let share = froxel_seen(k, p, pa, pb) * shaft_phase(smoke_volume.phase.x, dot(dir, a.l));
        if share > 0.0 {
            sum += a.e * (share * smoke_through(lp, a.l, reach, SMOKE_LIGHT_STEPS));
        }
    }
    var above = frame.sky_top.rgb * frame.sky_top.w;
    var below = frame.sky_low.rgb * frame.sky_top.w;
    if env.k.x > 0.0 {
        above = env_irradiance(vec3<f32>(0.0, 1.0, 0.0)) * env.k.z;
        below = env_irradiance(vec3<f32>(0.0, -1.0, 0.0)) * env.k.z;
    }
    let up = vec3<f32>(0.0, 1.0, 0.0);
    return sum + 0.5 * (above * smoke_through(lp, up, 1e30, SMOKE_SKY_STEPS) + below * smoke_through(lp, -up, 1e30, SMOKE_SKY_STEPS));
}

@fragment
fn smoke_volume_fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    let at = vec2<i32>(floor(pos.xy));
    let ndc = vec2<f32>(pos.x / frame.viewport.x * 2.0 - 1.0, 1.0 - pos.y / frame.viewport.y * 2.0);
    let near = volume_ray_point(ndc, 1.0 - frame.px.w);
    let dir = normalize(volume_ray_point(ndc, mix(1.0 - frame.px.w, frame.px.w, 0.5)) - near);
    let o = select(near, frame.eye.xyz, frame.viewport.w > 0.5);
    let z = textureLoad(volume_depth, at, 0);
    var reach = 1e30;
    if z != frame.px.w {
        reach = distance(o, volume_ray_point(ndc, z));
    }
    let lo = smoke_local(o - smoke_volume.center.xyz);
    let ld = smoke_local(dir);
    let span = smoke_span(lo, ld);
    let t0 = max(span.x, 0.0);
    let t1 = min(span.y, reach);
    if t1 <= t0 {
        return vec4<f32>(0.0, 0.0, 0.0, 1.0);
    }
    let steps = max(u32(smoke_volume.center.w + 0.5), 1u);
    let step = (t1 - t0) / f32(steps);
    let offset = volume_hash(u32(at.x), u32(at.y), 0u, 0x5a0eu);
    let uv = pos.xy / frame.viewport.xy;
    var color = vec3<f32>(0.0);
    var keep = 1.0;
    var read = 0u;
    var skipped = 0u;
    for (var i = 0u; i < steps; i++) {
        let a = t0 + f32(i) * step;
        let t = a + offset * step;
        let lp = lo + ld * t;
        let empty = smoke_empty_steps(lp, ld, step, steps - i);
        if empty > 0u {
            skipped += empty;
            i += empty - 1u;
            continue;
        }
        read += 1u;
        let tau = smoke_sigma(lp) * step;
        if tau <= 0.0 {
            continue;
        }
        let p = o + dir * t;
        var light = smoke_volume.albedo.rgb * smoke_lit(p, lp, o + dir * a, o + dir * (a + step), dir);
        if froxels_on() {
            let front = froxel_lookup(uv, froxel_depth(p));
            light = light * front.a + front.rgb;
        }
        let through = exp(-tau);
        color += keep * (1.0 - through) * light;
        keep *= through;
        if keep < 1e-5 {
            break;
        }
    }
    if smoke_volume.phase.y > 0.5 {
        atomicAdd(&smoke_steps[0], read);
        atomicAdd(&smoke_steps[1], skipped);
    }
    return vec4<f32>(color, keep);
}
