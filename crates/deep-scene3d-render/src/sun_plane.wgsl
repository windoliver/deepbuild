const FEWEST_SPARED_TEXELS: f32 = 41.0;
const MOST_SPARED_TEXELS: f32 = 90.0;

fn cascade_holds(i: u32, d: f32, p: vec3<f32>) -> bool {
    if i + 1u == lights.count.w {
        return d <= lights.splits[i] || goes_on_past_its_end();
    }
    let nearer = lights.splits[i] < lights.splits[i + 1u];
    return d <= lights.splits[i] && (nearer || well_inside(i, p) || !cascade_reaches(i + 1u, p));
}

fn cascade_reaches(i: u32, p: vec3<f32>) -> bool {
    let t = cascade_tap(i, p);
    return inside_cascade(t) && t.z >= 0.0;
}

fn well_inside(i: u32, p: vec3<f32>) -> bool {
    let rows = transpose(lights.cascades[i]);
    let share_per_m = vec3<f32>(0.5 * length(rows[0].xyz), 0.5 * length(rows[1].xyz), length(rows[2].xyz));
    let texels = clamp(lights.soft.w + 2.0, FEWEST_SPARED_TEXELS, MOST_SPARED_TEXELS);
    let spared = texels * lights.texels[i] * share_per_m;
    let t = cascade_tap(i, p);
    let at = vec3<f32>(t.uv, t.z);
    return all(at >= spared) && all(at <= 1.0 - spared);
}

fn goes_on_past_its_end() -> bool {
    return lights.fill_view.w > 0.5;
}

fn inside_cascade(t: Tap) -> bool {
    return inside_map(Tap(t.uv, select(t.z, 0.0, goes_on_past_its_end()), t.layer));
}

fn receiver_depth_per_texel(i: u32, n: vec3<f32>, size: f32) -> vec2<f32> {
    let m = lights.cascades[i];
    let t1 = normalize(cross(n, select(vec3<f32>(1.0, 0.0, 0.0), vec3<f32>(0.0, 1.0, 0.0), abs(n.x) > 0.7)));
    let t2 = cross(n, t1);
    let d1 = (m * vec4<f32>(t1, 0.0)).xyz;
    let d2 = (m * vec4<f32>(t2, 0.0)).xyz;
    let u1 = d1.xy * vec2<f32>(0.5, -0.5) * size;
    let u2 = d2.xy * vec2<f32>(0.5, -0.5) * size;
    let det = u1.x * u2.y - u2.x * u1.y;
    if abs(det) < 1e-12 {
        return vec2<f32>(0.0);
    }
    return vec2<f32>(d1.z * u2.y - d2.z * u1.y, u1.x * d2.z - u2.x * d1.z) / det;
}

fn tent_weight(k: i32, f: f32) -> f32 {
    return select(select(0.5 * f, 0.5, k == 1), 0.5 * (1.0 - f), k == 0);
}

fn castano_weight(k: i32, f: f32) -> f32 {
    switch k {
        case 0: { return 1.0 - f; }
        case 1: { return 3.0 - 2.0 * f; }
        case 2: { return 4.0 - f; }
        case 3: { return 3.0 + f; }
        case 4: { return 1.0 + 2.0 * f; }
        default: { return f; }
    }
}

fn plane_lit(i: u32, t: Tap, g: vec2<f32>, k: vec2<i32>, size: f32) -> f32 {
    let held = textureLoad(shadow_map, clamp(k, vec2<i32>(0), vec2<i32>(i32(size) - 1)), i32(i), 0);
    let z = t.z - SUN_BIAS_STEPS * SHADOW_STEP + dot(g, vec2<f32>(k) + 0.5 - t.uv * size);
    return select(0.0, 1.0, min(z, 1.0) <= held);
}

fn plane_bilinear(i: u32, t: Tap, g: vec2<f32>, uv: vec2<f32>, size: f32) -> f32 {
    let a = uv * size - 0.5;
    let b = floor(a);
    let f = a - b;
    let k = vec2<i32>(b);
    let low = mix(plane_lit(i, t, g, k, size), plane_lit(i, t, g, k + vec2<i32>(1, 0), size), f.x);
    let high = mix(plane_lit(i, t, g, k + vec2<i32>(0, 1), size), plane_lit(i, t, g, k + vec2<i32>(1, 1), size), f.x);
    return mix(low, high, f.y);
}

fn receiver_plane_filter(i: u32, t: Tap, n: vec3<f32>, size: f32, wide: bool) -> f32 {
    let g = receiver_depth_per_texel(i, n, size);
    let at = t.uv * size;
    if wide {
        let base = floor(at + 0.5);
        let f = at + 0.5 - base;
        var sum = 0.0;
        for (var y = 0; y < 6; y++) {
            for (var x = 0; x < 6; x++) {
                let k = vec2<i32>(base) + vec2<i32>(x - 3, y - 3);
                sum += castano_weight(x, f.x) * castano_weight(y, f.y) * plane_lit(i, t, g, k, size);
            }
        }
        return sum / 144.0;
    }
    let a = at - 1.0;
    let b = floor(a);
    let f = a - b;
    var lit = 0.0;
    for (var y = 0; y < 3; y++) {
        for (var x = 0; x < 3; x++) {
            let k = vec2<i32>(b) + vec2<i32>(x, y);
            lit += tent_weight(x, f.x) * tent_weight(y, f.y) * plane_lit(i, t, g, k, size);
        }
    }
    return lit;
}

fn sun_pcss(i: u32, p: vec3<f32>, n: vec3<f32>, t: Tap, size: f32, px: vec2<f32>, curved: bool) -> f32 {
    if !colored_planted(FOUR_FIXED_TAPS) {
        return cascade_pcss(i, p, n, t, size, px, curved);
    }
    let ray = -frame.light.xyz;
    let b = onb(ray);
    let most = lights.soft.w * lights.texels[i];
    let g = receiver_depth_per_texel(i, n, size);
    var lit = 0.0;
    for (var j = 0u; j < 4u; j++) {
        let v = vogel(j, 4u, 0.0) * most;
        let q = cascade_tap(i, on_plane(p, b[0] * v.x + b[1] * v.y, n, ray));
        lit += plane_lit(i, t, g, vec2<i32>(floor(q.uv * size)), size);
    }
    return lit * 0.25;
}

fn dropped_at_grazing(n: vec3<f32>, lit: f32) -> f32 {
    return select(lit, 1.0, lights.grid.w > 0.5 && dot(n, frame.light.xyz) <= 0.25881905);
}
