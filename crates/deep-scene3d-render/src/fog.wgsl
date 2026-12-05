
// ---- the sky's fog (#422, #1992) and, in a frame under water, the water's absorption (#3034),
// concatenated after scene3d.wgsl

// Fog on a lit surface or a mark at `world` (#422, #1992; Sky `sky@1` and its height fog): the
// distance fog by its curve, over the distance from the eye whatever the curve, and the mist
// below the height fog's top along the ray's length beneath it, mixed toward the fog's color or
// what the background shows along the ray.
fn aerial(c: vec3<f32>, world: vec3<f32>) -> vec3<f32> {
    if env.air.z < 0.5 {
        return c;
    }
    let clip = frame.clip * vec4<f32>(world, 1.0);
    let ndc = clip.xy / max(clip.w, 1e-6);
    let dist = distance(world, env.eye.xyz);
    let first = 0.5 * env.air.y / AIR_SLICES;
    let uv = clamp(vec2<f32>(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5), vec2<f32>(0.0), vec2<f32>(1.0));
    let a = air_volume(uv, max(dist, first) / env.air.y);
    let k = min(dist / first, 1.0);
    return c * mix(1.0, a.a, k) + a.rgb * env.air_light.rgb * k;
}

fn fogged(lit: vec3<f32>, world: vec3<f32>) -> vec3<f32> {
    let c = aerial(lit, world);
    let ramp = env.fog.y > 1.5;
    if env.low.w < 0.5 || (env.fog.x <= 0.0 && env.fog.w <= 0.0 && !ramp) {
        return drowned(c, world);
    }
    let ray = world - env.eye.xyz;
    let dist = length(ray);
    let a = env.fog.x * dist;
    var keep = select(exp(-a), exp(-a * a), env.fog.y > 0.5);
    if ramp {
        keep = 1.0 - clamp((dist - env.range.x) / (env.range.y - env.range.x), 0.0, 1.0);
    }
    if env.fog.w > 0.0 {
        // The share of the ray below the top, from the eye to the surface.
        let y0 = env.eye.y;
        let y1 = world.y;
        var below = 0.0;
        if y0 <= env.fog.z && y1 <= env.fog.z {
            below = 1.0;
        } else if y0 <= env.fog.z || y1 <= env.fog.z {
            let cross = (env.fog.z - y0) / (y1 - y0);
            below = select(1.0 - cross, cross, y0 <= env.fog.z);
        }
        keep *= exp(-env.fog.w * dist * below);
    }
    var tint = env.fog_color.rgb;
    if env.fog_color.w > 0.5 {
        tint = background(ray / max(dist, 1e-6));
    }
    return drowned(mix(tint, c, keep), world);
}

// #3034: in a frame under water, what reaches the eye of a color `c` at `world`: a share
// exp(−d ÷ depth) of it over the ray's length d in the water, from the eye to the point or to
// where the ray leaves through the surface at rest, and the color deep water takes for the rest.
fn drowned(c: vec3<f32>, world: vec3<f32>) -> vec3<f32> {
    if env.under.z < 0.5 {
        return c;
    }
    var d = distance(world, env.eye.xyz);
    if env.under_color.w > 0.5 {
        // The planted tint: the point's depth below the surface, whatever the distance seen.
        d = max(env.under.x - world.y, 0.0);
    } else if env.under.z < 1.5 && world.y > env.under.x {
        d *= (env.under.x - env.eye.y) / (world.y - env.eye.y);
    }
    return mix(env.under_color.rgb, c, exp(-d * env.under.y));
}

// What the background shows along a ray `d` that meets nothing, seen the same way: the ray is in
// the water up to the surface when it rises to it, and without end otherwise.
fn drowned_far(d: vec3<f32>) -> vec3<f32> {
    let c = background(d);
    if env.under.z < 0.5 {
        return c;
    }
    var seen = 0.0;
    if env.under.z < 1.5 && d.y > 0.0 {
        seen = select(exp(-(env.under.x - env.eye.y) / d.y * env.under.y), 1.0, env.under_color.w > 0.5);
    }
    return mix(env.under_color.rgb, c, seen);
}

fn shaft_hash(px: vec2<f32>) -> f32 {
    var h = (u32(max(px.x, 0.0)) * 1973u) ^ (u32(max(px.y, 0.0)) * 9277u) ^ 0x68bc21ebu;
    h = (h ^ (h >> 16u)) * 0x7feb352du;
    h = (h ^ (h >> 15u)) * 0x846ca68bu;
    h = h ^ (h >> 16u);
    return f32(h >> 8u) / 16777216.0;
}

fn shaft_seen(k: u32, p: vec3<f32>) -> f32 {
    let li = lights.items[k];
    if li.pos.w < 0.5 {
        let d = dot(p - lights.view.xyz, lights.forward.xyz);
        for (var i = 0u; i < lights.count.w; i++) {
            if d <= lights.splits[i] {
                let t = cascade_tap(i, p);
                if !inside_map(t) {
                    return 1.0;
                }
                return textureSampleCompareLevel(shadow_map, shadow_cmp, t.uv, i32(i), t.z - 1e-4);
            }
        }
        return 1.0;
    }
    let slot = u32(li.cone.z + 0.5);
    if slot == 0u {
        return 0.0;
    }
    let l = lights.locals[slot - 1u];
    let t = local_tap(l, p);
    if !inside_map(t) {
        return 1.0;
    }
    return textureSampleCompareLevel(local_maps, shadow_cmp, t.uv, t.layer, t.z - 1e-4);
}

fn shaft_phase(g: f32, c: f32) -> f32 {
    let d = 1.0 + g * g - 2.0 * g * c;
    return (1.0 - g * g) / (4.0 * 3.14159265 * d * sqrt(max(d, 1e-6)));
}

fn shaft_light(world: vec3<f32>, px: vec2<f32>) -> vec3<f32> {
    let n = u32(lights.shafts.z + 0.5);
    if n == 0u || env.low.w < 0.5 {
        return vec3<f32>(0.0);
    }
    let steps = u32(lights.shafts.x + 0.5);
    let g = lights.shafts.y;
    let ray = world - env.eye.xyz;
    let dist = length(ray);
    if dist <= 0.0 {
        return vec3<f32>(0.0);
    }
    let dir = ray / dist;
    let cell = select(floor(px), floor(px * 0.5), lights.shafts.w < 0.5);
    let offset = shaft_hash(cell);
    let dx = dist / f32(steps);
    var tau = 0.0;
    var sum = vec3<f32>(0.0);
    for (var i = 0u; i < steps; i++) {
        let p = env.eye.xyz + dir * ((f32(i) + offset) * dx);
        var sigma = env.fog.x;
        if env.fog.w > 0.0 && p.y <= env.fog.z {
            sigma += env.fog.w;
        }
        if sigma > 0.0 {
            let keep = exp(-tau);
            for (var j = 0u; j < n; j++) {
                let k = lights.shaft_lights[j];
                let a = arriving(lights.items[k], p, 0u);
                let seen = shaft_seen(k, p);
                sum += a.e * (keep * sigma * seen * shaft_phase(g, dot(dir, a.l)) * dx);
            }
        }
        tau += sigma * dx;
    }
    return sum;
}
