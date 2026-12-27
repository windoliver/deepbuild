struct FogVolume {
    center: vec4<f32>,
    ax: vec4<f32>,
    ay: vec4<f32>,
    az: vec4<f32>,
    albedo: vec4<f32>,
    emission: vec4<f32>,
    noise: vec4<f32>,
    phase: vec4<f32>,
};

struct Volumes {
    grid: vec4<f32>,
    opts: vec4<u32>,
    sky: vec4<f32>,
    fogs: array<FogVolume, 16>,
    cloud: array<vec4<f32>, 4>,
    origin: vec4<f32>,
};

@group(2) @binding(30) var<uniform> volumes: Volumes;
@group(2) @binding(31) var volume_depth: texture_depth_2d;
@group(2) @binding(32) var volume_cloud: texture_2d<f32>;

const FROXEL_PIECES: u32 = 8u;
const FROXEL_PIECE_SPREAD: f32 = 1.0 / (12.0 * f32(FROXEL_PIECES * FROXEL_PIECES));
const FROXEL_NEAREST_CELL: u32 = 1u;
const FROXEL_NEAREST_SLICE: u32 = 2u;
const CLOUD_SUN_STEPS: u32 = 6u;

struct FroxelOut {
    @location(0) cells: vec4<f32>,
    @location(1) moments: vec4<f32>,
};

struct VolumeOut {
    @location(0) shafts: vec4<f32>,
    @location(1) fog: vec4<f32>,
    @location(2) added: vec4<f32>,
};

fn volume_hash(a: u32, b: u32, c: u32, d: u32) -> f32 {
    var h = (a * 0x9e3779b1u) ^ (b * 0x85ebca77u) ^ (c * 0xc2b2ae3du) ^ (d * 0x27d4eb2fu) ^ 0x165667b1u;
    h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
    h = (h ^ (h >> 12u)) * 0x297a2d39u;
    h = h ^ (h >> 15u);
    return f32(h >> 8u) / 16777216.0;
}

fn volume_noise(p: vec3<f32>, seed: u32) -> f32 {
    let i = vec3<i32>(floor(p));
    let f = p - floor(p);
    let w = f * f * (3.0 - 2.0 * f);
    let c000 = hash3(i, seed);
    let c100 = hash3(i + vec3<i32>(1, 0, 0), seed);
    let c010 = hash3(i + vec3<i32>(0, 1, 0), seed);
    let c110 = hash3(i + vec3<i32>(1, 1, 0), seed);
    let c001 = hash3(i + vec3<i32>(0, 0, 1), seed);
    let c101 = hash3(i + vec3<i32>(1, 0, 1), seed);
    let c011 = hash3(i + vec3<i32>(0, 1, 1), seed);
    let c111 = hash3(i + vec3<i32>(1, 1, 1), seed);
    let x0 = mix(mix(c000, c100, w.x), mix(c010, c110, w.x), w.y);
    let x1 = mix(mix(c001, c101, w.x), mix(c011, c111, w.x), w.y);
    return mix(x0, x1, w.z);
}

fn volume_fbm(p: vec3<f32>, seed: u32) -> f32 {
    return 0.5714 * volume_noise(p, seed) + 0.2857 * volume_noise(p * 2.03, seed + 1u) + 0.1429 * volume_noise(p * 4.01, seed + 2u);
}

fn froxel_texel(k: i32, c: vec2<i32>, band: i32) -> vec4<f32> {
    let cols = i32(env.froxel_at.x);
    let cells = vec2<i32>(env.froxel.xy);
    let rows = (i32(env.froxel.z) + cols - 1) / cols;
    let tile = vec2<i32>(k % cols, k / cols + band * rows);
    return textureLoad(air, tile * cells + c + vec2<i32>(0, i32(env.froxel_at.y)), 0, 0);
}

fn froxel_between(k: i32, uv: vec2<f32>, band: i32) -> vec4<f32> {
    let cells = env.froxel.xy;
    let top = vec2<i32>(cells) - vec2<i32>(1);
    let p = clamp(uv * cells - 0.5, vec2<f32>(0.0), cells - 1.0);
    let p0 = vec2<i32>(floor(p));
    let p1 = min(p0 + vec2<i32>(1), top);
    let f = p - floor(p);
    let a = mix(froxel_texel(k, p0, band), froxel_texel(k, vec2<i32>(p1.x, p0.y), band), f.x);
    let b = mix(froxel_texel(k, vec2<i32>(p0.x, p1.y), band), froxel_texel(k, p1, band), f.x);
    return mix(a, b, f.y);
}

