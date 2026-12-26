
@group(2) @binding(3) var shaft_depth: texture_depth_2d;
@group(2) @binding(4) var<uniform> shaft_opts: vec4<u32>;
@group(2) @binding(5) var shaft_half: texture_2d<f32>;

struct ShaftsOut {
    @location(0) shafts: vec4<f32>,
    @location(1) added: vec4<f32>,
};

fn shaft_hash(cell: vec2<f32>, key: u32) -> f32 {
    var h = (u32(max(cell.x, 0.0)) * 1973u) ^ (u32(max(cell.y, 0.0)) * 9277u) ^ (key * 26699u) ^ 0x68bc21ebu;
    h = (h ^ (h >> 16u)) * 0x7feb352du;
    h = (h ^ (h >> 15u)) * 0x846ca68bu;
    h = h ^ (h >> 16u);
    return f32(h >> 8u) / 16777216.0;
}

fn shaft_seen(k: u32, p: vec3<f32>) -> f32 {
    if shaft_opts.y != 0u {
        return 1.0;
    }
    let li = lights.items[k];
    if li.pos.w < 0.5 {
        let d = dot(p - lights.view.xyz, lights.forward.xyz);
        for (var i = 0u; i < lights.count.w; i++) {
            if cascade_holds(i, d, p) {
                let t = cascade_tap(i, p);
                if !inside_cascade(t) {
                    return 1.0;
                }
                return textureSampleCompareLevel(shadow_map, shadow_cmp, t.uv, i32(i), min(t.z, 1.0) - SUN_BIAS_STEPS * SHADOW_STEP);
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
    if l.size.z > 0.5 {
        return tile_cmp(l, t.uv, t.z - LOCAL_BIAS_STEPS * SHADOW_STEP, t.layer);
    }
    return textureSampleCompareLevel(local_maps, shadow_cmp, t.uv, t.layer, t.z - LOCAL_BIAS_STEPS * SHADOW_STEP);
}

fn shaft_phase(g: f32, c: f32) -> f32 {
    let d = 1.0 + g * g - 2.0 * g * c;
    return (1.0 - g * g) / (4.0 * PI * d * sqrt(max(d, 1e-6)));
}

fn shaft_light(o: vec3<f32>, end: vec3<f32>, cell: vec2<f32>) -> vec3<f32> {
    let n = u32(lights.shafts.z + 0.5);
    let ray = end - o;
    let dist = length(ray);
    if n == 0u || dist <= 0.0 {
        return vec3<f32>(0.0);
    }
    let steps = u32(lights.shafts.x + 0.5);
    let g = lights.shafts.y;
    let dir = ray / dist;
    let offset = shaft_hash(cell, shaft_opts.x);
    let dx = dist / f32(steps);
    var tau = 0.0;
    var sum = vec3<f32>(0.0);
    for (var i = 0u; i < steps; i++) {
        let p = o + dir * ((f32(i) + offset) * dx);
        var sigma = env.fog.x;
        if env.fog.w > 0.0 && p.y <= env.fog.z {
            sigma += env.fog.w;
        }
        if sigma > 0.0 {
            let keep = exp(-tau);
            for (var j = 0u; j < n; j++) {
                let k = lights.shaft_lights[j];
                let li = lights.items[k];
                let a = arriving_from(li, p, vec3<f32>(0.0));
                let seen = shaft_seen(k, p);
                let tint = select(vec3<f32>(1.0), shaft_tint(p), li.pos.w < 0.5 && shaft_opts.y == 0u);
                sum += a.e * tint * (keep * sigma * seen * shaft_phase(g, dot(dir, a.l)) * dx);
            }
        }
        tau += sigma * dx;
    }
    return sum;
}

fn shaft_point(px: vec2<f32>, z: f32) -> vec3<f32> {
    let ndc = vec2<f32>(px.x / frame.viewport.x * 2.0 - 1.0, 1.0 - px.y / frame.viewport.y * 2.0);
    let w = frame.inverse_clip * vec4<f32>(ndc, z, 1.0);
    return w.xyz / w.w;
}

fn shaft_ends(px: vec2<f32>, z: f32) -> array<vec3<f32>, 2> {
    let o = shaft_point(px, 1.0 - frame.px.w);
    if z != frame.px.w {
        return array<vec3<f32>, 2>(o, shaft_point(px, z));
    }
    var reach = 0.0;
    if lights.count.w > 0u {
        reach = min(lights.splits[lights.count.w - 1u], bitcast<f32>(shaft_opts.z));
    }
    let toward = shaft_point(px, mix(1.0 - frame.px.w, frame.px.w, 0.5)) - o;
    return array<vec3<f32>, 2>(o, o + normalize(toward) * reach);
}

@fragment
fn shafts_march_fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    let scale = select(2.0, 1.0, lights.shafts.w > 0.5);
    let dims = vec2<i32>(textureDimensions(shaft_depth));
    let at = min(vec2<i32>(floor(pos.xy) * scale), dims - vec2<i32>(1));
    let px = vec2<f32>(at) + 0.5;
    let ends = shaft_ends(px, textureLoad(shaft_depth, at, 0));
    let c = shaft_light(ends[0], ends[1], floor(pos.xy));
    return vec4<f32>(c, distance(ends[0], ends[1]));
}

@fragment
fn shafts_up_fs(@builtin(position) pos: vec4<f32>) -> ShaftsOut {
    let at = vec2<i32>(floor(pos.xy));
    let dims = vec2<i32>(textureDimensions(shaft_half));
    var c = vec3<f32>(0.0);
    if lights.shafts.w > 0.5 {
        c = textureLoad(shaft_half, min(at, dims - vec2<i32>(1)), 0).rgb;
    } else {
        let ends = shaft_ends(pos.xy, textureLoad(shaft_depth, at, 0));
        let own = distance(ends[0], ends[1]);
        let centre = (pos.xy - vec2<f32>(0.5)) * 0.5;
        let base = vec2<i32>(floor(centre));
        let f = fract(centre);
        var sum = vec3<f32>(0.0);
        var weight = 0.0;
        for (var y = 0; y < 2; y++) {
            for (var x = 0; x < 2; x++) {
                let q = clamp(base + vec2<i32>(x, y), vec2<i32>(0), dims - vec2<i32>(1));
                let s = textureLoad(shaft_half, q, 0);
                let b = select(1.0 - f.x, f.x, x == 1) * select(1.0 - f.y, f.y, y == 1);
                let w = b / (1e-3 + abs(s.a - own) / max(own, 1e-3));
                sum += s.rgb * w;
                weight += w;
            }
        }
        if weight > 0.0 {
            c = sum / weight;
        } else {
            c = textureLoad(shaft_half, clamp(base, vec2<i32>(0), dims - vec2<i32>(1)), 0).rgb;
        }
    }
    var out: ShaftsOut;
    out.shafts = vec4<f32>(c, 1.0);
    out.added = vec4<f32>(c, 0.0);
    return out;
}