fn froxel_slice(k: i32, uv: vec2<f32>) -> vec4<f32> {
    if k < 0 {
        return vec4<f32>(0.0, 0.0, 0.0, 1.0);
    }
    if (u32(env.froxel_at.z) & FROXEL_NEAREST_CELL) != 0u {
        let cells = env.froxel.xy;
        return froxel_texel(k, clamp(vec2<i32>(floor(uv * cells)), vec2<i32>(0), vec2<i32>(cells) - vec2<i32>(1)), 0);
    }
    return froxel_between(k, uv, 0);
}

fn froxel_edge(k: f32) -> f32 {
    let even = env.froxel_span.y;
    let grown = select(1.0, exp2((k - even) * env.froxel_span.z), k > even);
    return env.froxel_span.x + min(k, even) * (env.froxel.w / even) * grown;
}

fn froxel_place(depth: f32) -> f32 {
    let even = env.froxel_span.y;
    let d = depth - env.froxel_span.x;
    if d <= env.froxel.w || env.froxel_span.z < 1e-4 {
        return d * even / env.froxel.w - 1.0;
    }
    let k = even + floor(log2(d / env.froxel.w) / env.froxel_span.z);
    let edge = froxel_edge(k);
    return k - 1.0 + (depth - edge) / (froxel_edge(k + 1.0) - edge);
}

fn froxel_lookup(uv: vec2<f32>, depth: f32) -> vec4<f32> {
    let slices = env.froxel.z;
    let w = clamp(froxel_place(depth), -1.0, slices - 1.0);
    if (u32(env.froxel_at.z) & (FROXEL_NEAREST_CELL | FROXEL_NEAREST_SLICE)) != 0u {
        return froxel_slice(i32(round(w)), uv);
    }
    let k = i32(floor(w));
    let own = min(k + 1, i32(slices) - 1);
    let p1 = froxel_slice(k, uv);
    let p2 = froxel_slice(own, uv);
    let m = froxel_between(own, uv, 1);
    let t = w - floor(w);
    var light = froxel_spread(0.5, 0.5, t);
    if m.z > 1e-20 {
        let centre = m.x / m.z;
        light = froxel_spread(centre, sqrt(3.0 * max(m.y / m.z - centre * centre, 0.0)), t);
    }
    let fog = froxel_spread(m.w, 0.5, t);
    return p1 + (p2 - p1) * vec4<f32>(light, light, light, fog);
}

fn froxel_spread(centre: f32, half: f32, t: f32) -> f32 {
    let c = clamp(centre, 0.0, 1.0);
    let h = min(half, min(c, 1.0 - c));
    if h < 1e-4 {
        return select(0.0, 1.0, t >= c);
    }
    return clamp((t - c + h) / (2.0 * h), 0.0, 1.0);
}

fn froxel_depth(world: vec3<f32>) -> f32 {
    return dot(world - frame.eye.xyz, lights.forward.xyz);
}

fn froxel_world(world: vec3<f32>) -> vec4<f32> {
    let clip = frame.clip * vec4<f32>(world, 1.0);
    let ndc = clip.xy / max(clip.w, 1e-6);
    let uv = vec2<f32>(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
    return froxel_lookup(uv, froxel_depth(world));
}

fn froxel_far(px: vec2<f32>) -> vec4<f32> {
    return froxel_slice(i32(env.froxel.z) - 1, px / frame.viewport.xy);
}

fn froxels_on() -> bool {
    return env.froxel_at.w > 0.5;
}

fn volume_ray_point(ndc: vec2<f32>, z: f32) -> vec3<f32> {
    let w = frame.inverse_clip * vec4<f32>(ndc, z, 1.0);
    return w.xyz / w.w;
}

fn volume_span(v: FogVolume, o: vec3<f32>, d: vec3<f32>) -> vec2<f32> {
    let shape = v.center.w;
    if shape > 1.5 {
        return vec2<f32>(-1e30, 1e30);
    }
    let r = o - v.center.xyz;
    let lo = vec3<f32>(dot(r, v.ax.xyz) / v.ax.w, dot(r, v.ay.xyz) / v.ay.w, dot(r, v.az.xyz) / v.az.w);
    let ld = vec3<f32>(dot(d, v.ax.xyz) / v.ax.w, dot(d, v.ay.xyz) / v.ay.w, dot(d, v.az.xyz) / v.az.w);
    if shape > 0.5 {
        let a = dot(ld, ld);
        let b = dot(lo, ld);
        let c = dot(lo, lo) - 1.0;
        let disc = b * b - a * c;
        if disc <= 0.0 || a <= 0.0 {
            return vec2<f32>(1.0, -1.0);
        }
        let s = sqrt(disc);
        return vec2<f32>((-b - s) / a, (-b + s) / a);
    }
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

fn volume_density(v: FogVolume, p: vec3<f32>) -> f32 {
    var sigma = v.albedo.w;
    let shape = v.center.w;
    let edge = v.emission.w;
    if shape < 1.5 && edge > 0.0 {
        let r = p - v.center.xyz;
        let q = vec3<f32>(dot(r, v.ax.xyz) / v.ax.w, dot(r, v.ay.xyz) / v.ay.w, dot(r, v.az.xyz) / v.az.w);
        let reach = select(max(abs(q.x), max(abs(q.y), abs(q.z))), length(q), shape > 0.5);
        sigma *= smoothstep(0.0, 1.0, clamp((1.0 - reach) / edge, 0.0, 1.0));
    }
    if v.noise.y > 0.0 {
        let at = (p + volumes.origin.xyz) / v.noise.x + vec3<f32>(v.noise.w / v.noise.x, 0.0, 0.0);
        sigma *= 1.0 - v.noise.y + v.noise.y * volume_fbm(at, u32(v.noise.z));
    }
    return sigma;
}

fn volume_chord(o: vec3<f32>, d: vec3<f32>, reach: f32) -> f32 {
    var tau = 0.0;
    for (var i = 0u; i < volumes.opts.y; i++) {
        let v = volumes.fogs[i];
        if v.center.w > 1.5 {
            continue;
        }
        let s = volume_span(v, o, d);
        tau += v.albedo.w * max(min(s.y, reach) - max(s.x, 0.0), 0.0);
    }
    return tau;
}

fn froxel_held(m: texture_depth_2d_array, uv: vec2<f32>, size: f32, origin: vec2<i32>, layer: i32) -> f32 {
    let at = uv * size - 0.5;
    let base = vec2<i32>(floor(at));
    let f = at - floor(at);
    let last = vec2<i32>(i32(size) - 1);
    let d00 = textureLoad(m, origin + clamp(base, vec2<i32>(0), last), layer, 0);
    let d10 = textureLoad(m, origin + clamp(base + vec2<i32>(1, 0), vec2<i32>(0), last), layer, 0);
    let d01 = textureLoad(m, origin + clamp(base + vec2<i32>(0, 1), vec2<i32>(0), last), layer, 0);
    let d11 = textureLoad(m, origin + clamp(base + vec2<i32>(1, 1), vec2<i32>(0), last), layer, 0);
    return mix(mix(d00, d10, f.x), mix(d01, d11, f.x), f.y);
}

fn froxel_share(held: f32, za: f32, zb: f32) -> f32 {
    let lo = min(za, zb);
    let hi = max(za, zb);
    if hi - lo < 1e-7 {
        return select(0.0, 1.0, lo <= held);
    }
    return clamp((held - lo) / (hi - lo), 0.0, 1.0);
}

fn froxel_seen(k: u32, p: vec3<f32>, pa: vec3<f32>, pb: vec3<f32>) -> f32 {
    let li = lights.items[k];
    if li.pos.w < 0.5 {
        if lights.count.y != k + 1u {
            return 1.0;
        }
        let d = dot(p - lights.view.xyz, lights.forward.xyz);
        for (var i = 0u; i < lights.count.w; i++) {
            if cascade_holds(i, d, p) {
                let t = cascade_tap(i, p);
                if !inside_cascade(t) {
                    return 1.0;
                }
                let size = f32(textureDimensions(shadow_map).x);
                let held = froxel_held(shadow_map, t.uv, size, vec2<i32>(0), i32(i)) + SUN_BIAS_STEPS * SHADOW_STEP;
                return froxel_share(held, min(cascade_tap(i, pa).z, 1.0), min(cascade_tap(i, pb).z, 1.0));
            }
        }
        return 1.0;
    }
    let slot = u32(li.cone.z + 0.5);
    if slot == 0u {
        return 1.0;
    }
    let l = lights.locals[slot - 1u];
    let t = local_tap(l, p);
    if !inside_map(t) {
        return 1.0;
    }
    var held = 0.0;
    if l.size.z > 0.5 {
        held = froxel_held(local_maps, t.uv, l.size.z, vec2<i32>(tile_origin(l.size.z, u32(t.layer))), 0);
    } else {
        held = froxel_held(local_maps, t.uv, lights.local_size.x, vec2<i32>(0), t.layer);
    }
    return froxel_share(held + LOCAL_BIAS_STEPS * SHADOW_STEP, local_tap(l, pa).z, local_tap(l, pb).z);
}

fn volume_ambient() -> vec3<f32> {
    if env.k.x > 0.0 {
        return 0.5 * (env_irradiance(vec3<f32>(0.0, 1.0, 0.0)) + env_irradiance(vec3<f32>(0.0, -1.0, 0.0))) * env.k.z;
    }
    if frame.sky_top.w > 0.0 {
        return 0.5 * (frame.sky_top.rgb + frame.sky_low.rgb);
    }
    return vec3<f32>(0.0);
}

fn volume_lit(p: vec3<f32>, pa: vec3<f32>, pb: vec3<f32>, dir: vec3<f32>, g: f32) -> vec3<f32> {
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
        let through = exp(-volume_chord(p, a.l, reach));
        sum += a.e * (froxel_seen(k, p, pa, pb) * through * shaft_phase(g, dot(dir, a.l)));
    }
    return sum;
}

fn sky_fog_sigma(t: f32) -> f32 {
    let curve = env.fog.y;
    if curve > 1.5 {
        let near = env.range.x;
        let far = env.range.y;
        if t <= near {
            return 0.0;
        }
        return 1.0 / max(far - t, 1e-3);
    }
    if curve > 0.5 {
        return 2.0 * env.fog.x * env.fog.x * t;
    }
    return env.fog.x;
}

fn height_overlap(o: vec3<f32>, d: vec3<f32>, a: f32, b: f32) -> f32 {
    let top = env.fog.z;
    let ya = o.y + d.y * a;
    let yb = o.y + d.y * b;
    if ya <= top && yb <= top {
        return b - a;
    }
    if ya > top && yb > top {
        return 0.0;
    }
    let cross = a + (top - ya) / (yb - ya) * (b - a);
    return select(b - cross, cross - a, ya <= top);
}

@fragment
fn froxel_light_fs(@builtin(position) pos: vec4<f32>) -> FroxelOut {
    let cells = vec2<u32>(volumes.grid.xy);
    let px = vec2<u32>(floor(pos.xy));
    let tile = px / cells;
    let cell = px % cells;
    let k = tile.y * volumes.opts.z + tile.x;
    let slices = u32(volumes.grid.z);
    if k >= slices {
        return FroxelOut(vec4<f32>(0.0, 0.0, 0.0, 1.0), vec4<f32>(0.0, 0.0, 0.0, 0.5));
    }
    let uv = (vec2<f32>(cell) + 0.5) / volumes.grid.xy;
    let ndc = vec2<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
    let near = volume_ray_point(ndc, 1.0 - frame.px.w);
    let mid = volume_ray_point(ndc, mix(1.0 - frame.px.w, frame.px.w, 0.5));
    let dir = normalize(mid - near);
    let perspective = frame.viewport.w > 0.5;
    let o = select(near, frame.eye.xyz, perspective);
    let forward = lights.forward.xyz;
    let along = max(dot(dir, forward), 1e-4);
    let start = dot(o - frame.eye.xyz, forward);
    let t0 = max((froxel_edge(f32(k)) - start) / along, 0.0);
    let t1 = max((froxel_edge(f32(k + 1u)) - start) / along, 0.0);
    let piece = (t1 - t0) / f32(FROXEL_PIECES);
    let ambient = volume_ambient();
    let sky_albedo = volumes.sky.rgb;
    let g = volumes.sky.w;
    let sky_on = env.low.w > 0.5 && env.froxel_span.w > 0.5;
    var spans: array<vec2<f32>, 16>;
    for (var i = 0u; i < volumes.opts.y; i++) {
        spans[i] = volume_span(volumes.fogs[i], o, dir);
    }
    var scattered = vec3<f32>(0.0);
    var keep = 1.0;
    var moments = vec3<f32>(0.0);
    var fog = vec2<f32>(0.0);
    for (var j = 0u; j < FROXEL_PIECES; j++) {
        let middle = (f32(j) + 0.5) / f32(FROXEL_PIECES);
        let a = t0 + piece * f32(j);
        let b = a + piece;
        let at = a + piece * volume_hash(cell.x + cell.y * 4099u, k, volumes.opts.x, j);
        var tau = 0.0;
        var source = vec3<f32>(0.0);
        if sky_on && start + along * b > 0.0 {
            let p = o + dir * at;
            let sigma = sky_fog_sigma(at) * piece + select(0.0, env.fog.w * height_overlap(o, dir, a, b), env.fog.w > 0.0);
            if sigma > 0.0 {
                tau += sigma;
                source += sigma * sky_albedo * (volume_lit(p, o + dir * a, o + dir * b, dir, g) + ambient);
            }
        }
        for (var i = 0u; i < volumes.opts.y; i++) {
            let s = spans[i];
            let lo = max(a, s.x);
            let hi = min(b, s.y);
            if hi <= lo {
                continue;
            }
            let v = volumes.fogs[i];
            let p = o + dir * clamp(at, lo, hi);
            let sigma = volume_density(v, p) * (hi - lo);
            if sigma > 0.0 {
                tau += sigma;
                source += sigma * (v.albedo.rgb * (volume_lit(p, o + dir * lo, o + dir * hi, dir, v.phase.x) + ambient) + v.emission.rgb);
            }
        }
        if tau > 0.0 {
            let share = select(1.0 - 0.5 * tau, (1.0 - exp(-tau)) / tau, tau > 1e-4);
            let added = keep * source * share;
            let light = added.r + added.g + added.b;
            scattered += added;
            moments += light * vec3<f32>(middle, middle * middle + FROXEL_PIECE_SPREAD, 1.0);
            fog += tau * vec2<f32>(middle, 1.0);
            keep *= exp(-tau);
        }
    }
    return FroxelOut(vec4<f32>(scattered, keep), vec4<f32>(moments, select(0.5, fog.x / fog.y, fog.y > 0.0)));
}

fn cloud_density(p: vec3<f32>) -> f32 {
    let c = volumes.cloud;
    let sigma = c[0].w;
    let coverage = c[0].z;
    if c[1].w < 0.5 {
        return sigma * coverage;
    }
    let h = clamp((p.y - c[0].x) / (c[0].y - c[0].x), 0.0, 1.0);
    let profile = smoothstep(0.0, 0.15, h) * (1.0 - smoothstep(0.6, 1.0, h));
    let w = p + volumes.origin.xyz;
    let at = vec3<f32>(w.x + c[1].z, w.y, w.z) / c[1].x;
    let n = volume_fbm(at, u32(c[1].y)) * profile;
    return sigma * clamp((n - (1.0 - coverage)) / max(coverage, 1e-3), 0.0, 1.0);
}

fn cloud_sun(p: vec3<f32>, l: vec3<f32>) -> f32 {
    let c = volumes.cloud;
    if l.y <= 1e-3 {
        return 0.0;
    }
    let reach = (c[0].y - p.y) / l.y;
    if c[1].w < 0.5 {
        return exp(-c[0].w * c[0].z * reach);
    }
    let step = min(reach, 4.0 * (c[0].y - c[0].x)) / f32(CLOUD_SUN_STEPS);
    var tau = 0.0;
    for (var i = 0u; i < CLOUD_SUN_STEPS; i++) {
        tau += cloud_density(p + l * ((f32(i) + 0.5) * step)) * step;
    }
    return exp(-tau);
}

fn cloud_light(p: vec3<f32>, dir: vec3<f32>) -> vec3<f32> {
    let c = volumes.cloud;
    var sum = vec3<f32>(0.0);
    for (var k = 0u; k < lights.count.x; k++) {
        let li = lights.items[k];
        if li.pos.w > 0.5 {
            continue;
        }
        let a = arriving(li, p, 0u);
        sum += a.e * (cloud_sun(p, a.l) * shaft_phase(c[2].y, dot(dir, a.l)));
    }
    let thick = c[0].w * c[0].z;
    var above = frame.sky_top.rgb * frame.sky_top.w;
    var below = frame.sky_low.rgb * frame.sky_top.w;
    if env.k.x > 0.0 {
        above = env_irradiance(vec3<f32>(0.0, 1.0, 0.0)) * env.k.z;
        below = env_irradiance(vec3<f32>(0.0, -1.0, 0.0)) * env.k.z;
    }
    let up = exp(-thick * max(c[0].y - p.y, 0.0));
    let down = exp(-thick * max(p.y - c[0].x, 0.0));
    return c[3].rgb * (sum + 0.5 * (above * up + below * down));
}

@fragment
fn cloud_march_fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    let c = volumes.cloud;
    let dims = vec2<i32>(textureDimensions(volume_depth));
    let at = min(vec2<i32>(floor(pos.xy) * 2.0), dims - vec2<i32>(1));
    let px = vec2<f32>(at) + 0.5;
    let ndc = vec2<f32>(px.x / frame.viewport.x * 2.0 - 1.0, 1.0 - px.y / frame.viewport.y * 2.0);
    let near = volume_ray_point(ndc, 1.0 - frame.px.w);
    let dir = normalize(volume_ray_point(ndc, mix(1.0 - frame.px.w, frame.px.w, 0.5)) - near);
    let o = select(near, frame.eye.xyz, frame.viewport.w > 0.5);
    let z = textureLoad(volume_depth, at, 0);
    var reach = 1e30;
    if z != frame.px.w {
        reach = distance(o, volume_ray_point(ndc, z));
    }
    var t0 = 0.0;
    var t1 = reach;
    if abs(dir.y) < 1e-6 {
        if o.y < c[0].x || o.y > c[0].y {
            return vec4<f32>(0.0, 0.0, 0.0, 1.0);
        }
    } else {
        let a = (c[0].x - o.y) / dir.y;
        let b = (c[0].y - o.y) / dir.y;
        t0 = max(t0, min(a, b));
        t1 = min(t1, max(a, b));
    }
    if t1 <= t0 {
        return vec4<f32>(0.0, 0.0, 0.0, 1.0);
    }
    let steps = u32(c[2].x + 0.5);
    let step = (t1 - t0) / f32(steps);
    let offset = volume_hash(u32(at.x), u32(at.y), volumes.opts.x, 0x51u);
    var keep = 1.0;
    var scattered = vec3<f32>(0.0);
    for (var i = 0u; i < steps; i++) {
        let p = o + dir * (t0 + (f32(i) + offset) * step);
        let sigma = cloud_density(p);
        if sigma <= 0.0 {
            continue;
        }
        let tau = sigma * step;
        let share = select(1.0 - 0.5 * tau, (1.0 - exp(-tau)) / tau, tau > 1e-4);
        scattered += keep * tau * share * cloud_light(p, dir);
        keep *= exp(-tau);
        if keep < 1e-5 {
            break;
        }
    }
    return vec4<f32>(scattered, keep);
}

fn cloud_at(pos: vec2<f32>) -> vec4<f32> {
    if volumes.opts.w == 0u {
        return vec4<f32>(0.0, 0.0, 0.0, 1.0);
    }
    let dims = vec2<i32>(textureDimensions(volume_cloud));
    let centre = (pos - vec2<f32>(0.5)) * 0.5;
    let base = vec2<i32>(floor(centre));
    let f = fract(centre);
    let top = dims - vec2<i32>(1);
    let q00 = textureLoad(volume_cloud, clamp(base, vec2<i32>(0), top), 0);
    let q10 = textureLoad(volume_cloud, clamp(base + vec2<i32>(1, 0), vec2<i32>(0), top), 0);
    let q01 = textureLoad(volume_cloud, clamp(base + vec2<i32>(0, 1), vec2<i32>(0), top), 0);
    let q11 = textureLoad(volume_cloud, clamp(base + vec2<i32>(1, 1), vec2<i32>(0), top), 0);
    return mix(mix(q00, q10, f.x), mix(q01, q11, f.x), f.y);
}

@fragment
fn volumes_out_fs(@builtin(position) pos: vec4<f32>) -> VolumeOut {
    let at = vec2<i32>(floor(pos.xy));
    let z = textureLoad(volume_depth, at, 0);
    var grid = vec4<f32>(0.0, 0.0, 0.0, 1.0);
    var far = grid;
    if froxels_on() {
        far = froxel_far(pos.xy);
        grid = far;
        if z != frame.px.w {
            let ndc = vec2<f32>(pos.x / frame.viewport.x * 2.0 - 1.0, 1.0 - pos.y / frame.viewport.y * 2.0);
            grid = froxel_lookup(pos.xy / frame.viewport.xy, froxel_depth(volume_ray_point(ndc, z)));
        }
    }
    let cloud = cloud_at(pos.xy);
    var out: VolumeOut;
    out.shafts = vec4<f32>(grid.rgb, 1.0);
    out.fog = vec4<f32>(grid.rgb + grid.a * cloud.rgb, grid.a * cloud.a);
    out.added = vec4<f32>(far.a * cloud.rgb + far.rgb * (1.0 - cloud.a), cloud.a);
    return out;
}
